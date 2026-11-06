import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVast, pickMediaFile } from '@adpod/vast';
import { FAULTS } from '../src/faults.js';
import { startLab } from './helpers.js';

const get = async (url) => (await fetch(url)).text();
const codeOf = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };

test('parse faults produce the code they are named after', async (t) => {
  const lab = await startLab(t);
  for (const code of [100, 101]) {
    const xml = await get(`${lab}/gampad/ads?fault=${code}`);
    assert.equal(codeOf(() => parseVast(xml)), code);
  }
  for (const code of [403, 901]) {
    const { ads: [ad] } = parseVast(await get(`${lab}/gampad/ads?fault=${code}`));
    assert.equal(codeOf(() => pickMediaFile(ad)), code);
  }
});

test('wrapper faults: an empty target and an endless chain', async (t) => {
  const lab = await startLab(t);
  const { ads: [empty] } = parseVast(await get(`${lab}/gampad/ads?fault=303`));
  assert.deepEqual(parseVast(await get(empty.wrapperUrl)).ads, []);
  let { ads: [ad] } = parseVast(await get(`${lab}/gampad/ads?fault=302`));
  for (let i = 0; i < 6; i += 1) [ad] = parseVast(await get(ad.wrapperUrl)).ads;
  assert.ok(ad.wrapperUrl);
});

test('a missing media file is a real 404 and unknown faults are refused', async (t) => {
  const lab = await startLab(t);
  const { ads: [ad] } = parseVast(await get(`${lab}/gampad/ads?fault=401`));
  assert.equal((await fetch(ad.mediaFiles[0].url)).status, 404);
  assert.equal((await fetch(`${lab}/gampad/ads?fault=toString`)).status, 400);
  assert.ok(Object.keys(FAULTS).length >= 10);
});
