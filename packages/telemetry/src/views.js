import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../../../warehouse/views/', import.meta.url);

/**
 * Load the reporting views. The SQL keeps to the subset that BigQuery and SQLite
 * share, so the tests and the local dashboard run the text BigQuery gets.
 */
export function loadViews(tableName) {
  return readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((file) => ({
    name: file.replace('.sql', ''),
    sql: readFileSync(new URL(file, DIR), 'utf8').replaceAll('{{ad_events}}', `\`${tableName}\``).trim(),
  }));
}

export function installViews(sqliteStore) {
  for (const { name, sql } of loadViews('ad_events')) {
    sqliteStore.exec(`DROP VIEW IF EXISTS ${name}; CREATE VIEW ${name} AS ${sql}`);
  }
}

/**
 * Dashboard numbers for one data source. Ratios are rebuilt from sums, because an
 * average of daily rates would weight quiet days like busy ones.
 */
export function readReport(store, { simulated }) {
  const flag = simulated ? 1 : 0;
  const q = (sql) => store.query(sql, flag);
  return {
    simulated,
    fill: q(`SELECT profile, ad_format, SUM(slots) AS slots, SUM(impressions) AS impressions,
               1.0 * SUM(impressions) / NULLIF(SUM(slots), 0) AS fill_rate
             FROM v_fill_rate WHERE is_simulated = ? GROUP BY profile, ad_format ORDER BY profile, ad_format`),
    fillByBreak: q(`SELECT profile, stream_type, break_type, SUM(slots) AS slots, SUM(impressions) AS impressions,
               1.0 * SUM(impressions) / NULLIF(SUM(slots), 0) AS fill_rate
             FROM v_fill_rate WHERE is_simulated = ? AND ad_format = 'video'
             GROUP BY profile, stream_type, break_type ORDER BY stream_type, break_type DESC, profile`),
    fillByDay: q(`SELECT day, profile, 1.0 * SUM(impressions) / NULLIF(SUM(slots), 0) AS fill_rate
             FROM v_fill_rate WHERE is_simulated = ? AND ad_format = 'video' GROUP BY day, profile ORDER BY day, profile`),
    timeouts: q(`SELECT profile, SUM(responses) AS responses, SUM(timeouts) AS timeouts,
               1.0 * SUM(timeouts) / SUM(responses) AS timeout_rate, SUM(empty_responses) AS empty_responses,
               SUM(avg_latency_ms * responses) / SUM(responses) AS avg_latency_ms
             FROM v_timeouts WHERE is_simulated = ? GROUP BY profile ORDER BY profile`),
    errors: q(`SELECT profile, vast_error_code, SUM(errors) AS errors
             FROM v_vast_errors WHERE is_simulated = ? GROUP BY profile, vast_error_code ORDER BY errors DESC`),
    monetization: q(`SELECT profile, stream_type, SUM(streams) AS streams, SUM(video_revenue) AS video_revenue,
               SUM(display_revenue) AS display_revenue, SUM(video_impressions) AS video_impressions,
               SUM(display_impressions) AS display_impressions, SUM(video_ad_seconds) AS video_ad_seconds,
               1.0 * SUM(video_revenue) / SUM(streams) AS video_revenue_per_stream,
               1.0 * SUM(display_revenue) / SUM(streams) AS display_revenue_per_stream
             FROM v_monetization WHERE is_simulated = ? GROUP BY profile, stream_type ORDER BY stream_type, profile`),
  };
}
