package lab.adpod.tv

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BreaksTest {
    private fun adBreak(offset: String, slots: Int, ads: String) =
        """<vmap:AdBreak timeOffset="$offset"><vmap:AdSource><vmap:VASTAdData><VAST version="3.0">$ads</VAST></vmap:VASTAdData></vmap:AdSource>
        <vmap:Extensions><vmap:Extension type="adpod-lab/slots">$slots</vmap:Extension></vmap:Extensions></vmap:AdBreak>"""

    @Test
    fun readsSlotsAndFilledAds() {
        val xml = """<vmap:VMAP xmlns:vmap="http://www.iab.net/videosuite/vmap" version="1.0">
            ${adBreak("start", 1, "<Ad id=\"a\"/>")}
            ${adBreak("00:00:20", 3, "<Ad sequence=\"1\"/><Ad sequence=\"2\"/><Ad id=\"spare\"/>")}
            ${adBreak("00:01:00.500", 3, "")}</vmap:VMAP>"""
        assertEquals(listOf(AdBreak(0, 1, 1), AdBreak(20_000, 3, 2), AdBreak(60_000, 3, 0)), parseVmap(xml))
    }

    @Test
    fun unsupportedOffsetsAreRefused() {
        assertNull(parseOffsetMs("50%"))
        assertNull(parseOffsetMs("end"))
    }

    @Test
    fun eachBreakIsReachedOnce() {
        val tracker = BreakTracker(listOf(AdBreak(40_000, 1, 1), AdBreak(0, 1, 1), AdBreak(20_000, 1, 1)))
        assertEquals(listOf(0L), tracker.reach(0).map { it.offsetMs })
        assertEquals(listOf(20_000L, 40_000L), tracker.reach(45_000).map { it.offsetMs })
        assertEquals(emptyList<AdBreak>(), tracker.reach(50_000))
    }
}
