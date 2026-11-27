import test from 'node:test';
import assert from 'node:assert/strict';
import { BreakTracker, LiveAdTracker } from '../src/trackers.js';

test('each break is reached once, including breaks jumped over by a seek', () => {
  const tracker = new BreakTracker([{ offsetS: 40 }, { offsetS: 0 }, { offsetS: 20 }, { offsetS: 'end' }]);
  assert.deepEqual(tracker.reach(0).map((b) => b.offsetS), [0]);
  assert.deepEqual(tracker.reach(10), []);
  assert.deepEqual(tracker.reach(45).map((b) => b.offsetS), [20, 40]);
  assert.deepEqual(tracker.reach(50), []);
});

const ad = (position, startMs) => ({ id: `ad-${position}`, position, startMs, durationS: 15 });
const live = [{ breakId: 1, startMs: 0, durationS: 30, slots: 2, ads: [ad(1, 0), ad(2, 15_000)] }];

test('a watched live break gives one impression and four quartiles per ad', () => {
  const tracker = new LiveAdTracker();
  const events = [];
  for (let ms = -1000; ms < 40_000; ms += 250) events.push(...tracker.update(ms, live));
  const count = (type) => events.filter((e) => e.type === type).length;
  assert.deepEqual([count('break'), count('impression'), count('quartile')], [1, 2, 8]);
});

test('an empty live break is still counted', () => {
  const events = new LiveAdTracker().update(5000, [{ ...live[0], ads: [] }]);
  assert.deepEqual(events.map((e) => e.type), ['break']);
});

test('the current ad is known by time', () => {
  assert.equal(LiveAdTracker.current(16_000, live).id, 'ad-2');
  assert.equal(LiveAdTracker.current(31_000, live), null);
});
