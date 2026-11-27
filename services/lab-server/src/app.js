import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installViews, SqliteStore } from '@adpod/telemetry';
import { createAdServer } from './ads.js';
import { createCollector } from './collector.js';
import { serveFaultTarget } from './faults.js';
import { createLive } from './live.js';
import { HttpError, sendFile, sendJson } from './http.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Build the lab server without listening, so tests can pick a free port.
 * @param {{store?: SqliteStore, sink?: {add(rows: object[]): void}, live?: object}} [options]
 */
export function createApp({ store = new SqliteStore(), sink, live: liveOptions } = {}) {
  installViews(store);
  const collector = createCollector({ store, sink });
  const media = JSON.parse(readFileSync(`${ROOT}media/catalog.json`));
  const creatives = new Map(media.ads.map((a) => [a.id, a]));
  const ads = createAdServer({ creatives, media });
  const live = createLive({ creatives, ...liveOptions });

  async function route(req, res) {
    const host = req.headers.host ?? 'localhost';
    if (!/^[\w.:[\]-]+$/.test(host)) throw new HttpError(400, 'bad host header');
    const base = `http://${host}`;
    const url = new URL(req.url, base);
    // IMA and other players ask for ads with credentials, which rules out "*".
    if (req.headers.origin) {
      res.setHeader('access-control-allow-origin', req.headers.origin);
      res.setHeader('access-control-allow-credentials', 'true');
      res.setHeader('vary', 'origin');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type' });
      res.end();
      return;
    }
    const key = `${req.method === 'HEAD' ? 'GET' : req.method} ${url.pathname}`;
    if (key === 'GET /healthz') return sendJson(res, { ok: true });
    if (key === 'GET /gampad/ads') return ads.videoAds(res, base, url.searchParams);
    if (key === 'GET /display') return ads.displayAd(res, url.searchParams);
    if (key === 'POST /v1/events') return collector.postEvents(req, res);
    if (key === 'GET /v1/report') return collector.report(res, url.searchParams);
    if (key === 'GET /beacon') return collector.beacon(res, url.searchParams);
    if (key === 'POST /live/sessions') return live.createSession(res, base, url.searchParams);
    const liveMatch = /^GET \/live\/([\w-]+)\/(index\.m3u8|ads\.json)$/.exec(key);
    if (liveMatch) return liveMatch[2] === 'ads.json' ? live.adsJson(res, liveMatch[1]) : live.manifest(res, liveMatch[1]);
    if (key.startsWith('GET /fault/')) return serveFaultTarget(res, base, url);
    if (key === 'GET /') {
      res.writeHead(302, { location: '/player/' });
      res.end();
      return;
    }
    if (key === 'GET /vendor/hls.min.js') return sendFile(req, res, `${ROOT}node_modules/hls.js/dist`, 'hls.min.js');
    // The players run the same VAST and profile code as the server.
    const lib = /^GET \/lib\/(vast|decision)\/([\w-]+\.js)$/.exec(key);
    if (lib) return sendFile(req, res, `${ROOT}packages/${lib[1]}/src`, lib[2]);
    const page = /^GET \/(player|dashboard)\/(.*)$/.exec(key);
    if (page) return sendFile(req, res, `${ROOT}apps/${page[1] === 'player' ? 'web-player' : 'dashboard'}`, page[2] || 'index.html');
    if (key.startsWith('GET /media/')) return sendFile(req, res, `${ROOT}media`, url.pathname.slice(7));
    throw new HttpError(404, 'not found');
  }

  return createServer((req, res) => {
    route(req, res).catch((error) => {
      const status = error.status ?? 500;
      if (status === 500) console.error(error);
      if (res.headersSent) res.destroy();
      else sendJson(res, { error: status === 500 ? 'internal error' : error.message }, status);
    });
  });
}
