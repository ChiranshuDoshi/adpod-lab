const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Buffers rows and streams them to BigQuery. `table` needs one method,
 * insert(rows, options), which is what @google-cloud/bigquery provides.
 */
export class BigQuerySink {
  #table;
  #options;
  #queue = [];
  #timer = null;
  #flushing = null;
  dropped = 0;

  constructor(table, { batchSize = 500, flushMs = 5000, maxQueue = 20_000, retries = 3, retryMs = 500 } = {}) {
    this.#table = table;
    this.#options = { batchSize, flushMs, maxQueue, retries, retryMs };
  }

  add(rows) {
    this.#queue.push(...rows);
    // A long outage must not eat all memory: keep the newest rows, count the rest.
    const excess = this.#queue.length - this.#options.maxQueue;
    if (excess > 0) {
      this.#queue.splice(0, excess);
      this.dropped += excess;
    }
    if (this.#queue.length >= this.#options.batchSize) this.flush();
    else this.#timer ??= setTimeout(() => this.flush(), this.#options.flushMs).unref();
  }

  /** Send everything queued. Calls made during a flush join it. */
  flush() {
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#flushing ??= this.#drain().finally(() => { this.#flushing = null; });
    return this.#flushing;
  }

  async #drain() {
    while (this.#queue.length) await this.#send(this.#queue.splice(0, this.#options.batchSize));
  }

  async #send(rows) {
    // insertId lets BigQuery drop duplicates when a retry repeats a row.
    const payload = rows.map((json) => ({ insertId: json.event_id, json }));
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.#table.insert(payload, { raw: true });
        return;
      } catch (error) {
        if (attempt >= this.#options.retries) {
          this.dropped += rows.length;
          console.error(`BigQuery insert failed, ${rows.length} rows dropped: ${error.message}`);
          return;
        }
        await wait(this.#options.retryMs * 2 ** attempt);
      }
    }
  }
}

/** Connect to dataset "project.dataset". The client library is loaded only here. */
export async function connectBigQuery(target) {
  const match = /^([\w-]+)\.(\w+)$/.exec(target);
  if (!match) throw new Error('BQ_DATASET must look like "my-project.adpod_lab"');
  const { BigQuery } = await import('@google-cloud/bigquery');
  return new BigQuerySink(new BigQuery({ projectId: match[1] }).dataset(match[2]).table('ad_events'));
}
