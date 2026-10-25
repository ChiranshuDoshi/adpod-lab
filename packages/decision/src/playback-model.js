// What happens between the ad server's answer and a rendered ad: network time,
// wrapper hops, broken creatives. Used only by the simulator. Real players
// report these outcomes themselves.
const NETWORK = { medianMs: 380, spread: 0.7 };
const WRAPPER_HOP = { medianMs: 320, spread: 0.6 };

function tryAd(ad, profile, rng) {
  let hopsMs = 0;
  for (let i = 0; i < ad.wrappers; i += 1) hopsMs += rng.around(WRAPPER_HOP.medianMs, WRAPPER_HOP.spread);
  if (hopsMs > profile.clientTimeoutMs) return 301;
  let roll = rng.next();
  for (const [code, rate] of Object.entries(ad.errorRates)) {
    if (roll < rate) return Number(code);
    roll -= rate;
  }
  return null;
}

/**
 * Play a decided pod.
 * @returns {{timedOut: boolean, latencyMs: number, outcomes: {ad: object, position: number, error: number|null}[]}}
 */
export function playPod(decision, profile, rng) {
  const totalMs = Math.round(decision.latencyMs + rng.around(NETWORK.medianMs, NETWORK.spread));
  if (totalMs > profile.clientTimeoutMs) {
    return { timedOut: true, latencyMs: profile.clientTimeoutMs, outcomes: [] };
  }
  const outcomes = [];
  for (const winner of decision.ads) {
    for (const ad of [winner, ...winner.fallbacks]) {
      const error = tryAd(ad, profile, rng);
      outcomes.push({ ad, position: winner.slot + 1, error });
      if (error === null) break;
    }
  }
  return { timedOut: false, latencyMs: totalMs, outcomes };
}
