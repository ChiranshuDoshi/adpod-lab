// A profile is one set of pod and timeout settings. It is the unit of experiment:
// every logged event carries the profile id.
//
//   clientTimeoutMs   how long the player waits for the whole ad response
//   bidderTimeoutMs   how long the ad server waits for each bidder (OpenRTB tmax)
//   maxWrappers       longest redirect chain accepted
//   fallbackAds       runner-up ads to try when the winner fails to play
//   pods              slots, total length and allowed ad lengths per break type
const deepFreeze = (o) => { Object.values(o).forEach((v) => typeof v === 'object' && deepFreeze(v)); return Object.freeze(o); };

export const PROFILES = deepFreeze({
  baseline: {
    id: 'baseline',
    clientTimeoutMs: 1500,
    bidderTimeoutMs: 250,
    maxWrappers: 3,
    fallbackAds: 0,
    pods: {
      preroll: { slots: 2, maxS: 60, durations: [15, 30] },
      midroll: { slots: 4, maxS: 120, durations: [15, 30] },
    },
  },
  tuned: {
    id: 'tuned',
    clientTimeoutMs: 4000,
    bidderTimeoutMs: 600,
    maxWrappers: 2,
    fallbackAds: 1,
    pods: {
      preroll: { slots: 1, maxS: 30, durations: [15, 30] },
      midroll: { slots: 3, maxS: 90, durations: [15, 30] },
    },
  },
});

export function getProfile(id) {
  const profile = Object.hasOwn(PROFILES, id) ? PROFILES[id] : null;
  if (!profile) throw new RangeError(`Unknown profile "${id}"`);
  return profile;
}
