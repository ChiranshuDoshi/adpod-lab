// Mock demand. Every number here is invented; none comes from a real buyer. Bid
// rates and latencies are calibrated: baseline fills about 62%, tuned about 81%.

/** Direct deals, booked in the ad server. They win over programmatic when eligible. */
export const LINE_ITEMS = [
  { id: 'li-coffee', creatives: ['coffee-15', 'coffee-30'], cpm: 24, breakTypes: ['preroll'], share: 0.3 },
  { id: 'li-car', creatives: ['car-30'], cpm: 28, breakTypes: ['midroll'], share: 0.18 },
];

/**
 * Programmatic bidders.
 *   bidRate     chance of bidding on a slot
 *   latencyMs   median response time, with `spread` as the log-normal sigma
 *   wrappers    VAST redirects between the bid and the real ad
 *   errorRates  chance of each VAST error once the ad has won
 */
export const BIDDERS = [
  { id: 'dsp-fast', bidRate: 0.39, latencyMs: 80, spread: 0.35, cpm: 11, wrappers: 0, creatives: ['snacks-15', 'gym-15', 'car-30'], errorRates: { 400: 0.01 } },
  { id: 'dsp-premium', bidRate: 0.57, latencyMs: 190, spread: 0.45, cpm: 19, wrappers: 1, creatives: ['bank-30', 'bank-15', 'car-15', 'car-30'], errorRates: { 303: 0.04, 402: 0.02 } },
  { id: 'exchange-a', bidRate: 0.63, latencyMs: 215, spread: 0.5, cpm: 13, wrappers: 2, creatives: ['coffee-15', 'coffee-30', 'gym-15', 'bank-30'], errorRates: { 303: 0.08, 403: 0.02 } },
  { id: 'exchange-b', bidRate: 0.51, latencyMs: 300, spread: 0.6, cpm: 9, wrappers: 3, creatives: ['snacks-15', 'car-15', 'coffee-30'], errorRates: { 303: 0.1, 403: 0.03, 901: 0.02 } },
];

/** Display demand for the slot next to the player, used for the video comparison. */
export const DISPLAY = { bidRate: 0.93, cpm: 2.2, cpmSpread: 0.4 };
