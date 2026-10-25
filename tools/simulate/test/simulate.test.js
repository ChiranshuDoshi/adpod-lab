import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES } from '../../../packages/decision/src/index.js';
import { simulate } from '../simulate.js';

const run = (id, seed, sessions = 1500) => simulate({ profile: PROFILES[id], sessions, seed, startDay: '2026-11-02', days: 14 });

function fillRate(events) {
  const video = events.filter((e) => e.ad_format === 'video');
  const slots = video.reduce((s, e) => s + (e.event_name === 'ad_request' ? e.slots_requested : 0), 0);
  return video.filter((e) => e.event_name === 'impression').length / slots;
}

test('a run is repeatable', () => {
  assert.deepEqual(run('tuned', 5, 50), run('tuned', 5, 50));
});

test('the tuned profile fills more on every seed', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const [before, after] = [fillRate(run('baseline', seed)), fillRate(run('tuned', seed))];
    assert.ok(after - before > 0.12, `seed ${seed}: ${before} to ${after}`);
  }
});

test('impressions never exceed the slots of their request', () => {
  const byRequest = new Map();
  for (const e of run('baseline', 9)) {
    if (e.ad_format !== 'video') continue;
    const r = byRequest.get(e.request_id) ?? { slots: 0, impressions: 0 };
    r.slots += e.slots_requested ?? 0;
    r.impressions += e.event_name === 'impression' ? 1 : 0;
    byRequest.set(e.request_id, r);
  }
  for (const r of byRequest.values()) assert.ok(r.impressions <= r.slots);
});

test('all simulated rows are flagged', () => {
  assert.ok(run('tuned', 1, 20).every((e) => e.is_simulated && e.platform === 'simulator'));
});
