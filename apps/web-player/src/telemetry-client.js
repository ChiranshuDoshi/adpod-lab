// Batches events and posts them to the collector. Losing an event is acceptable,
// disturbing playback is not: every failure here is swallowed after a warning.
export class TelemetryClient {
  #queue = [];
  #context;
  #onEvent;

  constructor(context, onEvent = () => {}) {
    this.#context = context;
    this.#onEvent = onEvent;
    this.timer = setInterval(() => this.flush(), 2000);
    this.onHide = () => this.flush(true);
    addEventListener('pagehide', this.onHide);
  }

  log(event_name, fields = {}) {
    const event = { event_id: crypto.randomUUID(), event_ts: new Date().toISOString(), ...this.#context, event_name, ...fields };
    this.#queue.push(event);
    this.#onEvent(event);
  }

  flush(leaving = false) {
    if (!this.#queue.length) return;
    const body = new Blob([JSON.stringify(this.#queue.splice(0))], { type: 'application/json' });
    // A normal request may be cancelled while the page closes. A beacon is not.
    if (leaving) navigator.sendBeacon('/v1/events', body);
    else {
      fetch('/v1/events', { method: 'POST', body })
        .then(async (r) => { if (!r.ok) console.warn('collector refused events', await r.text()); })
        .catch((error) => console.warn('collector unreachable', error));
    }
  }

  close() {
    clearInterval(this.timer);
    removeEventListener('pagehide', this.onHide);
    this.flush();
  }
}
