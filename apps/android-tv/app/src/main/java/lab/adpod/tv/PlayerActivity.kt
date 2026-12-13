package lab.adpod.tv

import android.app.Activity
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.KeyEvent
import android.widget.Toast
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.util.Util
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.ima.ImaAdsLoader
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.google.ads.interactivemedia.v3.api.Ad
import com.google.ads.interactivemedia.v3.api.AdErrorEvent
import com.google.ads.interactivemedia.v3.api.AdEvent
import java.io.IOException
import java.net.SocketTimeoutException
import java.util.UUID
import java.util.concurrent.Executors
import org.json.JSONException
import org.json.JSONObject
import org.xml.sax.SAXException

/** Plays one stream and reports the same events as the web player. */
@OptIn(UnstableApi::class)
class PlayerActivity : Activity() {
    private val api = LabApi(BuildConfig.LAB_URL)
    private val sessionId = UUID.randomUUID().toString()
    private val main = Handler(Looper.getMainLooper())
    private val background = Executors.newSingleThreadExecutor()

    private lateinit var profile: Profile
    private lateinit var stream: Stream
    private lateinit var telemetry: Telemetry
    private lateinit var playerView: PlayerView
    private var player: ExoPlayer? = null
    private var adsLoader: ImaAdsLoader? = null

    private var breaks: BreakTracker? = null
    private var responseMs: Int? = null
    private var timedOut = false
    private val externalBreaks = mutableSetOf<Long>()

    private val liveTracker = LiveAdTracker()
    private var liveBreaks: List<LiveBreak> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        stream = intent.stream()
        profile = intent.profile()
        telemetry = Telemetry(api, sessionId, profile, live = stream == Stream.LAB_LIVE)
        playerView = PlayerView(this).apply { keepScreenOn = true }
        setContentView(playerView)
        telemetry.log("stream_start")
        when (stream) {
            Stream.LAB_VMAP -> loadLabVmap()
            Stream.LAB_LIVE -> loadLabLive()
            Stream.GOOGLE_VMAP -> playVod(Uri.parse(GOOGLE_VMAP_TAG + System.currentTimeMillis()))
        }
    }

    /** Fetch the schedule here, to time it and to know how many slots each break asked for. */
    private fun loadLabVmap() = inBackground {
        val startedAt = System.currentTimeMillis()
        val xml = try {
            api.vmap(profile, sessionId)
        } catch (e: SocketTimeoutException) {
            timedOut = true
            null
        } catch (e: IOException) {
            Log.w(TAG, "no ad schedule: ${e.message}")
            null
        }
        responseMs = (System.currentTimeMillis() - startedAt).toInt()
        val schedule = try {
            xml?.let(::parseVmap)
        } catch (e: SAXException) {
            null // IMA gets the same document and reports the VAST error code.
        }
        onMain {
            // Without a schedule, the breaks the lab always has are lost slots.
            breaks = BreakTracker(schedule ?: LAB_OFFSETS_MS.map { AdBreak(it, if (it == 0L) profile.prerollSlots else profile.midrollSlots, 0) })
            if (timedOut) logError(301, 0)
            playVod(xml?.let { Util.getDataUriForString("text/xml", it) })
            tick()
        }
    }

    private fun playVod(adTag: Uri?) {
        val loader = ImaAdsLoader.Builder(this)
            .setVastLoadTimeoutMs(profile.clientTimeoutMs)
            .setMediaLoadTimeoutMs(2 * profile.clientTimeoutMs)
            .setAdEventListener(::onAdEvent)
            .setAdErrorListener(::onAdError)
            .build()
        val sources = DefaultMediaSourceFactory(this).setLocalAdInsertionComponents({ loader }, playerView)
        val exo = ExoPlayer.Builder(this).setMediaSourceFactory(sources).build()
        loader.setPlayer(exo)
        adsLoader = loader
        val item = MediaItem.Builder().setUri("${BuildConfig.LAB_URL}/media/mp4/content.mp4")
        if (adTag != null) item.setAdsConfiguration(MediaItem.AdsConfiguration.Builder(adTag).build())
        start(exo, item.build())
    }

    private fun loadLabLive() = inBackground {
        try {
            val session = api.createLiveSession(profile)
            onMain {
                start(ExoPlayer.Builder(this).build(), MediaItem.fromUri(session.manifestUrl))
                pollLiveBreaks(session.adsUrl)
                tick()
            }
        } catch (e: IOException) {
            onMain {
                Toast.makeText(this, R.string.load_failed, Toast.LENGTH_LONG).show()
                finish()
            }
        }
    }

    private fun start(exo: ExoPlayer, item: MediaItem) {
        player = exo
        playerView.player = exo
        exo.setMediaItem(item)
        exo.prepare()
        exo.playWhenReady = true
    }

    private fun pollLiveBreaks(adsUrl: String): Unit = inBackground {
        val latest = try {
            api.liveBreaks(adsUrl)
        } catch (e: IOException) {
            null // The next poll tries again.
        }
        onMain {
            if (latest != null) liveBreaks = latest
            main.postDelayed({ pollLiveBreaks(adsUrl) }, POLL_MS)
        }
    }

    private fun tick() {
        val exo = player ?: return
        if (stream == Stream.LAB_LIVE) {
            wallClockMs(exo)?.let { now -> liveTracker.update(now, liveBreaks).forEach(::logLive) }
        } else if (!exo.isPlayingAd) {
            reachBreaks(exo.currentPosition)
        }
        main.postDelayed(::tick, TICK_MS)
    }

    /** Program date time of the frame on screen. */
    private fun wallClockMs(exo: ExoPlayer): Long? {
        if (exo.currentTimeline.isEmpty) return null
        val start = exo.currentTimeline.getWindow(exo.currentMediaItemIndex, Timeline.Window()).windowStartTimeMs
        return if (start == androidx.media3.common.C.TIME_UNSET) null else start + exo.currentPosition
    }

    private fun reachBreaks(positionMs: Long) {
        breaks?.reach(positionMs)?.forEach { logBreak(it, responseMs, timedOut) }
    }

    private fun logBreak(b: AdBreak, latencyMs: Int?, late: Boolean) {
        val base = breakFields(b.type, b.offsetMs)
        telemetry.log("ad_request", base + ("slots_requested" to b.slots))
        telemetry.log("ad_response", base + mapOf("ads_returned" to b.adCount, "latency_ms" to latencyMs, "timed_out" to late))
    }

    private fun breakFields(type: String, key: Long): Map<String, Any?> =
        mapOf("ad_format" to "video", "break_type" to type, "request_id" to "$sessionId-$key")

    private fun onAdEvent(event: AdEvent) {
        when (event.type) {
            AdEvent.AdEventType.STARTED -> event.ad?.let(::onAdStarted)
            AdEvent.AdEventType.FIRST_QUARTILE -> logQuartile(event.ad, "first")
            AdEvent.AdEventType.MIDPOINT -> logQuartile(event.ad, "midpoint")
            AdEvent.AdEventType.THIRD_QUARTILE -> logQuartile(event.ad, "third")
            AdEvent.AdEventType.COMPLETED -> logQuartile(event.ad, "complete")
            AdEvent.AdEventType.SKIPPED -> event.ad?.let { telemetry.log("ad_skip", adFields(it)) }
            // LOG carries errors that did not stop the pod.
            AdEvent.AdEventType.LOG -> event.adData?.get("errorCode")?.toIntOrNull()?.let { logError(it, player?.currentPosition ?: 0) }
            else -> Unit
        }
    }

    private fun onAdStarted(ad: Ad) {
        val offsetMs = offsetMs(ad)
        if (stream == Stream.LAB_VMAP) {
            if (offsetMs >= 0) reachBreaks(offsetMs)
        } else if (externalBreaks.add(offsetMs)) {
            // Other ad servers report what they returned, not what they tried to fill.
            val total = ad.adPodInfo.totalAds
            val base = breakFields(typeOf(offsetMs), offsetMs)
            telemetry.log("ad_request", base + ("slots_requested" to total))
            telemetry.log("ad_response", base + mapOf("ads_returned" to total, "timed_out" to false))
        }
        telemetry.log("impression", adFields(ad))
    }

    private fun offsetMs(ad: Ad) = (ad.adPodInfo.timeOffset * 1000).toLong()
    private fun typeOf(offsetMs: Long) = if (offsetMs == 0L) "preroll" else if (offsetMs < 0) "postroll" else "midroll"

    private fun logQuartile(ad: Ad?, name: String) {
        if (ad != null) telemetry.log("quartile", adFields(ad) + ("quartile" to name))
    }

    private fun adFields(ad: Ad): Map<String, Any?> {
        val offsetMs = offsetMs(ad)
        val base = breakFields(typeOf(offsetMs), offsetMs) +
            mapOf("ad_id" to ad.adId, "ad_position" to ad.adPodInfo.adPosition, "ad_duration_s" to ad.duration)
        if (stream != Stream.LAB_VMAP) return base
        return try {
            val lab = JSONObject(ad.traffickingParameters)
            base + mapOf("buyer" to lab.getString("buyer"), "demand_source" to lab.getString("source"), "revenue_usd" to lab.getDouble("cpm") / 1000)
        } catch (e: JSONException) {
            base
        }
    }

    private fun onAdError(event: AdErrorEvent) {
        Log.w(TAG, "ad error: ${event.error.message}")
        logError(event.error.errorCodeNumber, player?.currentPosition ?: 0)
    }

    private fun logError(code: Int, offsetMs: Long) {
        telemetry.log("ad_error", breakFields(typeOf(offsetMs), offsetMs) + ("vast_error_code" to if (code in 100..901) code else 900))
    }

    private fun logLive(event: LiveEvent) {
        val b = event.adBreak
        val base = breakFields("midroll", b.id)
        fun detail(ad: LiveAd) = base + mapOf(
            "ad_id" to ad.id, "ad_position" to ad.position, "ad_duration_s" to ad.durationMs / 1000.0, "buyer" to ad.buyer, "demand_source" to ad.source,
        )
        when (event) {
            is LiveEvent.BreakStarted -> {
                telemetry.log("ad_request", base + ("slots_requested" to b.slots))
                telemetry.log("ad_response", base + mapOf("ads_returned" to b.ads.size, "latency_ms" to b.latencyMs, "timed_out" to false))
            }
            is LiveEvent.Impression -> telemetry.log("impression", detail(event.ad) + ("revenue_usd" to event.ad.cpm / 1000))
            is LiveEvent.Quartile -> telemetry.log("quartile", detail(event.ad) + ("quartile" to event.name))
        }
    }

    // PlayerView handles the D-pad once it is asked first.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean = playerView.dispatchKeyEvent(event) || super.dispatchKeyEvent(event)

    override fun onStart() {
        super.onStart()
        playerView.onResume()
    }

    override fun onStop() {
        super.onStop()
        playerView.onPause()
        player?.pause()
    }

    override fun onDestroy() {
        super.onDestroy()
        main.removeCallbacksAndMessages(null)
        background.shutdownNow()
        adsLoader?.setPlayer(null)
        player?.release()
        player = null
        adsLoader?.release()
        telemetry.close()
    }

    private fun inBackground(work: () -> Unit) {
        if (!background.isShutdown) background.execute(work)
    }

    private fun onMain(work: () -> Unit) {
        main.post { if (!isDestroyed) work() }
    }

    private companion object {
        const val TAG = "AdPodLab"
        const val TICK_MS = 250L
        const val POLL_MS = 5000L
        val LAB_OFFSETS_MS = listOf(0L, 20_000L, 40_000L)
        const val GOOGLE_VMAP_TAG = "https://pubads.g.doubleclick.net/gampad/ads?iu=/21775744923/external/vmap_ad_samples" +
            "&sz=640x480&cust_params=sample_ar%3Dpremidpostpod&ciu_szs=300x250&gdfp_req=1&ad_rule=1&output=vmap" +
            "&unviewed_position_start=1&env=vp&cmsid=496&vid=short_onecue&correlator="
    }
}
