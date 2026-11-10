import test from 'node:test';
import assert from 'node:assert/strict';
import { SqliteStore } from '@adpod/telemetry';
import { startLab } from './helpers.js';

const event = { event_name: 'ad_request', session_id: 's1', profile: 'tuned', platform: 'web', stream_type: 'vod', ad_format: 'video', break_type: 'preroll', slots_requested: 1 };
const post = (lab, body) => fetch(`${lab}/v1/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('player events reach the report and the second sink', async (t) => {
  const forwarded = [];
  const lab = await startLab(t, { sink: { add: (rows) => forwarded.push(...rows) } });
  assert.equal((await post(lab, [event, { ...event, event_name: 'impression', slots_requested: undefined, revenue_usd: 0.01 }])).status, 202);
  const report = await (await fetch(`${lab}/v1/report?source=measured`)).json();
  assert.equal(report.fill[0].fill_rate, 1);
  assert.equal(forwarded.length, 2);
});

test('bad input is refused and nothing is stored', async (t) => {
  const store = new SqliteStore();
  const lab = await startLab(t, { store });
  assert.equal((await post(lab, '{oops')).status, 400);
  assert.equal((await post(lab, [event, { ...event, extra: 1 }])).status, 400);
  assert.equal((await post(lab, Array(501).fill(event))).status, 413);
  assert.equal((await post(lab, `"${'x'.repeat(300_000)}"`)).status, 413);
  assert.equal(store.query('SELECT COUNT(*) AS n FROM ad_events')[0].n, 0);
});

test('VAST beacons are kept apart from player impressions', async (t) => {
  const store = new SqliteStore();
  const lab = await startLab(t, { store });
  assert.equal((await fetch(`${lab}/beacon?sid=s&profile=tuned&break=preroll&event=impression&ad=bank-15`)).status, 204);
  assert.equal((await fetch(`${lab}/beacon?sid=s&profile=tuned&break=preroll&event=error&ad=&code=303`)).status, 204);
  assert.deepEqual(store.query('SELECT event_name, ad_id, vast_error_code FROM ad_events ORDER BY vast_error_code'), [
    { event_name: 'vast_beacon', ad_id: 'bank-15', vast_error_code: null },
    { event_name: 'vast_beacon', ad_id: null, vast_error_code: 303 },
  ]);
  assert.deepEqual((await (await fetch(`${lab}/v1/report`)).json()).fill, []);
});
