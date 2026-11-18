import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { breakStart, buildPlaylist, describe, segmentAt, startOf, WINDOW } from '../src/index.js';

const BREAK = 100;
const at = breakStart(BREAK);
const pods = {
  none: () => [],
  full: () => [{ id: 'car-15', durationS: 15 }, { id: 'gym-15', durationS: 15 }],
  short: () => [{ id: 'bank-15', durationS: 15 }],
};
const read = (text) => {
  const lines = text.trim().split('\n');
  const tag = (name) => Number(lines.find((l) => l.startsWith(`#EXT-X-${name}:`)).split(':')[1]);
  let cc = tag('DISCONTINUITY-SEQUENCE');
  let sn = tag('MEDIA-SEQUENCE');
  let map = null;
  const segments = [];
  for (const line of lines) {
    if (line === '#EXT-X-DISCONTINUITY') cc += 1;
    if (line.startsWith('#EXT-X-MAP')) map = /URI="(.+)"/.exec(line)[1];
    if (!line.startsWith('#')) segments.push({ sn: sn++, cc, map, uri: line });
  }
  return segments;
};
const playlist = (segment, podFor, firstSegment = at - 10) => read(buildPlaylist({ nowMs: startOf(segment), firstSegment, podFor }));

test('the clock maps to segments and back', () => {
  assert.equal(segmentAt(startOf(1234)), 1234);
  assert.deepEqual(describe(at), { kind: 'break', breakId: BREAK, index: 0 });
  assert.deepEqual(describe(at - 1), { kind: 'program', index: 11 });
});

test('ads replace the slate and unfilled time keeps it', () => {
  const clips = (podFor) => playlist(at + 6, podFor).map((s) => s.uri.split('/')[3]);
  assert.deepEqual(clips(pods.full), ['car-15', 'car-15', 'car-15', 'gym-15', 'gym-15', 'gym-15']);
  assert.deepEqual(clips(pods.short), ['bank-15', 'bank-15', 'bank-15', 'slate', 'slate', 'slate']);
});

test('a segment keeps its number, URI and discontinuity count on every refresh', () => {
  for (const podFor of Object.values(pods)) {
    const seen = new Map();
    for (let now = at - 9; now < at + 60; now += 1) {
      const list = playlist(now, podFor);
      assert.ok(list.length >= 1 && list.length <= WINDOW);
      for (const s of list) {
        const known = seen.get(s.sn);
        if (known) assert.deepEqual(s, known);
        else seen.set(s.sn, s);
      }
    }
  }
});

test('every segment uses its own init file and all files exist', () => {
  for (let now = at - 5; now < at + 20; now += 1) {
    for (const { uri, map } of playlist(now, pods.full)) {
      assert.equal(map, uri.replace(/seg\d+\.m4s$/, 'init.mp4'));
      for (const file of [uri, map]) assert.ok(existsSync(new URL(`../../..${file}`, import.meta.url)), file);
    }
  }
});
