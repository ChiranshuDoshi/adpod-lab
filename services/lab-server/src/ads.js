import { setTimeout as sleep } from 'node:timers/promises';
import { createRng, decideDisplay, decidePod, getProfile } from '@adpod/decision';
import { buildVast, buildVmap } from '@adpod/vast';
import { sendFault } from './faults.js';
import { HttpError, sendJson, sendXml } from './http.js';

/** Mid-roll positions in the 60 second demo program. */
const MIDROLL_OFFSETS_S = [20, 40];
const oneOf = (value, allowed, name) => {
  if (!allowed.includes(value)) throw new HttpError(400, `${name} must be one of ${allowed.join(', ')}`);
  return value;
};

export function createAdServer({ creatives, media }) {
  const mediaFile = (base, creative) => ({
    url: `${base}/media/mp4/${creative.id}.mp4`, type: 'video/mp4', width: media.width, height: media.height, bitrate: 150,
  });

  /** Turn a decided ad into the shape the VAST builder wants. */
  function toVastAd(base, ad, position, fallback = false) {
    return {
      id: ad.creative.id, creativeId: ad.creative.id, title: ad.creative.title, advertiser: ad.creative.advertiser,
      durationS: ad.creative.durationS, mediaFiles: [mediaFile(base, ad.creative)], fallback,
      // The player reads this back to log who bought the ad and for how much.
      parameters: { buyer: ad.buyer, source: ad.source, cpm: ad.cpm, position },
    };
  }

  function podAds(base, decision) {
    const winners = decision.ads.map((ad) => toVastAd(base, ad, ad.slot + 1));
    const spares = decision.ads.flatMap((ad) => ad.fallbacks.map((f) => toVastAd(base, f, ad.slot + 1, true)));
    return [...winners, ...spares];
  }

  function hooks(base, { sid, platform, profile, breakType }) {
    const url = (event, ad) => `${base}/beacon?${new URLSearchParams({ sid, platform, profile, break: breakType, event, ad: ad?.id ?? '' })}`;
    return { eventUrl: url, errorUrl: (ad) => `${url('error', ad)}&code=[ERRORCODE]` };
  }

  function readParams(query) {
    const seed = Number(query.get('correlator') ?? Date.now());
    if (!Number.isSafeInteger(seed)) throw new HttpError(400, 'correlator must be a whole number');
    try {
      return { profile: getProfile(query.get('profile') ?? 'tuned'), sid: (query.get('sid') ?? 'anonymous').slice(0, 64), platform: query.get('platform') ?? 'web', rng: createRng(seed) };
    } catch (error) {
      throw new HttpError(400, error.message);
    }
  }

  /** GET /gampad/ads: same path and main parameters as a Google Ad Manager video tag. */
  async function videoAds(res, base, query) {
    const { profile, sid, platform, rng } = readParams(query);
    const output = oneOf(query.get('output') ?? 'vast', ['vast', 'vmap'], 'output');

    if (output === 'vast') {
      const breakType = oneOf(query.get('break') ?? 'preroll', ['preroll', 'midroll'], 'break');
      if (query.has('fault')) {
        const [creative] = creatives.values();
        const ad = toVastAd(base, { creative, buyer: 'fault-injector', source: 'programmatic', cpm: 1 }, 1);
        await sendFault(res, { fault: query.get('fault'), base, ad, clientTimeoutMs: profile.clientTimeoutMs, hooks: hooks(base, { sid, platform, profile: profile.id, breakType }) });
        return;
      }
      const decision = decidePod({ breakType, profile, creatives, rng });
      await sleep(decision.latencyMs);
      sendXml(res, buildVast(podAds(base, decision), hooks(base, { sid, platform, profile: profile.id, breakType })));
      return;
    }
    const breaks = [['pre', 0, 'preroll'], ...MIDROLL_OFFSETS_S.map((s, i) => [`mid-${i + 1}`, s, 'midroll'])].map(([id, offsetS, breakType]) => {
      const decision = decidePod({ breakType, profile, creatives, rng });
      return {
        id, offsetS, slots: decision.slotsRequested, latencyMs: decision.latencyMs,
        vastXml: buildVast(podAds(base, decision), hooks(base, { sid, platform, profile: profile.id, breakType })),
      };
    });
    await sleep(Math.max(...breaks.map((b) => b.latencyMs)));
    sendXml(res, buildVmap(breaks));
  }

  /** GET /display: the banner slot next to the player. */
  function displayAd(res, query) {
    const { rng } = readParams(query);
    const ad = decideDisplay(rng);
    sendJson(res, { ad: ad && { ...ad, title: rng.pick([...creatives.values()]).title } });
  }

  return { videoAds, displayAd };
}
