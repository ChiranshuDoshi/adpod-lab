import { explainError } from '/lib/vast/errors.js';
import { PROFILES } from '/lib/decision/profiles.js';
import { DaiLiveSession } from './dai.js';
import { LabLiveSession } from './live.js';
import { enableRemote } from './remote.js';
import { customTag, SOURCES } from './sources.js';
import { TelemetryClient } from './telemetry-client.js';
import { VodSession } from './vod.js';

const $ = (id) => document.getElementById(id);
const FAULTS = [['', 'None'], ['timeout', 'Slow response'], ['empty', 'No fill'], ...['100', '101', '301', '302', '303', '401', '402', '403', '901'].map((c) => [c, c])];
const state = { source: 'lab-vmap', profile: 'tuned', fault: '' };
let current = null;

function choices(id, key, items) {
  const render = () => {
    for (const button of $(id).children) button.setAttribute('aria-pressed', String(button.dataset.value === state[key]));
    $('fault-set').hidden = !SOURCES.find((s) => s.id === state.source)?.lab;
  };
  for (const [value, label, title] of items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.value = value;
    button.textContent = label;
    if (title) button.title = title;
    button.addEventListener('click', () => { state[key] = value; render(); });
    $(id).append(button);
  }
  render();
}

function describe(e) {
  switch (e.event_name) {
    case 'ad_request': return `${e.ad_format} ${e.break_type ?? ''} asks for ${e.slots_requested}`;
    case 'ad_response': return `${e.ads_returned} ads${e.latency_ms === undefined ? '' : ` in ${e.latency_ms} ms`}${e.timed_out ? ', too late' : ''}`;
    case 'impression': return `${e.ad_id ?? e.ad_format}${e.buyer ? ` from ${e.buyer}` : ''}`;
    case 'quartile': return `${e.ad_id} ${e.quartile}`;
    case 'ad_error': return `${e.vast_error_code} ${explainError(e.vast_error_code).meaning}`;
    default: return e.stream_type;
  }
}

function showEvent(event) {
  const row = document.createElement('li');
  row.className = event.event_name;
  for (const text of [event.event_ts.slice(11, 19), event.event_name, describe(event)]) {
    const cell = document.createElement('span');
    cell.textContent = text;
    row.append(cell);
  }
  $('log').prepend(row);
  while ($('log').children.length > 200) $('log').lastChild.remove();
}

async function loadDisplay(telemetry, session) {
  const slot = $('display-slot');
  slot.className = '';
  slot.textContent = 'Display ad slot';
  telemetry.log('ad_request', { ad_format: 'display', slots_requested: 1 });
  const { ad } = await (await fetch(`/display?correlator=${Date.now()}`)).json();
  if (!ad || current !== session) return;
  slot.className = 'filled';
  slot.textContent = `${ad.title} (display ad)`;
  telemetry.log('impression', { ad_format: 'display', buyer: ad.buyer, demand_source: ad.source, revenue_usd: ad.cpm / 1000 });
}

const onStatus = (text) => { $('status').textContent = text; };

function stop() {
  if (!current) return;
  current.player.stop();
  current.telemetry.close();
  current = null;
  $('pause').disabled = true;
  $('stop').disabled = true;
  onStatus('Stopped');
}

async function start() {
  stop();
  const own = $('tag').value.trim();
  const ownTag = own ? customTag(own) : null;
  if (own && !ownTag) {
    onStatus('The custom tag must be a full https address');
    return;
  }
  const picked = SOURCES.find((s) => s.id === state.source);
  const source = ownTag ? { id: 'custom', kind: 'vod', tag: ownTag } : { ...picked, tag: picked.tag && `${picked.tag}${Date.now()}` };
  if (source.kind === 'vod' && !window.google?.ima) {
    onStatus('The Google IMA SDK did not load. Check the network or an ad blocker.');
    return;
  }
  const sid = crypto.randomUUID();
  const telemetry = new TelemetryClient({ session_id: sid, profile: state.profile, platform: 'web', stream_type: source.kind === 'vod' ? 'vod' : 'live' }, showEvent);
  const options = { video: $('video'), adLayer: $('ad-layer'), telemetry, source, profileId: state.profile, fault: state.fault, sid, onStatus };
  const Player = { vod: VodSession, 'lab-live': LabLiveSession, 'dai-live': DaiLiveSession }[source.kind];
  const player = new Player(options);
  const session = { player, telemetry };
  current = session;
  $('pause').disabled = false;
  $('stop').disabled = false;
  onStatus('Loading');
  telemetry.log('stream_start');
  loadDisplay(telemetry, session).catch((error) => console.warn('display ad failed', error));
  try {
    await player.start();
  } catch (error) {
    if (current === session) { stop(); onStatus(`Could not start: ${error.message}`); }
  }
}

choices('sources', 'source', SOURCES.map((s) => [s.id, s.label, s.hint]));
choices('profiles', 'profile', Object.keys(PROFILES).map((id) => [id, id[0].toUpperCase() + id.slice(1)]));
choices('faults', 'fault', FAULTS);
$('play').addEventListener('click', start);
$('stop').addEventListener('click', stop);
$('pause').addEventListener('click', () => current?.player.togglePause());
$('custom').addEventListener('submit', (e) => { e.preventDefault(); start(); });
addEventListener('resize', () => current?.player.resize());
enableRemote({ onPlayPause: () => (current ? current.player.togglePause() : start()), onBack: stop });
$('play').focus();
