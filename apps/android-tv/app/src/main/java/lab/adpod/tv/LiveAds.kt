package lab.adpod.tv

data class LiveAd(val id: String, val position: Int, val startMs: Long, val durationMs: Long, val buyer: String, val source: String, val cpm: Double)

data class LiveBreak(val id: Long, val startMs: Long, val durationMs: Long, val slots: Int, val latencyMs: Int, val ads: List<LiveAd>)

sealed interface LiveEvent {
    val adBreak: LiveBreak

    data class BreakStarted(override val adBreak: LiveBreak) : LiveEvent
    data class Impression(override val adBreak: LiveBreak, val ad: LiveAd) : LiveEvent
    data class Quartile(override val adBreak: LiveBreak, val ad: LiveAd, val name: String) : LiveEvent
}

/** Finds server-inserted ads by comparing the time on screen with the break list. */
class LiveAdTracker {
    private val seen = mutableSetOf<String>()

    fun update(nowMs: Long, breaks: List<LiveBreak>): List<LiveEvent> = buildList {
        for (b in breaks) {
            if (nowMs !in b.startMs until b.startMs + b.durationMs) continue
            if (seen.add("${b.id}")) add(LiveEvent.BreakStarted(b))
            for (ad in b.ads) {
                if (nowMs !in ad.startMs until ad.startMs + ad.durationMs) continue
                val key = "${b.id}/${ad.position}"
                if (seen.add(key)) add(LiveEvent.Impression(b, ad))
                val progress = (nowMs - ad.startMs).toDouble() / ad.durationMs
                for ((mark, name) in QUARTILES) {
                    if (progress >= mark && seen.add("$key/$name")) add(LiveEvent.Quartile(b, ad, name))
                }
            }
        }
    }

    private companion object {
        val QUARTILES = listOf(0.25 to "first", 0.5 to "midpoint", 0.75 to "third", 0.98 to "complete")
    }
}
