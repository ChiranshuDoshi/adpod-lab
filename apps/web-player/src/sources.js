// What the player can play. Google's entries are its public IMA sample tags.
const SAMPLES = 'https://pubads.g.doubleclick.net/gampad/ads?iu=/21775744923/external/';
const COMMON = '&sz=640x480&gdfp_req=1&env=vp&output=';

export const SOURCES = [
  { id: 'lab-vmap', label: 'Lab VMAP', hint: 'Pre-roll and two mid-rolls', kind: 'vod', lab: 'vmap' },
  { id: 'lab-vast', label: 'Lab VAST', hint: 'One pre-roll pod', kind: 'vod', lab: 'vast' },
  { id: 'lab-live', label: 'Lab live', hint: 'HLS, ads stitched on the server', kind: 'lab-live' },
  { id: 'gam-vast', label: 'Google VAST', hint: 'Public sample, linear', kind: 'vod', tag: `${SAMPLES}single_ad_samples${COMMON}vast&unviewed_position_start=1&cust_params=sample_ct%3Dlinear&correlator=` },
  { id: 'gam-vmap', label: 'Google VMAP', hint: 'Public sample, pre, mid and post pods', kind: 'vod', tag: `${SAMPLES}vmap_ad_samples${COMMON}vmap&unviewed_position_start=1&cust_params=sample_ar%3Dpremidpostpod&ad_rule=1&cmsid=496&vid=short_onecue&correlator=` },
  { id: 'gam-dai', label: 'Google DAI live', hint: 'Public sample live stream', kind: 'dai-live', assetKey: 'c-rArva4ShKVIAkNfy6HUQ' },
];

export function labTag({ output, profile, sid, fault }) {
  const params = new URLSearchParams({ iu: '/lab/ctv', output, profile, sid, platform: 'web', correlator: String(Date.now()) });
  if (fault) params.set('fault', fault);
  return `/gampad/ads?${params}`;
}

/** Any Google Ad Manager video tag, for example from your own test network. */
export function customTag(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  url.searchParams.set('correlator', String(Date.now()));
  return url.href;
}
