import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVast, parseVmap } from '@adpod/vast';
import { startLab } from './helpers.js';

test('serves a VAST pod whose media files exist', async (t) => {
  const lab = await startLab(t);
  const res = await fetch(`${lab}/gampad/ads?iu=/lab/ctv&output=vast&break=midroll&profile=tuned&correlator=3&sid=abc`, { headers: { origin: 'https://imasdk.googleapis.com' } });
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://imasdk.googleapis.com');
  const { ads } = parseVast(await res.text());
  assert.ok(ads.length > 0);
  for (const ad of ads) {
    assert.equal((await fetch(ad.mediaFiles[0].url, { method: 'HEAD' })).status, 200);
    assert.ok(JSON.parse(ad.parameters).cpm > 0);
    assert.match(ad.errors[0], /code=\[ERRORCODE\]$/);
  }
});

test('serves a VMAP schedule with a pre-roll and two mid-rolls', async (t) => {
  const lab = await startLab(t);
  const breaks = parseVmap(await (await fetch(`${lab}/gampad/ads?output=vmap&profile=baseline&correlator=1`)).text());
  assert.deepEqual(breaks.map((b) => [b.offsetS, b.slots]), [[0, 2], [20, 4], [40, 4]]);
});

test('bad parameters get a 400 with a reason', async (t) => {
  const lab = await startLab(t);
  for (const q of ['output=html', 'break=lunch', 'profile=nope', 'correlator=abc']) {
    const res = await fetch(`${lab}/gampad/ads?${q}`);
    assert.equal(res.status, 400, q);
    assert.ok((await res.json()).error);
  }
});

test('media supports byte ranges and stays inside its folder', async (t) => {
  const lab = await startLab(t);
  const part = await fetch(`${lab}/media/mp4/slate.mp4`, { headers: { range: 'bytes=0-99' } });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 100);
  assert.equal((await fetch(`${lab}/media/mp4/slate.mp4`, { headers: { range: 'bytes=99999999-' } })).status, 416);
  assert.equal((await fetch(`${lab}/media/..%2f..%2fpackage.json`)).status, 404);
  assert.equal((await fetch(`${lab}/media/%`)).status, 400);
});
