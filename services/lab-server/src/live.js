import { randomUUID } from 'node:crypto';
import { createRng, decidePod, getProfile } from '@adpod/decision';
import { BREAK_S, breakStart, buildPlaylist, segmentAt, SEGMENT_S, startOf, WINDOW } from '@adpod/stitcher';
import { HttpError, send, sendJson } from './http.js';

const IDLE_MS = 5 * 60_000;
const MAX_SESSIONS = 1000;

/** Server-side ad insertion: every viewer gets their own playlist and own ads. */
export function createLive({ creatives, now = Date.now, newSeed = () => Math.floor(Math.random() * 2 ** 32) }) {
  const sessions = new Map();

  function sweep() {
    for (const [id, s] of sessions) if (now() - s.lastSeen > IDLE_MS) sessions.delete(id);
  }

  /** POST /live/sessions?profile= */
  function createSession(res, base, query) {
    let profile;
    try {
      profile = getProfile(query.get('profile') ?? 'tuned');
    } catch (error) {
      throw new HttpError(400, error.message);
    }
    sweep();
    if (sessions.size >= MAX_SESSIONS) throw new HttpError(503, 'too many live sessions');
    const id = randomUUID();
    sessions.set(id, { profile, rng: createRng(newSeed()), firstSegment: segmentAt(now()) - WINDOW, breaks: new Map(), lastSeen: now() });
    sendJson(res, { sessionId: id, manifestUrl: `${base}/live/${id}/index.m3u8`, adsUrl: `${base}/live/${id}/ads.json` }, 201);
  }

  function podFor(session, breakId) {
    // A viewer who joined during a break sees the slate for the rest of it: the
    // earlier segments of that break are already in the player.
    if (breakStart(breakId) < session.firstSegment + WINDOW) return [];
    let entry = session.breaks.get(breakId);
    if (!entry) {
      const decision = decidePod({ breakType: 'midroll', live: true, profile: session.profile, creatives, rng: session.rng });
      let startMs = startOf(breakStart(breakId));
      const ads = decision.ads.map((ad, i) => {
        const placed = { id: ad.creative.id, durationS: ad.creative.durationS, startMs, position: i + 1, buyer: ad.buyer, source: ad.source, cpm: ad.cpm };
        startMs += ad.creative.durationS * 1000;
        return placed;
      });
      entry = { breakId, startMs: startOf(breakStart(breakId)), durationS: BREAK_S, slots: decision.slotsRequested, latencyMs: decision.latencyMs, ads };
      session.breaks.set(breakId, entry);
    }
    return entry.ads;
  }

  function find(id) {
    const session = sessions.get(id);
    if (!session) throw new HttpError(404, 'unknown or expired live session');
    session.lastSeen = now();
    return session;
  }

  function manifest(res, id) {
    const session = find(id);
    const body = buildPlaylist({ nowMs: now(), firstSegment: session.firstSegment, podFor: (b) => podFor(session, b) });
    send(res, 200, 'application/vnd.apple.mpegurl', body);
  }

  /** The player needs this to know which ad is on screen, since video is seamless. */
  function adsJson(res, id) {
    const session = find(id);
    const since = now() - 4 * WINDOW * SEGMENT_S * 1000;
    sendJson(res, { breaks: [...session.breaks.values()].filter((b) => b.startMs + BREAK_S * 1000 > since) });
  }

  return { createSession, manifest, adsJson };
}
