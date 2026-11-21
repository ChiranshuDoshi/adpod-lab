import test from 'node:test';
import assert from 'node:assert/strict';
import { breakStart, startOf } from '@adpod/stitcher';
import { startLab } from './helpers.js';

test('two viewers get their own ads in the same break', async (t) => {
  let clock = startOf(breakStart(500) - 8);
  let seed = 0;
  const lab = await startLab(t, { live: { now: () => clock, newSeed: () => { seed += 1; return seed; } } });
  const viewers = await Promise.all(Array.from({ length: 8 }, async () => (await fetch(`${lab}/live/sessions?profile=tuned`, { method: 'POST' })).json()));

  clock = startOf(breakStart(500) + 6);
  const manifests = await Promise.all(viewers.map(async (v) => (await fetch(v.manifestUrl)).text()));
  assert.ok(new Set(manifests).size > 1);

  for (const [i, viewer] of viewers.entries()) {
    const { breaks: [b] } = await (await fetch(viewer.adsUrl)).json();
    assert.equal(b.slots, 2);
    assert.equal(b.startMs, startOf(breakStart(500)));
    for (const ad of b.ads) assert.match(manifests[i], new RegExp(`/${ad.id}/seg0\\.m4s`));
  }
});

test('joining in the middle of a break shows the slate, not half an ad', async (t) => {
  let clock = startOf(breakStart(7) + 2);
  const lab = await startLab(t, { live: { now: () => clock } });
  const viewer = await (await fetch(`${lab}/live/sessions`, { method: 'POST' })).json();
  clock += 15_000;
  const text = await (await fetch(viewer.manifestUrl)).text();
  assert.match(text, /slate/);
  assert.deepEqual((await (await fetch(viewer.adsUrl)).json()).breaks, []);
});

test('idle sessions expire', async (t) => {
  let clock = startOf(1000);
  const lab = await startLab(t, { live: { now: () => clock } });
  const first = await (await fetch(`${lab}/live/sessions`, { method: 'POST' })).json();
  clock += 6 * 60_000;
  await fetch(`${lab}/live/sessions`, { method: 'POST' });
  assert.equal((await fetch(first.manifestUrl)).status, 404);
});
