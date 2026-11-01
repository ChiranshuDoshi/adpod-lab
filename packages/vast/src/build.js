import { cdata, escapeXml } from './xml.js';
import { formatClock } from './time.js';

const QUARTILES = ['start', 'firstQuartile', 'midpoint', 'thirdQuartile', 'complete'];

function creativeXml(ad, eventUrl) {
  const tracking = eventUrl
    ? QUARTILES.map((e) => `<Tracking event="${e}">${cdata(eventUrl(e, ad))}</Tracking>`).join('')
    : '';
  if (ad.wrapperUrl) return `<Linear><TrackingEvents>${tracking}</TrackingEvents></Linear>`;
  const files = ad.mediaFiles.map((f) => (
    `<MediaFile delivery="progressive" type="${escapeXml(f.type)}" width="${f.width}" height="${f.height}"`
    + `${f.bitrate ? ` bitrate="${f.bitrate}"` : ''}${f.apiFramework ? ` apiFramework="${escapeXml(f.apiFramework)}"` : ''}>${cdata(f.url)}</MediaFile>`
  )).join('');
  const clicks = ad.clickUrl ? `<VideoClicks><ClickThrough>${cdata(ad.clickUrl)}</ClickThrough></VideoClicks>` : '';
  return `<Linear><Duration>${formatClock(ad.durationS)}</Duration>`
    + `<TrackingEvents>${tracking}</TrackingEvents>`
    + `${ad.parameters ? `<AdParameters>${cdata(JSON.stringify(ad.parameters))}</AdParameters>` : ''}${clicks}<MediaFiles>${files}</MediaFiles></Linear>`;
}

function adXml(ad, index, { podded, eventUrl, errorUrl }) {
  const kind = ad.wrapperUrl ? 'Wrapper' : 'InLine';
  const sequence = podded && !ad.fallback ? ` sequence="${index + 1}"` : '';
  // [ERRORCODE] is a VAST macro: the player replaces it, so it must stay unescaped.
  return `<Ad id="${escapeXml(ad.id)}"${sequence}><${kind}>`
    + '<AdSystem version="1.0">AdPod Lab</AdSystem>'
    + (ad.wrapperUrl
      ? `<VASTAdTagURI>${cdata(ad.wrapperUrl)}</VASTAdTagURI>`
      : `<AdTitle>${escapeXml(ad.title ?? ad.id)}</AdTitle>`)
    + (errorUrl ? `<Error>${cdata(errorUrl(ad))}</Error>` : '')
    + `<Impression>${eventUrl ? cdata(eventUrl('impression', ad)) : ''}</Impression>`
    + (ad.advertiser && !ad.wrapperUrl ? `<Advertiser>${escapeXml(ad.advertiser)}</Advertiser>` : '')
    + `<Creatives><Creative id="${escapeXml(ad.creativeId ?? ad.id)}">${creativeXml(ad, eventUrl)}</Creative></Creatives>`
    + `</${kind}></Ad>`;
}

/**
 * Build a VAST document. No ads gives a valid empty response, which is how an
 * ad server says "no fill". Two or more ads become a pod with sequence numbers.
 * An ad with `fallback: true` gets no number: players may use it to replace a pod
 * ad that failed (VAST 3.0, section 2.4.2). `parameters` travels as AdParameters.
 * @param {object[]} ads  pod ads first, then fallbacks
 * @param {{eventUrl?: (event: string, ad: object) => string, errorUrl?: (ad: object|null) => string}} [hooks]
 */
export function buildVast(ads, hooks = {}) {
  const body = ads.length
    ? ads.map((ad, i) => adXml(ad, i, { ...hooks, podded: ads.length > 1 })).join('')
    : (hooks.errorUrl ? `<Error>${cdata(hooks.errorUrl(null))}</Error>` : '');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<VAST version="3.0">${body}</VAST>`;
}
