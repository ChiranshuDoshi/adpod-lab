import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROFILES } from '../src/index.js';

test('the Android app uses the same timeouts and slots', () => {
  const kotlin = readFileSync(new URL('../../../apps/android-tv/app/src/main/java/lab/adpod/tv/LabApi.kt', import.meta.url), 'utf8');
  const found = [...kotlin.matchAll(/\("(\w+)", (\d+), (\d+), (\d+)\)/g)].map(([, id, ...n]) => [id, ...n.map(Number)]);
  assert.deepEqual(found, Object.values(PROFILES).map((p) => [p.id, p.clientTimeoutMs, p.pods.preroll.slots, p.pods.midroll.slots]));
});
