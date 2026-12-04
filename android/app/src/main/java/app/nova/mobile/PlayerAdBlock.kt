package app.nova.mobile

import android.net.Uri
import java.util.Locale

internal class PlayerAdBlock(rules: List<String>) {
    private val hosts = rules.mapNotNull { hostRule.matchEntire(it)?.groupValues?.get(1) }.toSet() +
        setOf("doubleclick.net", "googlesyndication.com", "googleadservices.com", "2mdn.net")

    // The local rules list uses literal VAST paths with the ABP XHR option.
    private val vastPaths = rules.mapNotNull { vastRule.matchEntire(it)?.groupValues?.get(1) }

    fun blocks(url: Uri): Boolean {
        if (url.scheme != "https" && url.scheme != "http") return false
        val host = url.host?.lowercase(Locale.ROOT)?.trimEnd('.') ?: return false
        if (hosts.any { host == it || host.endsWith(".$it") }) return true

        val path = url.encodedPath.orEmpty().lowercase(Locale.ROOT)
        if (videoExtensions.any(path::endsWith)) return false
        val endpoint = path + if (url.encodedQuery == null) "" else "?"
        return vastPaths.any(endpoint::contains)
    }

    private companion object {
        val hostRule = Regex("""\|\|([a-z0-9.-]+)\^""")
        val vastRule = Regex("""(/vast[./?a-z]+)[$]xmlhttprequest""")
        val videoExtensions = listOf(".m3u8", ".mpd", ".mp4", ".m4s", ".ts", ".webm", ".aac")
    }
}
