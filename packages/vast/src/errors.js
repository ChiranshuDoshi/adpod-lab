// VAST error codes (IAB VAST 4.x, section 2.3.6), each with the stage of the ad
// lifecycle that failed and who usually has to fix it.
const row = (code, stage, owner, meaning, fix) => [code, Object.freeze({ code, stage, owner, meaning, fix })];

export const VAST_ERRORS = new Map([
  row(100, 'parse', 'ad server', 'XML parsing error', 'Validate the response: unescaped "&", HTML error pages and truncated bodies are the usual cause.'),
  row(101, 'parse', 'ad server', 'VAST schema validation error', 'Check that required elements such as AdSystem, Impression and MediaFiles are present.'),
  row(102, 'parse', 'ad server', 'VAST version not supported', 'Request a version the player supports.'),
  row(200, 'trafficking', 'ad ops', 'Ad type not expected by the player', 'Check that a linear slot is not receiving a non-linear ad.'),
  row(201, 'trafficking', 'ad ops', 'Unexpected linearity', 'Match the creative linearity to the slot.'),
  row(202, 'trafficking', 'ad ops', 'Unexpected duration', 'Align the creative length with the min and max duration in the ad request.'),
  row(203, 'trafficking', 'ad ops', 'Unexpected size', 'Align the creative size with the player size.'),
  row(300, 'wrapper', 'demand partner', 'General wrapper error', 'Open the last wrapper in the chain by hand.'),
  row(301, 'wrapper', 'demand partner', 'Timeout loading a wrapper VAST URI', 'Raise the load timeout, then remove the slowest partners.'),
  row(302, 'wrapper', 'demand partner', 'Wrapper limit reached', 'Ask the partner for a shorter chain.'),
  row(303, 'wrapper', 'demand partner', 'No ad after one or more wrappers', 'Turn on fallback ads so an empty wrapper does not lose the slot.'),
  row(400, 'media', 'creative', 'General linear ad error', 'Play the media file outside the player to separate file problems from player problems.'),
  row(401, 'media', 'creative', 'Media file not found', 'Look for expired CDN links and 403 or 404 responses.'),
  row(402, 'media', 'creative', 'Timeout loading the media file', 'Add lower bitrate renditions and check the CDN.'),
  row(403, 'media', 'creative', 'No supported media file', 'Always include an H.264 MP4 rendition.'),
  row(405, 'media', 'creative', 'Problem displaying the media file', 'Re-encode with a TV-safe profile (H.264 High, level 4.1 or lower).'),
  row(500, 'non-linear', 'creative', 'General non-linear ad error', 'Check the overlay resource.'),
  row(600, 'companion', 'creative', 'General companion ad error', 'Check the companion resource.'),
  row(900, 'other', 'unknown', 'Undefined error', 'Read the player log. The code on its own says very little.'),
  row(901, 'other', 'creative', 'General VPAID error', 'Exclude VPAID. It does not run on TV devices.'),
]);

/** Look up a code. Unknown codes fall back to the generic entry of their family. */
export function explainError(code) {
  const n = Number(code);
  return VAST_ERRORS.get(n) ?? VAST_ERRORS.get(Math.floor(n / 100) * 100) ?? VAST_ERRORS.get(900);
}

export class VastError extends Error {
  constructor(code, detail) {
    super(`VAST ${code}: ${explainError(code).meaning}${detail ? ` (${detail})` : ''}`);
    this.name = 'VastError';
    this.code = code;
  }
}
