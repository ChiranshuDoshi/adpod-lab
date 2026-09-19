import test from 'node:test';
import assert from 'node:assert/strict';
import { parseXml, escapeXml, cdata, at, textOf, XmlError, parseClock, formatClock } from '../src/index.js';

test('parses attributes, namespaces, CDATA and entities', () => {
  const doc = parseXml('<?xml version="1.0"?><!-- hi --><a:r x="1 &amp; 2"><b><![CDATA[ http://x/?a=1&b=2 ]]></b><c/></a:r>');
  assert.equal(doc.attrs.x, '1 & 2');
  assert.equal(textOf(at(doc, 'b')), 'http://x/?a=1&b=2');
  assert.equal(doc.children.length, 2);
});

test('rejects malformed documents', () => {
  for (const bad of ['', '<a>', '<a></b>', '<a/><b/>', 'text', '<a b=1/>', '<!DOCTYPE a [<!ENTITY x "y">]><a/>']) {
    assert.throws(() => parseXml(bad), XmlError, bad);
  }
});

test('escaping survives a round trip', () => {
  const nasty = `<&"'> ]]> end`;
  assert.equal(parseXml(`<a>${escapeXml(nasty)}</a>`).text, nasty);
  assert.equal(parseXml(`<a>${cdata(nasty)}</a>`).text, nasty);
});

test('clock values', () => {
  assert.equal(parseClock('00:01:30.500'), 90.5);
  assert.equal(formatClock(90.5), '00:01:30.500');
  assert.equal(formatClock(3600), '01:00:00');
  assert.ok(Number.isNaN(parseClock('90')));
});
