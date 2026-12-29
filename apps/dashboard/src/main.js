import { explainError } from '/lib/vast/errors.js';
import { barChart, dataTable, h, legend, lineChart } from './charts.js';

const PROFILE_SERIES = [{ id: 'baseline', label: 'Baseline', color: 'var(--s1)' }, { id: 'tuned', label: 'Tuned', color: 'var(--s2)' }];
const NOTES = {
  simulated: 'Simulated traffic with invented demand, written by "npm run experiment". Demand is calibrated so the profiles fill about 62% and 81% of slots. It shows how the settings interact. It does not describe real viewers.',
  measured: 'Events from the players in this lab. Real playback, but mostly mock ads and few sessions, so read it as a check on the pipeline.',
};
const percent = (v) => (v === null ? 'none' : `${(100 * v).toFixed(1)}%`);
const dollars = (v) => `$${v.toFixed(2)}`;
const card = (title, note, wide, ...content) => h('section', { className: `card${wide ? ' wide' : ''}` }, h('h2', { textContent: title }), h('p', { textContent: note }), ...content);
const pick = (rows, match) => rows.find((r) => Object.entries(match).every(([k, v]) => r[k] === v));
const byProfile = (valueOf) => Object.fromEntries(PROFILE_SERIES.map((p) => [p.id, valueOf(p.id) ?? null]));

function tiles(report) {
  const pair = (valueOf, format) => PROFILE_SERIES.map((p) => { const v = valueOf(p.id); return v === null || v === undefined ? 'none' : format(v); }).join(' to ');
  const streams = report.monetization.reduce((n, r) => n + r.streams, 0);
  const items = [
    [pair((p) => pick(report.fill, { profile: p, ad_format: 'video' })?.fill_rate, percent), 'Video fill rate, baseline to tuned'],
    [pair((p) => pick(report.timeouts, { profile: p })?.timeout_rate, percent), 'Ad requests that timed out, baseline to tuned'],
    [streams.toLocaleString('en'), 'Streams'],
  ];
  return h('section', { className: 'card wide tiles' }, ...items.map(([value, label]) => h('div', { className: 'tile' }, h('strong', { textContent: value }), h('span', { textContent: label }))));
}

function perThousand(report, profile, format) {
  const rows = report.monetization.filter((r) => r.profile === profile);
  const streams = rows.reduce((n, r) => n + r.streams, 0);
  return streams ? (1000 * rows.reduce((n, r) => n + r[`${format}_revenue`], 0)) / streams : null;
}

function render(report) {
  if (!report.monetization.length) {
    return [card('No data yet', report.simulated ? 'Run "npm run experiment -- --db data/lab.db", then reload.' : 'Play a stream in the player, then reload.', true)];
  }
  const days = [...new Set(report.fillByDay.map((r) => r.day))];
  const breakNames = [...new Set(report.fillByBreak.map((r) => `${r.stream_type}|${r.break_type}`))];
  const codes = [...new Set(report.errors.map((r) => r.vast_error_code))].slice(0, 6);
  const requests = (p) => pick(report.timeouts, { profile: p })?.responses;
  const key = () => legend(PROFILE_SERIES);

  return [
    tiles(report),
    card('Fill rate by day', 'Video ads started, divided by slots requested', true, key(), lineChart({
      days, series: PROFILE_SERIES, format: (v) => `${Math.round(100 * v)}%`, ticks: [0, 0.25, 0.5, 0.75, 1],
      valueOf: (profile, day) => pick(report.fillByDay, { profile, day })?.fill_rate ?? null,
    }), dataTable(report.fillByDay)),
    card('Fill rate by break', 'Live mid-rolls have a fixed length, so they fill differently', false, key(), barChart({
      groups: breakNames.map((name) => {
        const [stream_type, break_type] = name.split('|');
        return { label: `${stream_type === 'vod' ? 'On demand' : 'Live'} ${break_type}`, values: byProfile((profile) => pick(report.fillByBreak, { profile, stream_type, break_type })?.fill_rate) };
      }), series: PROFILE_SERIES, format: percent, max: 1,
    }), dataTable(report.fillByBreak)),
    card('VAST errors', 'Errors per 100 ad requests, most common codes', false, key(), barChart({
      groups: codes.map((code) => ({
        label: `${code} ${{ wrapper: 'wrapper', media: 'media file', parse: 'parsing' }[explainError(code).stage] ?? 'other'}`,
        values: byProfile((profile) => (requests(profile) ? (100 * (pick(report.errors, { profile, vast_error_code: code })?.errors ?? 0)) / requests(profile) : null)),
      })), series: PROFILE_SERIES, format: (v) => v.toFixed(1),
    }), dataTable(report.errors)),
    card('Revenue per 1,000 streams', 'Video next to the display slot beside the player', false, key(), barChart({
      groups: ['video', 'display'].map((f) => ({ label: f === 'video' ? 'Video' : 'Display', values: byProfile((p) => perThousand(report, p, f)) })),
      series: PROFILE_SERIES, format: dollars,
    }), dataTable(report.monetization)),
    card('Fill rate, video and display', 'The same measure for both ad formats', false, key(), barChart({
      groups: ['video', 'display'].map((f) => ({ label: f === 'video' ? 'Video' : 'Display', values: byProfile((profile) => pick(report.fill, { profile, ad_format: f })?.fill_rate) })),
      series: PROFILE_SERIES, format: percent, max: 1,
    }), dataTable(report.fill)),
  ];
}

async function load(source) {
  for (const b of document.querySelectorAll('[data-source]')) b.setAttribute('aria-pressed', String(b.dataset.source === source));
  document.getElementById('note').textContent = NOTES[source];
  const main = document.getElementById('report');
  try {
    const response = await fetch(`/v1/report?source=${source}`);
    if (!response.ok) throw new Error(`server answered ${response.status}`);
    main.replaceChildren(...render(await response.json()));
  } catch (error) {
    main.replaceChildren(card('Could not load the report', error.message, true));
  }
}

for (const b of document.querySelectorAll('[data-source]')) b.addEventListener('click', () => load(b.dataset.source));
load('simulated');
