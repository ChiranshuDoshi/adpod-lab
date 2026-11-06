import { setTimeout as sleep } from 'node:timers/promises';
import { buildVast } from '@adpod/vast';
import { HttpError, send, sendXml } from './http.js';

/** Faults that can be forced with &fault=..., and what a player should report. */
export const FAULTS = {
  timeout: 'The whole ad response arrives too late',
  empty: 'Valid VAST with no ads (no fill)',
  100: 'Truncated XML',
  101: 'XML that is not VAST',
  301: 'Wrapper that never answers',
  302: 'Endless chain of wrappers',
  303: 'Wrapper that leads to an empty response',
  401: 'Media file that returns 404',
  402: 'Media file that never finishes loading',
  403: 'Only a media type no player supports',
  901: 'VPAID creative',
};
const HANG_MS = 30_000;

const wrapper = (id, url) => buildVast([{ id, wrapperUrl: url }]);

/** Serve a broken ad response. `ad` is a healthy ad to break. */
export async function sendFault(res, { fault, base, ad, clientTimeoutMs, hooks }) {
  if (!Object.hasOwn(FAULTS, fault)) throw new HttpError(400, `fault must be one of ${Object.keys(FAULTS).join(', ')}`);
  const healthy = buildVast([ad], hooks);
  const withMedia = (over) => buildVast([{ ...ad, mediaFiles: [{ ...ad.mediaFiles[0], ...over }] }], hooks);
  const body = {
    timeout: () => healthy,
    empty: () => buildVast([], hooks),
    100: () => healthy.slice(0, healthy.length / 2),
    101: () => '<html><body>502 Bad Gateway</body></html>',
    301: () => wrapper('slow-wrapper', `${base}/fault/hang`),
    302: () => wrapper('loop-wrapper', `${base}/fault/loop?n=1`),
    303: () => wrapper('empty-wrapper', `${base}/fault/empty`),
    401: () => withMedia({ url: `${base}/media/mp4/missing.mp4` }),
    402: () => withMedia({ url: `${base}/fault/hang` }),
    403: () => withMedia({ type: 'video/x-unknown' }),
    901: () => withMedia({ type: 'application/x-shockwave-flash', apiFramework: 'VPAID' }),
  }[fault]();
  if (fault === 'timeout') await sleep(clientTimeoutMs + 1000);
  sendXml(res, body);
}

/** Endpoints that the broken responses point at. */
export async function serveFaultTarget(res, base, url) {
  if (url.pathname === '/fault/empty') return sendXml(res, buildVast([]));
  if (url.pathname === '/fault/loop') {
    const n = Number(url.searchParams.get('n')) || 1;
    return sendXml(res, wrapper(`loop-${n}`, `${base}/fault/loop?n=${n + 1}`));
  }
  if (url.pathname === '/fault/hang') {
    await sleep(HANG_MS, undefined, { ref: false });
    return send(res, 504, 'text/plain', 'gave up');
  }
  throw new HttpError(404, 'not found');
}
