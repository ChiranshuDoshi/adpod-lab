// The live channel is a pure function of the clock. It loops a 60 second program
// followed by a 30 second ad break, cut in 5 second segments. No process writes
// segments: any server, started at any time, agrees on what is on air.
export const SEGMENT_S = 5;
export const PROGRAM_SEGMENTS = 12;
export const BREAK_SEGMENTS = 6;
export const BREAK_S = BREAK_SEGMENTS * SEGMENT_S;
const LOOP = PROGRAM_SEGMENTS + BREAK_SEGMENTS;

/** Media sequence numbers count from here, which keeps them small for TV players. */
export const ORIGIN_MS = Date.UTC(2026, 0, 1);

export const segmentAt = (nowMs) => Math.floor((nowMs - ORIGIN_MS) / 1000 / SEGMENT_S);
export const startOf = (segment) => ORIGIN_MS + segment * SEGMENT_S * 1000;

/** What the channel carries at a segment, before any ad is inserted. */
export function describe(segment) {
  const loop = Math.floor(segment / LOOP);
  const offset = segment - loop * LOOP;
  return offset < PROGRAM_SEGMENTS
    ? { kind: 'program', index: offset }
    : { kind: 'break', breakId: loop, index: offset - PROGRAM_SEGMENTS };
}

export const breakStart = (breakId) => breakId * LOOP + PROGRAM_SEGMENTS;
