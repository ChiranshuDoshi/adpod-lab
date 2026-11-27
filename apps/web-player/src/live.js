import { LiveAdTracker } from './trackers.js';

const HLS_OPTIONS = { liveSyncDurationCount: 2 };

/** Live HLS from the lab. The server splices the ads, the player only reports them. */
export class LabLiveSession {
  constructor({ video, telemetry, profileId, sid, onStatus }) {
    Object.assign(this, { video, telemetry, profileId, sid, onStatus });
    this.tracker = new LiveAdTracker();
    this.breaks = [];
  }

  async start() {
    const response = await fetch(`/live/sessions?profile=${encodeURIComponent(this.profileId)}`, { method: 'POST' });
    if (!response.ok) throw new Error(`live session refused (${response.status})`);
    const { manifestUrl, adsUrl } = await response.json();
    if (this.stopped) return;
    this.hls = new window.Hls(HLS_OPTIONS);
    this.hls.on(window.Hls.Events.LEVEL_UPDATED, async () => {
      try {
        this.breaks = (await (await fetch(adsUrl)).json()).breaks ?? [];
      } catch { /* The next playlist refresh tries again. */ }
    });
    this.hls.on(window.Hls.Events.ERROR, (_, data) => {
      if (data.fatal) this.onStatus(`Live stream stopped: ${data.details}`);
    });
    this.hls.loadSource(manifestUrl);
    this.hls.attachMedia(this.video);
    this.timer = setInterval(() => this.#tick(), 250);
    await this.video.play();
  }

  #tick() {
    const now = this.hls.playingDate?.getTime();
    if (!now) return;
    const ad = LiveAdTracker.current(now, this.breaks);
    this.onStatus(ad ? `Live ad ${ad.position}: ${ad.id}` : 'Live program');
    for (const e of this.tracker.update(now, this.breaks)) {
      const base = { ad_format: 'video', break_type: 'midroll', request_id: `${this.sid}-${e.break.breakId}` };
      if (e.type === 'break') {
        this.telemetry.log('ad_request', { ...base, slots_requested: e.break.slots });
        this.telemetry.log('ad_response', { ...base, ads_returned: e.break.ads.length, latency_ms: e.break.latencyMs, timed_out: false });
        continue;
      }
      const detail = { ...base, ad_id: e.ad.id, ad_position: e.ad.position, ad_duration_s: e.ad.durationS, buyer: e.ad.buyer, demand_source: e.ad.source };
      if (e.type === 'impression') this.telemetry.log('impression', { ...detail, revenue_usd: e.ad.cpm / 1000 });
      else this.telemetry.log('quartile', { ...detail, quartile: e.quartile });
    }
  }

  resize() {}

  togglePause() {
    if (this.video.paused) this.video.play(); else this.video.pause();
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.hls?.destroy();
  }
}
