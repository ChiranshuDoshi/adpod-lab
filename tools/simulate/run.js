// Runs the pod and timeout experiment on simulated traffic.
//   npm run experiment                      compare baseline with tuned
//   npm run experiment -- --ablation        change one setting at a time
//   npm run experiment -- --db data/lab.db  also store the events for the dashboard
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { PROFILES } from '../../packages/decision/src/index.js';
import { installViews, readReport, SqliteStore } from '../../packages/telemetry/src/index.js';
import { simulate } from './simulate.js';

const { values: args } = parseArgs({
  options: {
    sessions: { type: 'string', default: '6000' },
    seed: { type: 'string', default: '1' },
    start: { type: 'string', default: '2026-11-02' },
    days: { type: 'string', default: '14' },
    db: { type: 'string' },
    ndjson: { type: 'string' },
    ablation: { type: 'boolean', default: false },
  },
});
const [sessions, seed, days] = [args.sessions, args.seed, args.days].map(Number);
if (![sessions, seed, days].every(Number.isInteger) || sessions < 1 || days < 1) throw new RangeError('sessions, seed and days must be whole numbers');

const percent = (x) => `${(100 * x).toFixed(1)}%`;

async function measure(profile, store) {
  const events = simulate({ profile, sessions, seed, startDay: args.start, days });
  await store.write(events);
  return events;
}

function printReport(store, order) {
  const report = readReport(store, { simulated: true });
  const rows = order.map((id) => {
    const fill = report.fill.find((r) => r.profile === id && r.ad_format === 'video');
    const wait = report.timeouts.find((r) => r.profile === id);
    const money = report.monetization.filter((r) => r.profile === id);
    const sum = (key) => money.reduce((s, r) => s + r[key], 0);
    return {
      profile: id,
      slots: fill.slots,
      impressions: fill.impressions,
      'fill rate': percent(fill.fill_rate),
      'request timeouts': percent(wait.timeout_rate),
      'video $ / 1000 streams': (1000 * sum('video_revenue') / sum('streams')).toFixed(2),
      'display $ / 1000 streams': (1000 * sum('display_revenue') / sum('streams')).toFixed(2),
    };
  });
  console.table(rows);
}

if (args.ablation) {
  const { baseline, tuned } = PROFILES;
  const timeouts = { clientTimeoutMs: tuned.clientTimeoutMs, bidderTimeoutMs: tuned.bidderTimeoutMs };
  const variants = [
    baseline,
    { ...baseline, id: 'pods only', pods: tuned.pods, separation: tuned.separation },
    { ...baseline, id: 'timeouts only', ...timeouts },
    { ...baseline, id: 'fallback only', fallbackAds: tuned.fallbackAds },
    { ...baseline, id: 'pods + timeouts', pods: tuned.pods, separation: tuned.separation, ...timeouts },
    tuned,
  ];
  const store = new SqliteStore();
  installViews(store);
  for (const v of variants) await measure(v, store);
  printReport(store, variants.map((v) => v.id));
} else {
  const store = new SqliteStore(args.db);
  installViews(store);
  // Replace earlier simulated rows, and only those: measured events stay.
  store.exec('DELETE FROM ad_events WHERE is_simulated = 1');
  const events = [];
  for (const id of ['baseline', 'tuned']) events.push(...await measure(PROFILES[id], store));
  if (args.ndjson) writeFileSync(args.ndjson, `${events.map((e) => JSON.stringify(e)).join('\n')}\n`);
  printReport(store, ['baseline', 'tuned']);
  await store.close();
}
console.log('Simulated traffic with invented demand. These are not measurements of real viewers.');
