import { followWrappers, parseVast, parseVmap } from '/lib/vast/index.js';
import { getProfile } from '/lib/decision/profiles.js';
import { labTag } from './sources.js';
import { BreakTracker } from './trackers.js';

/** Used when the schedule itself never arrived: those breaks are lost slots too. */
const LAB_SCHEDULE = [['preroll', 0], ['midroll', 20], ['midroll', 40]];
const breakTypeAt = (offsetS) => (offsetS === 0 ? 'preroll' : offsetS < 0 || offsetS === 'end' ? 'postroll' : 'midroll');

/** Video on demand with client-side ads, played by the Google IMA SDK. */
export class VodSession {
  constructor({ video, adLayer, telemetry, source, profileId, fault, sid, onStatus }) {
    Object.assign(this, { video, adLayer, telemetry, source, sid, onStatus, fault });
    this.profile = getProfile(profileId);
    this.aborter = new AbortController();
    this.logged = new Set();
    this.contentEnded = false;
  }

  async start() {
    const { ima } = window.google;
    const { signal } = this.aborter;
    // Must run inside the click that started playback, or autoplay rules block ads.
    this.container = new ima.AdDisplayContainer(this.adLayer, this.video);
    this.container.initialize();
    this.video.src = '/media/mp4/content.mp4';
    this.video.load();

    this.loader = new ima.AdsLoader(this.container);
    this.loader.addEventListener(ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED, (e) => this.#onManager(e));
    this.loader.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, (e) => this.#fail(e.getError()));
    this.video.addEventListener('timeupdate', () => this.#onTime(), { signal });
    this.video.addEventListener('ended', () => { this.contentEnded = true; this.loader.contentComplete(); }, { signal });

    const request = new ima.AdsRequest();
    request.linearAdSlotWidth = this.video.clientWidth;
    request.linearAdSlotHeight = this.video.clientHeight;
    request.vastLoadTimeout = this.profile.clientTimeoutMs;
    this.requestedAt = performance.now();
    if (this.source.lab) {
      const xml = await this.#fetchLabAds();
      if (signal.aborted) return;
      if (xml === null) {
        this.#playContent();
        return;
      }
      request.adsResponse = xml;
    } else {
      request.adTagUrl = this.source.tag;
    }
    this.loader.requestAds(request);
  }

  /** Fetch the ad response ourselves to time it exactly and apply our own deadline. */
  async #fetchLabAds() {
    const output = this.fault ? 'vast' : this.source.lab;
    const deadline = AbortSignal.timeout(this.profile.clientTimeoutMs);
    let xml = null;
    let timedOut = false;
    try {
      const response = await fetch(labTag({ output, profile: this.profile.id, sid: this.sid, fault: this.fault }), { signal: AbortSignal.any([deadline, this.aborter.signal]) });
      if (response.ok) xml = await response.text();
    } catch {
      timedOut = deadline.aborted;
    }
    if (this.aborter.signal.aborted) return null;
    const answer = { latencyMs: Math.round(performance.now() - this.requestedAt), timedOut };
    this.tracker = new BreakTracker(this.#readBreaks(output, xml).map((b) => ({ ...b, ...answer })));
    this.#onTime(0);
    if (timedOut) this.#logError(301, 'preroll', 0);
    return output === 'vast' && xml ? this.#unwrap(xml) : xml;
  }

  async #unwrap(xml) {
    const { signal } = this.aborter;
    try {
      return await followWrappers(xml, {
        maxWrappers: this.profile.maxWrappers,
        timeoutMs: this.profile.clientTimeoutMs,
        fetchText: async (url, deadline) => (await fetch(url, { signal: AbortSignal.any([deadline, signal]) })).text(),
      });
    } catch (error) {
      if (error.code < 300) return xml; // Not a wrapper problem: let IMA judge the document.
      if (!signal.aborted) this.#logError(error.code, 'preroll', 0);
      return null;
    }
  }

  #readBreaks(output, xml) {
    const slotsFor = (offsetS) => this.profile.pods[breakTypeAt(offsetS)].slots;
    const lost = (output === 'vmap' ? LAB_SCHEDULE : LAB_SCHEDULE.slice(0, 1)).map(([, offsetS]) => ({ offsetS, slots: slotsFor(offsetS), adCount: 0 }));
    if (xml === null) return lost;
    try {
      if (output === 'vmap') return parseVmap(xml);
      const { ads } = parseVast(xml);
      return [{ offsetS: 0, slots: slotsFor(0), adCount: ads.filter((a) => a.sequence !== null).length || Math.min(1, ads.length) }];
    } catch {
      return lost; // IMA gets the same document and reports the VAST error code.
    }
  }

  #onTime(timeS = this.video.currentTime) {
    if (!this.inAd) this.#reachBreaks(timeS);
  }

  #reachBreaks(timeS) {
    for (const b of this.tracker?.reach(timeS) ?? []) {
      this.#logBreak({ offsetS: b.offsetS, slots: b.slots, ads: b.adCount, latencyMs: b.latencyMs, timedOut: b.timedOut });
    }
  }

  #logBreak({ offsetS, slots, ads, latencyMs, timedOut = false }) {
    const base = this.#breakFields(breakTypeAt(offsetS), offsetS);
    if (this.logged.has(base.request_id)) return;
    this.logged.add(base.request_id);
    this.telemetry.log('ad_request', { ...base, slots_requested: slots });
    this.telemetry.log('ad_response', { ...base, ads_returned: ads, latency_ms: latencyMs, timed_out: timedOut });
  }

  #breakFields(breakType, offsetS) {
    return { ad_format: 'video', break_type: breakType, request_id: `${this.sid}-${offsetS}` };
  }

  #onManager(event) {
    const { ima } = window.google;
    this.responseMs = Math.round(performance.now() - this.requestedAt);
    const settings = new ima.AdsRenderingSettings();
    settings.loadVideoTimeout = 2 * this.profile.clientTimeoutMs;
    settings.restoreCustomPlaybackStateOnAdBreakComplete = true;
    this.manager = event.getAdsManager(this.video, settings);

    const on = (type, handler) => this.manager.addEventListener(type, handler);
    const { Type } = ima.AdEvent;
    on(ima.AdErrorEvent.Type.AD_ERROR, (e) => this.#fail(e.getError()));
    on(Type.CONTENT_PAUSE_REQUESTED, () => { this.inAd = true; this.video.pause(); this.adLayer.classList.add('active'); });
    on(Type.CONTENT_RESUME_REQUESTED, () => { this.inAd = false; this.#playContent(); });
    // LOG carries errors that did not stop the pod, such as one broken ad of three.
    on(Type.LOG, (e) => {
      const error = e.getAdData()?.adError;
      if (error) this.#logError(error.getVastErrorCode(), ...this.#where(e.getAd()));
    });
    on(Type.IMPRESSION, (e) => this.#onImpression(e.getAd()));
    for (const [type, quartile] of [[Type.FIRST_QUARTILE, 'first'], [Type.MIDPOINT, 'midpoint'], [Type.THIRD_QUARTILE, 'third'], [Type.COMPLETE, 'complete']]) {
      on(type, (e) => this.telemetry.log('quartile', { ...this.#adFields(e.getAd()), quartile }));
    }
    on(Type.SKIPPED, (e) => this.telemetry.log('ad_skip', this.#adFields(e.getAd())));

    try {
      this.manager.init(this.video.clientWidth, this.video.clientHeight, ima.ViewMode.NORMAL);
      this.manager.start();
      if (this.source.lab !== 'vast' && this.manager.getCuePoints()[0] !== 0) this.#playContent();
    } catch (error) {
      this.#fail(error);
    }
  }

  #where(ad) {
    const offset = ad?.getAdPodInfo()?.getTimeOffset() ?? (this.video.currentTime || 0);
    return [breakTypeAt(offset), offset];
  }

  #adFields(ad) {
    const pod = ad.getAdPodInfo();
    let lab = {};
    try {
      lab = JSON.parse(ad.getTraffickingParametersString() || '{}');
    } catch { /* Tags from other servers put their own text here. */ }
    return {
      ...this.#breakFields(...this.#where(ad)),
      ad_id: ad.getAdId(), ad_position: pod.getAdPosition(), ad_duration_s: ad.getDuration(),
      ...(this.source.lab && lab.buyer ? { buyer: lab.buyer, demand_source: lab.source, revenue_usd: lab.cpm / 1000 } : {}),
    };
  }

  #onImpression(ad) {
    if (this.source.lab) {
      // IMA can start a break before the next timeupdate. Log the request first, so
      // a viewer who leaves during the ad still counts as having asked for it.
      this.#reachBreaks(ad.getAdPodInfo().getTimeOffset());
    } else {
      // Other servers do not say how many slots they tried to fill, only what came back.
      const total = ad.getAdPodInfo().getTotalAds();
      this.#logBreak({ offsetS: ad.getAdPodInfo().getTimeOffset(), slots: total, ads: total, latencyMs: this.responseMs });
    }
    this.onStatus(`Ad ${ad.getAdPodInfo().getAdPosition()} of ${ad.getAdPodInfo().getTotalAds()}: ${ad.getTitle()}`);
    this.telemetry.log('impression', this.#adFields(ad));
  }

  #logError(code, breakType, offsetS) {
    this.telemetry.log('ad_error', { ...this.#breakFields(breakType, offsetS), vast_error_code: code > 0 ? code : 900 });
  }

  #fail(error) {
    const code = error.getVastErrorCode?.() ?? 900;
    const [breakType, offset] = this.#where(null);
    if (!this.source.lab) this.#logBreak({ offsetS: offset, slots: 1, ads: 0, latencyMs: Math.round(performance.now() - this.requestedAt), timedOut: code === 301 });
    this.#logError(code, breakType, offset);
    this.manager?.destroy();
    this.inAd = false;
    this.#playContent();
  }

  #playContent() {
    this.adLayer.classList.remove('active');
    if (this.contentEnded || this.aborter.signal.aborted) return;
    this.onStatus('Program');
    this.video.play().catch(() => this.onStatus('Press play to continue'));
  }

  resize() {
    this.manager?.resize(this.video.clientWidth, this.video.clientHeight, window.google.ima.ViewMode.NORMAL);
  }

  togglePause() {
    if (this.inAd) {
      if (this.adPaused) this.manager.resume(); else this.manager.pause();
      this.adPaused = !this.adPaused;
    } else if (this.video.paused) this.video.play();
    else this.video.pause();
  }

  stop() {
    this.aborter.abort();
    this.manager?.destroy();
    this.loader?.destroy();
    this.container?.destroy();
    this.adLayer.classList.remove('active');
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
  }
}
