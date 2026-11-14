import test from 'node:test';
import assert from 'node:assert/strict';
import { BigQuerySink } from '../src/index.js';

const rows = (n) => Array.from({ length: n }, (_, i) => ({ event_id: `e${i}` }));

test('splits into batches and sets insertId', async () => {
  const calls = [];
  const sink = new BigQuerySink({ insert: async (r) => { calls.push(r); } }, { batchSize: 2 });
  sink.add(rows(5));
  await sink.flush();
  assert.deepEqual(calls.map((c) => c.length), [2, 2, 1]);
  assert.equal(calls[0][0].insertId, 'e0');
});

test('retries, then succeeds without losing rows', async () => {
  let failures = 2;
  let sent = 0;
  const sink = new BigQuerySink({ insert: async (r) => { if (failures-- > 0) throw new Error('503'); sent += r.length; } }, { retryMs: 1 });
  sink.add(rows(3));
  await sink.flush();
  assert.equal(sent, 3);
  assert.equal(sink.dropped, 0);
});

test('a long outage drops rows, counts them and never throws', async (t) => {
  t.mock.method(console, 'error', () => {});
  const sink = new BigQuerySink({ insert: async () => { throw new Error('down'); } }, { retries: 1, retryMs: 1, maxQueue: 4 });
  sink.add(rows(6));
  await sink.flush();
  assert.equal(sink.dropped, 6);
});
