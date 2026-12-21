# BigQuery and Looker Studio

The lab works without a cloud account: events go to SQLite and `/dashboard/` shows
them. To use BigQuery and Looker Studio, you need a Google Cloud project and the
`bq` tool, signed in.

1. Create the table and views. Add `--dry-run` to read the SQL first.

   ```bash
   npm run warehouse -- my-project.adpod_lab
   ```

2. Send player events there. The lab server uses your application default
   credentials.

   ```bash
   BQ_DATASET=my-project.adpod_lab npm start
   ```

3. Optional: load simulated events. They carry `is_simulated = true`.

   ```bash
   npm run experiment -- --ndjson data/events.ndjson
   ```

   ```bash
   bq load --source_format=NEWLINE_DELIMITED_JSON my-project:adpod_lab.ad_events data/events.ndjson
   ```

4. In Looker Studio, create a report and add the four views as BigQuery data sources.

## Report layout

Add `profile`, `platform`, `stream_type` and `is_simulated` as filters for the whole
page. Set `is_simulated` to one value by default, so the two never mix.

| Chart | View | Fields |
|---|---|---|
| Scorecard and line: fill rate | `v_fill_rate` | `SUM(impressions) / SUM(slots)` by `day` and `profile` |
| Bars: fill by break | `v_fill_rate` | the same, by `break_type` |
| Line: timeout rate | `v_timeouts` | `SUM(timeouts) / SUM(responses)` by `day` and `profile` |
| Bars: errors | `v_vast_errors` | `SUM(errors)` by `vast_error_code` and `buyer` |
| Bars: revenue per stream | `v_monetization` | `SUM(video_revenue) / SUM(streams)` and `SUM(display_revenue) / SUM(streams)` |

Create the ratios as calculated fields, as written above. Do not average the
`fill_rate` or `timeout_rate` columns: a quiet day would count as much as a busy one.

Streaming inserts and queries can cost money above BigQuery's free tier. The table
is partitioned by day, so a short date range in the report keeps queries small.
