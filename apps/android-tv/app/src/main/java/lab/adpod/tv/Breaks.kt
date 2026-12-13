package lab.adpod.tv

import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

/** One scheduled ad break. [slots] and [adCount] differ when the break is not full. */
data class AdBreak(val offsetMs: Long, val slots: Int, val adCount: Int) {
    val type: String get() = if (offsetMs == 0L) "preroll" else "midroll"
}

/** Reads the schedule from a lab VMAP. IMA plays it, this is only for measurement. */
fun parseVmap(xml: String): List<AdBreak> {
    val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
    val root = factory.newDocumentBuilder().parse(xml.byteInputStream()).documentElement
    return root.descendants("AdBreak").mapNotNull { node ->
        val offset = parseOffsetMs(node.getAttribute("timeOffset")) ?: return@mapNotNull null
        val ads = node.descendants("Ad")
        // In a pod, ads without a sequence number are spares, not filled slots.
        val filled = ads.count { it.hasAttribute("sequence") }.takeIf { it > 0 } ?: minOf(1, ads.size)
        val slots = node.descendants("Extension").firstOrNull { it.getAttribute("type") == "adpod-lab/slots" }
        AdBreak(offset, slots?.textContent?.trim()?.toIntOrNull() ?: maxOf(1, filled), filled)
    }
}

fun parseOffsetMs(value: String): Long? {
    if (value == "start") return 0
    val (h, m, s) = Regex("""(\d+):(\d{2}):(\d{2})(?:\.\d+)?""").matchEntire(value)?.destructured ?: return null
    return (h.toLong() * 3600 + m.toLong() * 60 + s.toLong()) * 1000
}

private fun Element.descendants(localName: String): List<Element> =
    getElementsByTagNameNS("*", localName).let { list -> List(list.length) { list.item(it) as Element } }

/** Counts a break when the playhead reaches it, so empty breaks are measured too. */
class BreakTracker(breaks: List<AdBreak>) {
    private val pending = ArrayDeque(breaks.sortedBy { it.offsetMs })

    fun reach(positionMs: Long): List<AdBreak> = buildList {
        while (pending.isNotEmpty() && pending.first().offsetMs <= positionMs) add(pending.removeFirst())
    }
}
