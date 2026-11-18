import { BREAK_S, describe, SEGMENT_S, segmentAt, startOf } from './timeline.js';

export const WINDOW = 6;

/** Clip and segment index to show. Break time without an ad shows the slate. */
function clipAt(segment, podFor) {
  const slot = describe(segment);
  if (slot.kind === 'program') return { clip: 'content', index: slot.index };
  let index = slot.index;
  for (const ad of podFor(slot.breakId)) {
    const length = ad.durationS / SEGMENT_S;
    if (index < length) return { clip: ad.id, index };
    index -= length;
  }
  return { clip: 'slate', index: 0 };
}

const continues = (previous, next) => previous.clip === next.clip && next.index === previous.index + 1;

/**
 * Build the media playlist one viewer sees now.
 *
 * EXT-X-DISCONTINUITY-SEQUENCE must stay exact while ads of different lengths
 * scroll out of the window, or players lose their place. It is recounted from the
 * first segment of the session, which works because a pod never changes once decided.
 *
 * @param {object} o
 * @param {number} o.nowMs
 * @param {number} o.firstSegment  first segment this session was ever shown
 * @param {(breakId: number) => {id: string, durationS: number}[]} o.podFor
 * @param {string} [o.mediaBase]
 */
export function buildPlaylist({ nowMs, firstSegment, podFor, mediaBase = '/media/hls' }) {
  const end = segmentAt(nowMs); // the segment now being "recorded" is not listed yet
  const start = Math.max(firstSegment, end - WINDOW);
  const isBreakAt = (segment) => segment > firstSegment && !continues(clipAt(segment - 1, podFor), clipAt(segment, podFor));

  let discontinuities = 0;
  for (let s = firstSegment + 1; s < start; s += 1) if (isBreakAt(s)) discontinuities += 1;

  const lines = [
    '#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${SEGMENT_S}`,
    `#EXT-X-MEDIA-SEQUENCE:${start}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${discontinuities}`,
  ];
  let mapped = null;
  for (let s = start; s < end; s += 1) {
    const { clip, index } = clipAt(s, podFor);
    const slot = describe(s);
    if (isBreakAt(s)) lines.push('#EXT-X-DISCONTINUITY');
    if (clip !== mapped) lines.push(`#EXT-X-MAP:URI="${mediaBase}/${clip}/init.mp4"`);
    if (slot.kind === 'break' && slot.index === 0) lines.push(`#EXT-X-CUE-OUT:${BREAK_S}`);
    if (slot.kind === 'program' && slot.index === 0) lines.push('#EXT-X-CUE-IN');
    lines.push(`#EXT-X-PROGRAM-DATE-TIME:${new Date(startOf(s)).toISOString()}`, `#EXTINF:${SEGMENT_S.toFixed(3)},`, `${mediaBase}/${clip}/seg${index}.m4s`);
    mapped = clip;
  }
  return `${lines.join('\n')}\n`;
}
