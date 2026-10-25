import { BIDDERS, DISPLAY, LINE_ITEMS } from './demand.js';

const SERVER_OVERHEAD_MS = 35;

function creativeFor(ids, creatives, pod, remainingS, rng) {
  const fits = ids.map((id) => creatives.get(id)).filter((c) => c && c.durationS <= remainingS && pod.durations.includes(c.durationS));
  return fits.length ? rng.pick(fits) : null;
}

function auctionSlot({ breakType, profile, pod, creatives, responses, remainingS, rng }) {
  const offers = [];
  for (const item of LINE_ITEMS) {
    if (!item.breakTypes.includes(breakType) || !rng.chance(item.share)) continue;
    const creative = creativeFor(item.creatives, creatives, pod, remainingS, rng);
    if (creative) offers.push({ creative, source: 'direct', buyer: item.id, cpm: item.cpm, wrappers: 0, errorRates: {} });
  }
  for (const { bidder, inTime } of responses) {
    // Draw the bid even when it arrives late, so a timeout change does not
    // reshuffle every later random number in the run.
    const bids = rng.chance(bidder.bidRate);
    const cpm = rng.around(bidder.cpm, 0.25);
    const creative = creativeFor(bidder.creatives, creatives, pod, remainingS, rng);
    if (!bids || !inTime || !creative || bidder.wrappers > profile.maxWrappers) continue;
    offers.push({
      creative, source: 'programmatic', buyer: bidder.id, cpm: Math.round(cpm * 100) / 100,
      wrappers: bidder.wrappers, errorRates: bidder.errorRates,
    });
  }
  const rank = (o) => (o.source === 'direct' ? 1000 : 0) + o.cpm;
  return offers.sort((a, b) => rank(b) - rank(a));
}

/**
 * Decide one ad pod. Pure: no clock, no I/O, all randomness from `rng`. The HTTP
 * ad server, the live stitcher and the simulator all call this same function.
 *
 * @param {object} input
 * @param {'preroll'|'midroll'} input.breakType
 * @param {object} input.profile
 * @param {Map<string, object>} input.creatives  catalog by id
 * @param {object} input.rng
 * @param {boolean} [input.live]  use the live pod settings for a mid-roll
 */
export function decidePod({ breakType, profile, creatives, rng, live = false }) {
  const pod = profile.pods[live && breakType === 'midroll' ? 'live' : breakType];
  if (!pod) throw new RangeError(`No pod settings for break type "${breakType}"`);

  // One bid request covers the whole pod, so each bidder is waited for once.
  const responses = BIDDERS.map((bidder) => {
    const latencyMs = rng.around(bidder.latencyMs, bidder.spread);
    return { bidder, latencyMs, inTime: latencyMs <= profile.bidderTimeoutMs };
  });
  const latencyMs = SERVER_OVERHEAD_MS + Math.min(profile.bidderTimeoutMs, Math.max(...responses.map((r) => r.latencyMs)));

  const key = (offer) => offer.creative[profile.separation];
  const ads = [];
  const used = new Set();
  let remainingS = pod.maxS;
  for (let slot = 0; slot < pod.slots; slot += 1) {
    const offers = auctionSlot({ breakType, profile, pod, creatives, responses, remainingS, rng });
    // Keep the pod free of repeats, by advertiser or by category.
    const [winner, ...losers] = offers.filter((o) => !used.has(key(o)));
    if (!winner) continue;
    used.add(key(winner));
    remainingS -= winner.creative.durationS;
    ads.push({ ...winner, slot, losers });
  }
  // Fallbacks are chosen once every winner is known. Reserving them earlier would
  // block their advertiser from later slots even when the fallback never plays.
  for (const ad of ads) {
    ad.fallbacks = [];
    for (const o of ad.losers) {
      if (ad.fallbacks.length === profile.fallbackAds) break;
      if (used.has(key(o)) || o.creative.durationS > ad.creative.durationS) continue;
      used.add(key(o));
      ad.fallbacks.push(o);
    }
    delete ad.losers;
  }
  return {
    ads,
    slotsRequested: pod.slots,
    latencyMs: Math.round(latencyMs),
    lateBidders: responses.filter((r) => !r.inTime).map((r) => r.bidder.id),
  };
}

export function decideDisplay(rng) {
  if (!rng.chance(DISPLAY.bidRate)) return null;
  return { source: 'programmatic', buyer: 'display-exchange', cpm: Math.round(rng.around(DISPLAY.cpm, DISPLAY.cpmSpread) * 100) / 100 };
}
