import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRng, decidePod, getProfile, BIDDERS, LINE_ITEMS } from '../src/index.js';

const catalog = JSON.parse(readFileSync(new URL('../../../media/catalog.json', import.meta.url)));
const creatives = new Map(catalog.ads.map((a) => [a.id, a]));
const run = (profile, breakType, seed, maxS) => decidePod({ breakType, profile: getProfile(profile), creatives, rng: createRng(seed), maxS });
const seeds = Array.from({ length: 400 }, (_, i) => i);

test('demand only points at creatives that exist', () => {
  for (const id of [...BIDDERS, ...LINE_ITEMS].flatMap((d) => d.creatives)) assert.ok(creatives.has(id), id);
});

test('same seed gives the same pod', () => {
  assert.deepEqual(run('tuned', 'midroll', 7), run('tuned', 'midroll', 7));
});

test('pods respect slots, length and category separation', () => {
  for (const seed of seeds) {
    for (const [profile, slots, maxS] of [['baseline', 4, 120], ['tuned', 3, 90]]) {
      const { ads } = run(profile, 'midroll', seed);
      assert.ok(ads.length <= slots);
      assert.ok(ads.reduce((s, a) => s + a.creative.durationS, 0) <= maxS);
      const winners = ads.map((a) => a.creative.category);
      assert.equal(new Set(winners).size, winners.length);
    }
  }
});

test('a live break never overruns its fixed length', () => {
  for (const seed of seeds) {
    const total = run('tuned', 'midroll', seed, 30).ads.reduce((s, a) => s + a.creative.durationS, 0);
    assert.ok(total <= 30);
  }
});

test('late bidders cannot win and long wrapper chains are refused', () => {
  for (const seed of seeds) {
    const { ads, lateBidders } = run('tuned', 'midroll', seed);
    for (const ad of ads) {
      assert.ok(!lateBidders.includes(ad.buyer));
      assert.ok(ad.wrappers <= 2);
    }
  }
});

test('unknown profiles are refused, including inherited names', () => {
  assert.throws(() => getProfile('nope'), RangeError);
  assert.throws(() => getProfile('constructor'), RangeError);
});
