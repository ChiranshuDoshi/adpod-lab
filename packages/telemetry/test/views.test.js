import test from 'node:test';
import assert from 'node:assert/strict';
import { installViews, loadViews, normalizeEvent, readReport, SqliteStore } from '../src/index.js';

const ctx = { session_id: 's1', profile: 'tuned', platform: 'web', stream_type: 'vod', event_ts: '2026-10-01T10:00:00Z' };
const video = { ...ctx, ad_format: 'video', break_type: 'midroll', request_id: 'r1' };

async function storeWith(events) {
  const store = new SqliteStore();
  installViews(store);
  await store.write(events.map(normalizeEvent));
  return store;
}

test('report numbers from a hand-checked session', async () => {
  const store = await storeWith([
    { ...ctx, event_name: 'stream_start' },
    { ...video, event_name: 'ad_request', slots_requested: 4 },
    { ...video, event_name: 'ad_response', ads_returned: 3, latency_ms: 400, timed_out: false },
    { ...video, event_name: 'impression', revenue_usd: 0.02, ad_duration_s: 15 },
    { ...video, event_name: 'impression', revenue_usd: 0.01, ad_duration_s: 30 },
    { ...video, event_name: 'ad_error', vast_error_code: 303 },
    { ...video, event_name: 'ad_request', request_id: 'r2', slots_requested: 4 },
    { ...video, event_name: 'ad_response', request_id: 'r2', ads_returned: 0, latency_ms: 1500, timed_out: true },
    { ...ctx, ad_format: 'display', event_name: 'ad_request', slots_requested: 1 },
    { ...ctx, ad_format: 'display', event_name: 'impression', revenue_usd: 0.002 },
  ]);
  const report = readReport(store, { simulated: false });
  const byFormat = Object.fromEntries(report.fill.map((r) => [r.ad_format, r]));
  assert.equal(byFormat.video.fill_rate, 2 / 8);
  assert.equal(byFormat.display.fill_rate, 1);
  assert.equal(report.timeouts[0].timeout_rate, 0.5);
  assert.equal(report.timeouts[0].empty_responses, 0);
  assert.equal(report.timeouts[0].avg_latency_ms, 950);
  assert.deepEqual(report.errors, [{ profile: 'tuned', vast_error_code: 303, errors: 1 }]);
  assert.equal(report.monetization[0].streams, 1);
  assert.ok(Math.abs(report.monetization[0].video_revenue_per_stream - 0.03) < 1e-9);
  assert.equal(report.monetization[0].video_ad_seconds, 45);
});

test('simulated and measured rows never mix', async () => {
  const store = await storeWith([
    { ...video, event_name: 'ad_request', slots_requested: 1 },
    { ...video, event_name: 'ad_request', slots_requested: 9, platform: 'simulator', is_simulated: true },
  ]);
  assert.equal(readReport(store, { simulated: false }).fill[0].slots, 1);
  assert.equal(readReport(store, { simulated: true }).fill[0].slots, 9);
});

test('views leave no unresolved placeholders', () => {
  for (const { sql } of loadViews('p.d.ad_events')) assert.doesNotMatch(sql, /\{\{/);
});

test('a stream that crosses midnight counts once', async () => {
  const store = await storeWith([
    { ...ctx, event_name: 'stream_start', event_ts: '2026-10-01T23:59:00Z' },
    { ...video, event_name: 'impression', event_ts: '2026-10-02T00:01:00Z', revenue_usd: 0.02, ad_duration_s: 15 },
  ]);
  const [row] = readReport(store, { simulated: false }).monetization;
  assert.equal(row.streams, 1);
  assert.equal(row.video_revenue_per_stream, 0.02);
});
