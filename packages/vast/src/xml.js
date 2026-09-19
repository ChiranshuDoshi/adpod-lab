// Small XML reader and writer helpers. It has no dependencies and no DOM, so the
// same code runs in Node, in the browser player and in tests.
// It covers what VAST and VMAP use: elements, attributes, text, CDATA, comments.
// DOCTYPE is rejected on purpose, which rules out entity expansion attacks.

export class XmlError extends Error {}

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (c) => (
    { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]
  ));
}

export function cdata(value) {
  // "]]>" cannot appear inside CDATA, so split it across two sections.
  return `<![CDATA[${String(value).replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;
}

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, ref) => {
    if (ref[0] !== '#') return ENTITIES[ref] ?? all;
    const code = ref[1].toLowerCase() === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/y;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Parse XML into { name, attrs, children, text }. Throws XmlError if malformed. */
export function parseXml(source) {
  const input = String(source).replace(/^\uFEFF/, '').trim();
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  TOKEN.lastIndex = 0;

  while (TOKEN.lastIndex < input.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(input);
    if (!match) throw new XmlError(`Unexpected markup at offset ${at}`);
    const [, cdataText, closing, opening, rawAttrs, selfClosing, text] = match;
    const parent = stack[stack.length - 1];

    if (cdataText !== undefined) parent.text += cdataText;
    else if (text !== undefined) parent.text += decode(text);
    else if (closing) {
      if (stack.length === 1 || parent.name !== closing) {
        throw new XmlError(`Unexpected </${closing}> at offset ${at}`);
      }
      stack.pop();
    } else if (opening) {
      const node = { name: opening, attrs: {}, children: [], text: '' };
      for (const [, key, dq, sq] of rawAttrs.matchAll(ATTR)) node.attrs[key] = decode(dq ?? sq);
      parent.children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }
  if (stack.length > 1) throw new XmlError(`Unclosed <${stack[stack.length - 1].name}>`);
  if (root.children.length !== 1 || root.text.trim()) throw new XmlError('Expected exactly one root element');
  return root.children[0];
}

const localName = (name) => name.slice(name.indexOf(':') + 1);

/** Direct children with this local name; the namespace prefix is ignored. */
export const childrenOf = (node, name) => (node ? node.children.filter((c) => localName(c.name) === name) : []);
export const childOf = (node, name) => childrenOf(node, name)[0];
/** Follow a path of child names, for example at(ad, 'InLine', 'Creatives'). */
export const at = (node, ...path) => path.reduce((n, name) => childOf(n, name), node);
export const textOf = (node) => (node ? node.text.trim() : '');
