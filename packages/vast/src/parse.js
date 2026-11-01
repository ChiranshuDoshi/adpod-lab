import { at, childrenOf, parseXml, textOf } from './xml.js';
import { parseClock } from './time.js';
import { VastError } from './errors.js';

function readLinear(source) {
  const linear = childrenOf(at(source, 'Creatives'), 'Creative').map((c) => at(c, 'Linear')).find(Boolean);
  if (!linear) return null;
  return {
    durationS: parseClock(textOf(at(linear, 'Duration'))),
    tracking: childrenOf(at(linear, 'TrackingEvents'), 'Tracking').map((t) => ({ event: t.attrs.event, url: textOf(t) })),
    parameters: textOf(at(linear, 'AdParameters')) || null,
    clickUrl: textOf(at(linear, 'VideoClicks', 'ClickThrough')) || null,
    mediaFiles: childrenOf(at(linear, 'MediaFiles'), 'MediaFile').map((f) => ({
      url: textOf(f),
      type: f.attrs.type,
      width: Number(f.attrs.width),
      height: Number(f.attrs.height),
      bitrate: f.attrs.bitrate ? Number(f.attrs.bitrate) : null,
      apiFramework: f.attrs.apiFramework ?? null,
    })),
  };
}

function readAd(node) {
  const inline = at(node, 'InLine');
  const source = inline ?? at(node, 'Wrapper');
  if (!source) throw new VastError(101, 'Ad has neither InLine nor Wrapper');
  if (!at(source, 'Impression')) throw new VastError(101, 'missing Impression');
  const linear = readLinear(source);
  const ad = {
    id: node.attrs.id ?? null,
    sequence: node.attrs.sequence ? Number(node.attrs.sequence) : null,
    title: textOf(at(source, 'AdTitle')) || null,
    advertiser: textOf(at(source, 'Advertiser')) || null,
    wrapperUrl: inline ? null : textOf(at(source, 'VASTAdTagURI')),
    impressions: childrenOf(source, 'Impression').map(textOf).filter(Boolean),
    errors: childrenOf(source, 'Error').map(textOf).filter(Boolean),
    ...linear,
  };
  if (!inline) {
    if (!ad.wrapperUrl) throw new VastError(101, 'Wrapper without VASTAdTagURI');
    return ad;
  }
  if (!linear) throw new VastError(200, 'no linear creative');
  if (Number.isNaN(ad.durationS)) throw new VastError(101, 'missing or malformed Duration');
  if (!ad.mediaFiles.length) throw new VastError(101, 'no MediaFile');
  return ad;
}

/** Parse VAST 2.0 to 4.x. Throws VastError with the code a player would report. */
export function parseVast(source) {
  let root;
  try {
    root = parseXml(source);
  } catch (cause) {
    throw new VastError(100, cause.message);
  }
  if (root.name !== 'VAST') throw new VastError(101, `root element is ${root.name}`);
  if (!/^[234](\.\d)?$/.test(root.attrs.version ?? '')) throw new VastError(102, root.attrs.version);
  return {
    version: root.attrs.version,
    errors: childrenOf(root, 'Error').map(textOf).filter(Boolean),
    ads: childrenOf(root, 'Ad').map(readAd).sort((a, b) => (a.sequence ?? 1e6) - (b.sequence ?? 1e6)),
  };
}

const isVpaid = (file) => file.apiFramework?.toUpperCase() === 'VPAID';

/** Choose the best progressive file for a target height, or throw 403 / 901. */
export function pickMediaFile(ad, { types = ['video/mp4'], maxHeight = 1080 } = {}) {
  const playable = ad.mediaFiles.filter((f) => types.includes(f.type) && !isVpaid(f));
  if (!playable.length) throw new VastError(ad.mediaFiles.some(isVpaid) ? 901 : 403, ad.id);
  const byHeight = playable.toSorted((a, b) => b.height - a.height);
  return byHeight.find((f) => f.height <= maxHeight) ?? byHeight.at(-1);
}
