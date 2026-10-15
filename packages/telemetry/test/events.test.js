import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEvent, SqliteStore } from '../src/index.js';

const base = { event_name: 'ad_request', session_id: 's1', profile: 'tuned', platform: 'web', stream_type: 'vod' };

test('fills id, time and nulls', () => {
  const row = normalizeEvent({ ...base, slots_requested: 3 });
  assert.match(row.event_id, /^[0-9a-f-]{36}$/);
  assert.equal(row.slots_requested, 3);
  assert.equal(row.revenue_usd, null);
  assert.equal(row.is_simulated, false);
});

test('refuses bad events with a clear reason', () => {
  assert.throws(() => normalizeEvent(null), /must be an object/);
  assert.throws(() => normalizeEvent({ ...base, email: 'x' }), /unknown field "email"/);
  assert.throws(() => normalizeEvent({ ...base, session_id: undefined }), /missing field "session_id"/);
  assert.throws(() => normalizeEvent({ ...base, latency_ms: 1.5 }), /latency_ms/);
  assert.throws(() => normalizeEvent({ ...base, event_name: 'click' }), /unexpected value/);
});

test('the store ignores duplicate event ids', async () => {
  const store = new SqliteStore();
  const row = normalizeEvent({ ...base, timed_out: true });
  await store.write([row, row]);
  await store.write([row]);
  const rows = store.query('SELECT * FROM ad_events');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].timed_out, 1);
  await store.close();
});
