import { readFileSync } from 'node:fs';
import { createRng, decideDisplay, decidePod, playPod } from '../../packages/decision/src/index.js';
import { normalizeEvent } from '../../packages/telemetry/src/index.js';

const catalog = JSON.parse(readFileSync(new URL('../../media/catalog.json', import.meta.url)));
const creatives = new Map(catalog.ads.map((a) => [a.id, a]));

/**
 * Simulate viewing sessions for one profile and return normalized events.
 * Time is virtual, so nothing sleeps and a run depends only on its seed.
 */
export function simulate({ profile, sessions, seed, startDay, days }) {
  const rng = createRng(seed);
  const start = Date.parse(`${startDay}T00:00:00Z`);
  if (Number.isNaN(start)) throw new RangeError(`Bad start day "${startDay}"`);
  const events = [];

  for (let i = 0; i < sessions; i += 1) {
    const sessionId = `sim-${profile.id}-${seed}-${i}`;
    // Leave the last two hours free so no session spills into an extra day.
    let clock = start + Math.floor(rng.next() * (days * 86_400_000 - 7_200_000));
    let n = 0;
    const live = rng.chance(0.25);
    const log = (event) => events.push(normalizeEvent({
      event_id: `${sessionId}-${n++}`, event_ts: new Date(clock).toISOString(), session_id: sessionId,
      profile: profile.id, platform: 'simulator', stream_type: live ? 'live' : 'vod', is_simulated: true, ...event,
    }));

    log({ event_name: 'stream_start' });
    log({ event_name: 'ad_request', ad_format: 'display', slots_requested: 1 });
    const display = decideDisplay(rng);
    if (display) log({ event_name: 'impression', ad_format: 'display', demand_source: display.source, buyer: display.buyer, revenue_usd: display.cpm / 1000 });

    // Viewers drop off over time: 0 to 3 mid-rolls are reached.
    const midrolls = [0.85, 0.65, 0.45].findIndex((p) => !rng.chance(p));
    const breaks = ['preroll', ...Array(midrolls === -1 ? 3 : midrolls).fill('midroll')];
    breaks.forEach((breakType, b) => {
      const base = { ad_format: 'video', break_type: breakType, request_id: `${sessionId}-b${b}` };
      const decision = decidePod({ breakType, profile, creatives, rng, live });
      const result = playPod(decision, profile, rng);
      log({ ...base, event_name: 'ad_request', slots_requested: decision.slotsRequested });
      clock += result.latencyMs;
      log({ ...base, event_name: 'ad_response', ads_returned: result.timedOut ? 0 : decision.ads.length, latency_ms: result.latencyMs, timed_out: result.timedOut });
      if (result.timedOut) log({ ...base, event_name: 'ad_error', vast_error_code: 301 });
      for (const { ad, position, error } of result.outcomes) {
        const detail = { ...base, ad_id: ad.creative.id, demand_source: ad.source, buyer: ad.buyer, ad_position: position };
        if (error !== null) {
          log({ ...detail, event_name: 'ad_error', vast_error_code: error });
          continue;
        }
        log({ ...detail, event_name: 'impression', ad_duration_s: ad.creative.durationS, revenue_usd: ad.cpm / 1000 });
        clock += ad.creative.durationS * 1000;
        log({ ...detail, event_name: 'quartile', quartile: 'complete' });
      }
      clock += 600_000;
    });
  }
  return events;
}
