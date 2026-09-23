import test from 'node:test';
import assert from 'node:assert/strict';
import { VAST_ERRORS, VastError, explainError } from '../src/index.js';

test('every code has a meaning, an owner and a fix', () => {
  for (const [code, entry] of VAST_ERRORS) {
    assert.equal(entry.code, code);
    for (const key of ['stage', 'owner', 'meaning', 'fix']) assert.ok(entry[key], `${code}.${key}`);
  }
});

test('unknown codes fall back to their family, then to 900', () => {
  assert.equal(explainError(304).code, 300);
  assert.equal(explainError('409').code, 400);
  assert.equal(explainError(777).code, 900);
  assert.equal(explainError(undefined).code, 900);
});

test('VastError carries the code', () => {
  assert.match(new VastError(303, 'dsp-x').message, /303.*dsp-x/);
});
