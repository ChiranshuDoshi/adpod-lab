const SDK_URL = 'https://imasdk.googleapis.com/js/sdkloader/ima3_dai.js';
const QUARTILES = { FIRST_QUARTILE: 'first', MIDPOINT: 'midpoint', THIRD_QUARTILE: 'third', COMPLETE: 'complete' };

let sdk;
function loadSdk() {
  sdk ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.onload = resolve;
    script.onerror = () => { sdk = undefined; reject(new Error('the Google DAI SDK did not load')); };
    document.head.append(script);
  });
  return sdk;
}

/** A live stream whose ads are inserted by Google (IMA DAI), for comparison with ours. */
export class DaiLiveSession {
  constructor({ video, adLayer, telemetry, source, sid, onStatus }) {
    Object.assign(this, { video, adLayer, telemetry, source, sid, onStatus });
    this.breakNumber = 0;
  }

  async start() {
    await loadSdk();
    if (this.stopped) return;
    const { api } = window.google.ima.dai;
    const { Type } = api.StreamEvent;
    this.manager = new api.StreamManager(this.video, this.adLayer);
    const on = (type, handler) => this.manager.addEventListener(type, handler, false);
    on(Type.LOADED, (e) => this.#play(e.getStreamData().url));
    on(Type.ERROR, (e) => this.onStatus(`Google DAI error: ${e.getStreamData().errorMessage}`));
    on(Type.AD_BREAK_STARTED, () => { this.breakNumber += 1; this.requested = false; this.adLayer.classList.add('active'); });
    on(Type.AD_BREAK_ENDED, () => { this.adLayer.classList.remove('active'); this.onStatus('Live program'); });
    on(Type.STARTED, (e) => this.#onAdStarted(e.getAd()));
    for (const [type, quartile] of Object.entries(QUARTILES)) {
      on(Type[type], (e) => this.telemetry.log('quartile', { ...this.#fields(e.getAd()), quartile }));
    }
    const request = new api.LiveStreamRequest();
    request.assetKey = this.source.assetKey;
    this.manager.requestStream(request);
  }

  #play(url) {
    if (this.stopped) return;
    this.hls = new window.Hls();
    // Google marks its ads with timed ID3 metadata. The SDK needs every tag.
    this.hls.on(window.Hls.Events.FRAG_PARSING_METADATA, (_, data) => {
      for (const sample of data.samples) this.manager.processMetadata('ID3', sample.data, sample.pts);
    });
    this.hls.loadSource(url);
    this.hls.attachMedia(this.video);
    this.onStatus('Live program');
    this.video.play().catch(() => this.onStatus('Press play to continue'));
  }

  #fields(ad) {
    return {
      ad_format: 'video', break_type: 'midroll', request_id: `${this.sid}-${this.breakNumber}`,
      ad_id: ad.getAdId(), ad_position: ad.getAdPodInfo().getAdPosition(), ad_duration_s: ad.getDuration(),
    };
  }

  #onAdStarted(ad) {
    const fields = this.#fields(ad);
    if (!this.requested) {
      this.requested = true;
      // Google does not report how many slots it tried to fill, only what it inserted.
      const total = ad.getAdPodInfo().getTotalAds();
      this.telemetry.log('ad_request', { ad_format: 'video', break_type: 'midroll', request_id: fields.request_id, slots_requested: total });
      this.telemetry.log('ad_response', { ad_format: 'video', break_type: 'midroll', request_id: fields.request_id, ads_returned: total, timed_out: false });
    }
    this.onStatus(`Live ad ${fields.ad_position} of ${ad.getAdPodInfo().getTotalAds()}`);
    this.telemetry.log('impression', fields);
  }

  resize() {}

  togglePause() {
    if (this.video.paused) this.video.play(); else this.video.pause();
  }

  stop() {
    this.stopped = true;
    this.hls?.destroy();
    this.manager?.reset();
    this.adLayer.classList.remove('active');
  }
}
