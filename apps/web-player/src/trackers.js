// Decide from the playhead which breaks and ads the viewer reached. No DOM and no
// clock here, so this logic is unit tested in Node.

/**
 * Client-side breaks (VMAP). IMA says nothing about a break that came back empty,
 * so unfilled slots would vanish from the numbers. This tracker counts a break when
 * the playhead reaches it, filled or not.
 */
export class BreakTracker {
  constructor(breaks) {
    this.pending = breaks.map((b, index) => ({ ...b, index })).filter((b) => b.offsetS !== 'end').sort((a, b) => a.offsetS - b.offsetS);
  }

  /** Breaks reached since the last call, in order. */
  reach(timeS) {
    const due = [];
    while (this.pending.length && this.pending[0].offsetS <= timeS) due.push(this.pending.shift());
    return due;
  }
}

const QUARTILES = [[0.25, 'first'], [0.5, 'midpoint'], [0.75, 'third'], [0.98, 'complete']];

/**
 * Server-inserted ads (live). The video never changes source, so ads are found by
 * comparing the program date time on screen with the break list from the stitcher.
 */
export class LiveAdTracker {
  #seen = new Set();

  #once(key) {
    if (this.#seen.has(key)) return false;
    this.#seen.add(key);
    return true;
  }

  /**
   * @returns {{type: 'break'|'impression'|'quartile', break: object, ad?: object, quartile?: string}[]}
   */
  update(nowMs, breaks) {
    const events = [];
    for (const b of breaks) {
      if (nowMs < b.startMs || nowMs >= b.startMs + b.durationS * 1000) continue;
      if (this.#once(b.breakId)) events.push({ type: 'break', break: b });
      for (const ad of b.ads) {
        const progress = (nowMs - ad.startMs) / (ad.durationS * 1000);
        if (progress < 0 || progress >= 1) continue;
        const key = `${b.breakId}/${ad.position}`;
        if (this.#once(key)) events.push({ type: 'impression', break: b, ad });
        for (const [mark, quartile] of QUARTILES) {
          if (progress >= mark && this.#once(`${key}/${quartile}`)) events.push({ type: 'quartile', break: b, ad, quartile });
        }
      }
    }
    return events;
  }

  static current(nowMs, breaks) {
    return breaks.flatMap((b) => b.ads).find((ad) => nowMs >= ad.startMs && nowMs < ad.startMs + ad.durationS * 1000) ?? null;
  }
}
