package lab.adpod.tv

import org.junit.Assert.assertEquals
import org.junit.Test

class LiveAdTrackerTest {
    private fun ad(position: Int, startMs: Long) = LiveAd("ad-$position", position, startMs, 15_000, "dsp", "programmatic", 10.0)
    private val adBreak = LiveBreak(1, 0, 30_000, 2, 300, listOf(ad(1, 0), ad(2, 15_000)))

    @Test
    fun aWatchedBreakGivesOneImpressionAndFourQuartilesPerAd() {
        val tracker = LiveAdTracker()
        val events = (-1000L until 40_000L step 250).flatMap { tracker.update(it, listOf(adBreak)) }
        assertEquals(1, events.count { it is LiveEvent.BreakStarted })
        assertEquals(2, events.count { it is LiveEvent.Impression })
        assertEquals(8, events.count { it is LiveEvent.Quartile })
    }

    @Test
    fun anEmptyBreakIsStillCounted() {
        val events = LiveAdTracker().update(5000, listOf(adBreak.copy(ads = emptyList())))
        assertEquals(1, events.size)
    }
}
