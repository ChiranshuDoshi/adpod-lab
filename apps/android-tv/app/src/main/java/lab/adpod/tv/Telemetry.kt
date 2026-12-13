package lab.adpod.tv

import android.util.Log
import java.io.IOException
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject

/**
 * Batches events for the lab collector. All network work runs on one background
 * thread. A lost event is acceptable, a stutter in playback is not.
 */
class Telemetry(private val api: LabApi, sessionId: String, profile: Profile, live: Boolean) {
    private val context = mapOf(
        "session_id" to sessionId, "profile" to profile.id, "platform" to "android_tv", "stream_type" to if (live) "live" else "vod",
    )
    private val worker = Executors.newSingleThreadScheduledExecutor()
    private val queue = mutableListOf<JSONObject>()

    init {
        worker.scheduleWithFixedDelay(::flush, 2, 2, TimeUnit.SECONDS)
    }

    fun log(name: String, fields: Map<String, Any?> = emptyMap()) {
        val event = JSONObject(context + fields.filterValues { it != null })
            .put("event_id", UUID.randomUUID().toString())
            .put("event_ts", Instant.now().toString())
            .put("event_name", name)
        synchronized(queue) { queue += event }
    }

    fun close() {
        worker.execute(::flush)
        worker.shutdown()
    }

    private fun flush() {
        val batch = synchronized(queue) { queue.toList().also { queue.clear() } }
        if (batch.isEmpty()) return
        try {
            api.postEvents(JSONArray(batch).toString())
        } catch (e: IOException) {
            Log.w("AdPodLab", "${batch.size} events lost: ${e.message}")
        }
    }
}
