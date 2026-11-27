import test from 'node:test';
import assert from 'node:assert/strict';
import { nearest } from '../src/remote.js';

const box = (left, top) => ({ left, top, width: 10, height: 10 });

test('moves to the nearest item in the pressed direction', () => {
  const others = [box(20, 0), box(60, 0), box(0, 30), box(14, 40)];
  assert.equal(nearest(box(0, 0), others, [1, 0]), 0);
  assert.equal(nearest(box(0, 0), others, [0, 1]), 2);
  assert.equal(nearest(box(0, 0), others, [-1, 0]), -1);
});
