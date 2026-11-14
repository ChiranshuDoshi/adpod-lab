// Creates the BigQuery table and views, or prints the SQL with --dry-run.
//   npm run warehouse -- my-project.adpod_lab
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { loadViews } from '../packages/telemetry/src/index.js';

const dryRun = process.argv.includes('--dry-run');
const target = process.argv.slice(2).find((a) => !a.startsWith('--'));
const match = /^([\w-]+)\.(\w+)$/.exec(target ?? '');
if (!match) {
  console.error('Usage: npm run warehouse -- <project>.<dataset> [--dry-run]');
  process.exit(1);
}
const [, project, dataset] = match;
const table = `${project}.${dataset}.ad_events`;
const columns = JSON.parse(readFileSync(new URL('./schema.json', import.meta.url)))
  .map((c) => `  ${c.name} ${c.type === 'BOOLEAN' ? 'BOOL' : c.type === 'INTEGER' ? 'INT64' : c.type === 'FLOAT' ? 'FLOAT64' : c.type}${c.mode === 'REQUIRED' ? ' NOT NULL' : ''}`);

// Partitioned by day and clustered by the usual filters, so a dashboard query
// scans only the days it shows.
const sql = [
  `CREATE SCHEMA IF NOT EXISTS \`${project}.${dataset}\`;`,
  `CREATE TABLE IF NOT EXISTS \`${table}\` (\n${columns.join(',\n')}\n)\nPARTITION BY DATE(event_ts)\nCLUSTER BY event_name, profile, platform;`,
  ...loadViews(table).map((v) => `CREATE OR REPLACE VIEW \`${project}.${dataset}.${v.name}\` AS\n${v.sql};`),
].join('\n\n');

if (dryRun) {
  console.log(sql);
} else {
  const run = spawnSync('bq', ['query', `--project_id=${project}`, '--use_legacy_sql=false'], { input: sql, stdio: ['pipe', 'inherit', 'inherit'] });
  if (run.error) console.error(`Could not run bq: ${run.error.message}`);
  process.exit(run.status ?? 1);
}
