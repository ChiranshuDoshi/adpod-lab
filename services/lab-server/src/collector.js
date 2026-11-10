import { normalizeEvent, readReport } from '@adpod/telemetry';
import { HttpError, readJson, sendJson } from './http.js';

const MAX_BATCH = 500;

/**
 * Receives events from players. Rows go to the local store first, then to the
 * optional second sink (BigQuery), whose failures must never reach a player.
 */
export function createCollector({ store, sink }) {
  async function record(inputs) {
    const rows = inputs.map(normalizeEvent);
    await store.write(rows);
    sink?.add(rows);
    return rows.length;
  }

  /** POST /v1/events with one event or an array. A bad event rejects the batch. */
  async function postEvents(req, res) {
    const body = await readJson(req);
    const batch = Array.isArray(body) ? body : [body];
    if (batch.length > MAX_BATCH) throw new HttpError(413, `send at most ${MAX_BATCH} events`);
    try {
      sendJson(res, { accepted: await record(batch) }, 202);
    } catch (error) {
      if (error instanceof TypeError) throw new HttpError(400, error.message);
      throw error;
    }
  }

  /**
   * GET /beacon: impression and error URLs from inside the VAST. Stored under
   * their own name, so they can be reconciled with player events, not added to them.
   */
  async function beacon(res, query) {
    const event = query.get('event');
    if (event === 'impression' || event === 'error') {
      const code = Number(query.get('code'));
      try {
        await record([{
          event_name: 'vast_beacon', session_id: query.get('sid') ?? 'anonymous', profile: query.get('profile') ?? 'unknown',
          platform: query.get('platform') ?? 'web', stream_type: 'vod', ad_format: 'video', break_type: query.get('break'),
          ad_id: query.get('ad') || null, vast_error_code: event === 'error' && Number.isInteger(code) ? code : null,
        }]);
      } catch (error) {
        if (error instanceof TypeError) throw new HttpError(400, error.message);
        throw error;
      }
    }
    res.writeHead(204, { 'cache-control': 'no-store' });
    res.end();
  }

  const report = (res, query) => sendJson(res, readReport(store, { simulated: query.get('source') === 'simulated' }));

  return { record, postEvents, beacon, report };
}
