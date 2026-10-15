import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { SCHEMA } from './events.js';

const SQLITE_TYPE = { STRING: 'TEXT', TIMESTAMP: 'TEXT', INTEGER: 'INTEGER', FLOAT: 'REAL', BOOLEAN: 'INTEGER' };

/** Local stand-in for BigQuery: same columns, no account needed. */
export class SqliteStore {
  #db;
  #insert;

  constructor(path = ':memory:') {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    if (path !== ':memory:') this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL');
    const columns = SCHEMA.map((c) => `${c.name} ${SQLITE_TYPE[c.type]}${c.name === 'event_id' ? ' PRIMARY KEY' : ''}${c.mode === 'REQUIRED' ? ' NOT NULL' : ''}`);
    this.#db.exec(`CREATE TABLE IF NOT EXISTS ad_events (${columns.join(', ')})`);
    this.#insert = this.#db.prepare(`INSERT OR IGNORE INTO ad_events VALUES (${SCHEMA.map(() => '?').join(', ')})`);
  }

  /** Insert normalized rows in one transaction. Repeated event ids are ignored. */
  async write(rows) {
    this.#db.exec('BEGIN');
    try {
      for (const row of rows) {
        this.#insert.run(...SCHEMA.map(({ name }) => (typeof row[name] === 'boolean' ? Number(row[name]) : row[name])));
      }
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  query(sql, ...params) {
    return this.#db.prepare(sql).all(...params).map((r) => ({ ...r }));
  }

  exec(sql) {
    this.#db.exec(sql);
  }

  async close() {
    this.#db.close();
  }
}
