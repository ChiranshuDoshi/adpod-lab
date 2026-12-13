package lab.adpod.tv

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import org.json.JSONObject

/** Mirrors the client-side part of packages/decision/src/profiles.js. */
enum class Profile(val id: String, val clientTimeoutMs: Int, val prerollSlots: Int, val midrollSlots: Int) {
    BASELINE("baseline", 1500, 2, 4),
    TUNED("tuned", 4000, 1, 3),
}

data class LiveSession(val manifestUrl: String, val adsUrl: String)

/** Blocking calls to the lab server. Never use them on the main thread. */
class LabApi(private val baseUrl: String) {
    fun vmap(profile: Profile, sessionId: String): String {
        val query = mapOf(
            "iu" to "/lab/ctv", "output" to "vmap", "profile" to profile.id, "sid" to sessionId,
            "platform" to "android_tv", "correlator" to System.currentTimeMillis().toString(),
        ).entries.joinToString("&") { (k, v) -> "$k=${URLEncoder.encode(v, "UTF-8")}" }
        return request("$baseUrl/gampad/ads?$query", timeoutMs = profile.clientTimeoutMs)
    }

    fun createLiveSession(profile: Profile): LiveSession {
        val json = JSONObject(request("$baseUrl/live/sessions?profile=${profile.id}", body = ""))
        return LiveSession(json.getString("manifestUrl"), json.getString("adsUrl"))
    }

    fun liveBreaks(adsUrl: String): List<LiveBreak> {
        val breaks = JSONObject(request(adsUrl)).getJSONArray("breaks")
        return List(breaks.length()) { i ->
            val b = breaks.getJSONObject(i)
            val ads = b.getJSONArray("ads")
            LiveBreak(
                b.getLong("breakId"), b.getLong("startMs"), b.getLong("durationS") * 1000, b.getInt("slots"), b.getInt("latencyMs"),
                List(ads.length()) { j ->
                    val ad = ads.getJSONObject(j)
                    LiveAd(
                        ad.getString("id"), ad.getInt("position"), ad.getLong("startMs"), ad.getLong("durationS") * 1000,
                        ad.getString("buyer"), ad.getString("source"), ad.getDouble("cpm"),
                    )
                },
            )
        }
    }

    fun postEvents(json: String) {
        request("$baseUrl/v1/events", body = json)
    }

    private fun request(url: String, body: String? = null, timeoutMs: Int = 5000): String {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            if (body != null) {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toByteArray()) }
            }
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode} from ${URL(url).path}")
            return connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }
}
