import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVast, followWrappers } from '../src/index.js';

const wrap = (url) => buildVast([{ id: 'w', wrapperUrl: url }]);
const inline = buildVast([{ id: 'a', durationS: 15, mediaFiles: [{ url: 'x', type: 'video/mp4', width: 1, height: 1 }] }]);
const pages = { one: wrap('two'), two: inline, empty: buildVast([]), loop: wrap('loop') };
const options = { maxWrappers: 2, timeoutMs: 20, fetchText: async (url) => { if (!pages[url]) throw new Error('404'); return pages[url]; } };
const hasCode = (code) => (e) => e.code === code;

test('follows the chain to the real ad', async () => {
  assert.equal(await followWrappers(wrap('one'), options), inline);
  assert.equal(await followWrappers(inline, options), inline);
});

test('each way to fail has its own code', async () => {
  await assert.rejects(followWrappers(wrap('loop'), options), hasCode(302));
  await assert.rejects(followWrappers(wrap('empty'), options), hasCode(303));
  await assert.rejects(followWrappers(wrap('gone'), options), hasCode(300));
  const hang = (url, signal) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); setTimeout(() => {}, 100); });
  await assert.rejects(followWrappers(wrap('slow'), { ...options, fetchText: hang }), hasCode(301));
});
