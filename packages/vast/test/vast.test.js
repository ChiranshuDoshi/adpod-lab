import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVast, parseVast, pickMediaFile } from '../src/index.js';

const file = (over = {}) => ({ url: 'http://cdn/a.mp4?x=1&y=2', type: 'video/mp4', width: 640, height: 360, bitrate: 500, ...over });
const inline = (over = {}) => ({ id: 'ad-1', title: 'Soup & Co', advertiser: 'Soup', durationS: 15, mediaFiles: [file()], ...over });
const hasCode = (code) => (err) => err.code === code;

test('an inline ad survives a round trip', () => {
  const { ads: [ad] } = parseVast(buildVast([inline()], {
    eventUrl: (e, a) => `http://t/${e}?ad=${a.id}&n=1`,
    errorUrl: () => 'http://t/error?code=[ERRORCODE]',
  }));
  assert.equal(ad.title, 'Soup & Co');
  assert.equal(ad.durationS, 15);
  assert.equal(ad.sequence, null);
  assert.equal(ad.mediaFiles[0].url, 'http://cdn/a.mp4?x=1&y=2');
  assert.deepEqual(ad.impressions, ['http://t/impression?ad=ad-1&n=1']);
  assert.deepEqual(ad.errors, ['http://t/error?code=[ERRORCODE]']);
  assert.equal(ad.tracking.length, 5);
});

test('two or more ads become a sequenced pod', () => {
  const { ads } = parseVast(buildVast([inline({ id: 'a' }), inline({ id: 'b' })]));
  assert.deepEqual(ads.map((a) => [a.id, a.sequence]), [['a', 1], ['b', 2]]);
});

test('wrapper and empty responses', () => {
  const { ads: [ad] } = parseVast(buildVast([{ id: 'w', wrapperUrl: 'http://dsp/vast' }]));
  assert.equal(ad.wrapperUrl, 'http://dsp/vast');
  assert.deepEqual(parseVast(buildVast([])).ads, []);
});

test('bad documents map to the right VAST code', () => {
  assert.throws(() => parseVast('<html><body>502'), hasCode(100));
  assert.throws(() => parseVast('<html></html>'), hasCode(101));
  assert.throws(() => parseVast('<VAST version="1.0"></VAST>'), hasCode(102));
  assert.throws(() => parseVast('<VAST version="3.0"><Ad id="x"/></VAST>'), hasCode(101));
  assert.throws(() => parseVast(buildVast([inline({ mediaFiles: [] })])), hasCode(101));
});

test('media file selection', () => {
  const ad = inline({ mediaFiles: [file({ height: 2160 }), file({ height: 720 }), file({ height: 1080 })] });
  assert.equal(pickMediaFile(ad).height, 1080);
  assert.equal(pickMediaFile(ad, { maxHeight: 480 }).height, 720);
  assert.throws(() => pickMediaFile(inline({ mediaFiles: [file({ type: 'video/webm' })] })), hasCode(403));
  assert.throws(() => pickMediaFile(inline({ mediaFiles: [file({ type: 'application/javascript', apiFramework: 'VPAID' })] })), hasCode(901));
});

test('fallback ads carry no sequence and sort last', () => {
  const { ads } = parseVast(buildVast([inline({ id: 'a' }), inline({ id: 'spare', fallback: true })]));
  assert.deepEqual(ads.map((a) => [a.id, a.sequence]), [['a', 1], ['spare', null]]);
});

test('ad parameters survive a round trip', () => {
  const { ads: [ad] } = parseVast(buildVast([inline({ parameters: { buyer: 'a<b' } })]));
  assert.deepEqual(JSON.parse(ad.parameters), { buyer: 'a<b' });
});
