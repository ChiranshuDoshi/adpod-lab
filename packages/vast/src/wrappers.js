import { parseVast } from './parse.js';
import { VastError } from './errors.js';

/**
 * Follow a chain of wrappers and return the last VAST document.
 *
 * IMA does this itself for public tags. The lab needs its own version because IMA
 * loads wrappers from an https frame, and browsers block that frame from reaching
 * a plain http lab server. Tracking URLs of the wrappers are not merged into the
 * result, so do not use this to serve real campaigns.
 *
 * @param {string} xml
 * @param {{fetchText: (url: string, signal: AbortSignal) => Promise<string>, maxWrappers: number, timeoutMs: number}} options
 */
export async function followWrappers(xml, { fetchText, maxWrappers, timeoutMs }) {
  let current = xml;
  for (let depth = 0; ; depth += 1) {
    const { ads } = parseVast(current);
    if (!ads.length && depth > 0) throw new VastError(303, `after ${depth} wrappers`);
    const url = ads[0]?.wrapperUrl;
    if (!url) return current;
    if (depth === maxWrappers) throw new VastError(302, `limit is ${maxWrappers}`);
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      current = await fetchText(url, signal);
    } catch (error) {
      throw new VastError(signal.aborted ? 301 : 300, error.message);
    }
  }
}
