import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** The BigQuery schema file is the only definition of an event. */
export const SCHEMA = JSON.parse(readFileSync(new URL('../../../warehouse/schema.json', import.meta.url)));

const ENUMS = {
  event_name: ['stream_start', 'ad_request', 'ad_response', 'impression', 'quartile', 'ad_error', 'ad_skip', 'vast_beacon'],
  platform: ['web', 'android_tv', 'simulator'],
  stream_type: ['vod', 'live'],
  ad_format: ['video', 'display'],
  break_type: ['preroll', 'midroll', 'postroll'],
  quartile: ['first', 'midpoint', 'third', 'complete'],
};
const TYPE_CHECK = {
  STRING: (v) => typeof v === 'string' && v.length <= 200,
  INTEGER: Number.isSafeInteger,
  FLOAT: Number.isFinite,
  BOOLEAN: (v) => typeof v === 'boolean',
  TIMESTAMP: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)),
};
const COLUMNS = new Map(SCHEMA.map((c) => [c.name, c]));

/** Validate one event and fill the id, time and nulls. Throws TypeError with the reason. */
export function normalizeEvent(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('event must be an object');
  for (const key of Object.keys(input)) if (!COLUMNS.has(key)) throw new TypeError(`unknown field "${key}"`);
  const event = { event_id: randomUUID(), event_ts: new Date().toISOString(), is_simulated: false, ...input };
  const row = {};
  for (const { name, type, mode } of SCHEMA) {
    const value = event[name] ?? null;
    if (value === null) {
      if (mode === 'REQUIRED') throw new TypeError(`missing field "${name}"`);
    } else if (!TYPE_CHECK[type](value)) {
      throw new TypeError(`field "${name}" is not a valid ${type}`);
    } else if (ENUMS[name] && !ENUMS[name].includes(value)) {
      throw new TypeError(`field "${name}" has unexpected value "${value}"`);
    }
    row[name] = value;
  }
  row.event_ts = new Date(row.event_ts).toISOString();
  return row;
}
