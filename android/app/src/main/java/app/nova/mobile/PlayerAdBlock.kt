package app.nova.mobile

import android.content.res.AssetManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.util.Locale

internal class PlayerAdBlock(rules: Sequence<String>) {
    private val hosts = hashSetOf("doubleclick.net", "googlesyndication.com", "googleadservices.com", "2mdn.net")
    private val thirdPartyHosts = hashSetOf<String>()
    private val exceptions = hashSetOf<String>()
    private val thirdPartyExceptions = hashSetOf<String>()

    init {
        for (line in rules) {
            val text = line.trim()
            if (!text.startsWith("||") && !text.startsWith("@@||")) continue
            val match = hostRule.matchEntire(text) ?: continue
            val (exception, host, thirdParty) = match.destructured
            val entries = if (exception.isEmpty()) {
                if (thirdParty.isEmpty()) hosts else thirdPartyHosts
            } else {
                if (thirdParty.isEmpty()) exceptions else thirdPartyExceptions
            }
            entries += host
        }
    }

    fun blocks(scheme: String?, host: String?, path: String?, thirdParty: Boolean): Boolean {
        if (scheme != "https" && scheme != "http") return false
        val domain = host?.lowercase(Locale.ROOT)?.trimEnd('.') ?: return false
        if (domain == "appassets.androidplatform.net" || matchesDomain(domain, exceptions) ||
            (thirdParty && matchesDomain(domain, thirdPartyExceptions))) return false
        if (matchesDomain(domain, hosts) || (thirdParty && matchesDomain(domain, thirdPartyHosts))) return true

        val endpoint = path.orEmpty().lowercase(Locale.ROOT)
        if (mediaExtensions.any(endpoint::endsWith)) return false
        return endpoint.endsWith("/vast") || endpoint.endsWith("/vast.xml") ||
            endpoint.endsWith("/vast.php") || "/vast/" in endpoint
    }

    fun blocks(request: WebResourceRequest): Boolean {
        if (request.isForMainFrame) return false
        val url = request.url
        val fetchSite = request.requestHeaders.entries.firstOrNull { it.key.equals("Sec-Fetch-Site", true) }?.value
        return blocks(url.scheme, url.host, url.path, fetchSite == "cross-site")
    }

    fun intercept(request: WebResourceRequest): WebResourceResponse? {
        if (!blocks(request)) return null
        return WebResourceResponse("text/plain", "UTF-8", 204, "No Content",
            mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(byteArrayOf()))
    }

    private fun matchesDomain(host: String, rules: Set<String>): Boolean {
        var domain = host
        while (true) {
            if (domain in rules) return true
            val separator = domain.indexOf('.')
            if (separator < 0) return false
            domain = domain.substring(separator + 1)
        }
    }

    companion object {
        // WebView does not expose a full ABP request context. Read exact domain
        // rules, with optional third-party context when Chromium supplies it.
        private val hostRule = Regex("""(@@)?\|\|([a-z0-9.-]+)\^(\${'$'}third-party)?""")
        private val mediaExtensions = listOf(".m3u8", ".mpd", ".mp4", ".m4s", ".ts", ".webm", ".aac", ".vtt", ".srt", ".m4a", ".m4v")

        fun bundled(assets: AssetManager): PlayerAdBlock = PlayerAdBlock(sequence {
            for (file in listOf("kadr.txt", "easylist.txt", "ruadlist.txt")) {
                assets.open(file).bufferedReader().useLines { yieldAll(it) }
            }
        })
    }
}
