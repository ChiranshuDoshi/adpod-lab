import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVast, buildVmap, parseVmap } from '../src/index.js';

test('a schedule survives a round trip', () => {
  const breaks = parseVmap(buildVmap([
    { id: 'pre', offsetS: 0, slots: 1, vastXml: buildVast([]) },
    { id: 'mid-1', offsetS: 20, slots: 3, tagUrl: 'http://ads/?a=1&b=2' },
    { id: 'post', offsetS: 'end', slots: 1, tagUrl: 'http://ads/' },
  ]));
  assert.deepEqual(breaks.map((b) => [b.id, b.offsetS, b.slots, b.tagUrl, b.hasInlineVast]), [
    ['pre', 0, 1, null, true],
    ['mid-1', 20, 3, 'http://ads/?a=1&b=2', false],
    ['post', 'end', 1, 'http://ads/', false],
  ]);
});

test('percentage offsets are refused instead of silently misplaced', () => {
  const xml = buildVmap([{ id: 'm', offsetS: 20, slots: 1, tagUrl: 'x' }]).replace('00:00:20', '50%');
  assert.throws(() => parseVmap(xml), (e) => e.code === 101);
});
