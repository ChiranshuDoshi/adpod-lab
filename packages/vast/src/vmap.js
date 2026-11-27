import { at, cdata, childrenOf, escapeXml, parseXml, textOf } from './xml.js';
import { formatClock, parseClock } from './time.js';
import { VastError } from './errors.js';

/** Slot count travels in a VMAP extension, so a player can count unfilled slots. */
const SLOTS_EXTENSION = 'adpod-lab/slots';

/**
 * Build a VMAP schedule.
 * @param {{id: string, offsetS: number|'end', slots: number, tagUrl?: string, vastXml?: string}[]} breaks
 */
export function buildVmap(breaks) {
  const body = breaks.map((b) => {
    const offset = b.offsetS === 0 ? 'start' : b.offsetS === 'end' ? 'end' : formatClock(b.offsetS);
    const source = b.vastXml
      ? `<vmap:VASTAdData>${b.vastXml.replace(/^<\?xml.*?\?>\s*/, '')}</vmap:VASTAdData>`
      : `<vmap:AdTagURI templateType="vast3">${cdata(b.tagUrl)}</vmap:AdTagURI>`;
    return `<vmap:AdBreak timeOffset="${offset}" breakType="linear" breakId="${escapeXml(b.id)}">`
      + `<vmap:AdSource id="${escapeXml(b.id)}-source" allowMultipleAds="true" followRedirects="true">${source}</vmap:AdSource>`
      + `<vmap:Extensions><vmap:Extension type="${SLOTS_EXTENSION}">${b.slots}</vmap:Extension></vmap:Extensions>`
      + '</vmap:AdBreak>';
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<vmap:VMAP xmlns:vmap="http://www.iab.net/videosuite/vmap" version="1.0">${body}</vmap:VMAP>`;
}

/** Ads that fill a slot. In a pod, ads without a sequence number are only spares. */
function countPodAds(vast) {
  const ads = childrenOf(vast, 'Ad');
  return ads.filter((a) => a.attrs.sequence).length || Math.min(1, ads.length);
}

export function parseVmap(source) {
  let root;
  try {
    root = parseXml(source);
  } catch (cause) {
    throw new VastError(100, cause.message);
  }
  if (!root.name.endsWith('VMAP')) throw new VastError(101, `root element is ${root.name}`);
  return childrenOf(root, 'AdBreak').map((node) => {
    const raw = node.attrs.timeOffset;
    const offsetS = raw === 'start' ? 0 : raw === 'end' ? 'end' : parseClock(raw);
    if (Number.isNaN(offsetS)) throw new VastError(101, `unsupported timeOffset ${raw}`);
    const inline = at(node, 'AdSource', 'VASTAdData');
    const slots = childrenOf(at(node, 'Extensions'), 'Extension').find((e) => e.attrs.type === SLOTS_EXTENSION);
    return {
      id: node.attrs.breakId ?? raw,
      offsetS,
      slots: slots ? Number(textOf(slots)) : null,
      tagUrl: textOf(at(node, 'AdSource', 'AdTagURI')) || null,
      hasInlineVast: Boolean(inline),
      adCount: inline ? countPodAds(at(inline, 'VAST')) : null,
    };
  });
}
