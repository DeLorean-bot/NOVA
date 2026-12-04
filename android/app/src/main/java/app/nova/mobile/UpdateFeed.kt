package app.nova.mobile

import org.json.JSONArray
import java.net.URI

internal data class AndroidRelease(val version: String, val code: Long, val size: Long, val digest: String, val url: String)

internal object UpdateFeed {
    const val releases = "https://api.github.com/repos/DeLorean-bot/NOVA/releases?per_page=50"
    const val maxApkBytes = 120L * 1024 * 1024
    private const val downloads = "https://github.com/DeLorean-bot/NOVA/releases/download/"
    private val tagPattern = Regex("""android-v([0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6})""")
    private val digestPattern = Regex("""sha256:([a-fA-F0-9]{64})""")

    fun newest(json: String, installed: Long): AndroidRelease? {
        val list = JSONArray(json)
        var best: AndroidRelease? = null
        for (index in 0 until list.length()) {
            val release = list.optJSONObject(index) ?: continue
            if (release.optBoolean("draft") || release.optBoolean("prerelease")) continue
            val tag = release.optString("tag_name")
            val version = tagPattern.matchEntire(tag)?.groupValues?.get(1) ?: continue
            val namePattern = Regex("NOVA-Android-" + Regex.escape(version) + """-([1-9][0-9]{0,9})\.apk""")
            val assets = release.optJSONArray("assets") ?: continue
            for (assetIndex in 0 until assets.length()) {
                val asset = assets.optJSONObject(assetIndex) ?: continue
                val name = asset.optString("name")
                val code = namePattern.matchEntire(name)?.groupValues?.get(1)?.toLongOrNull() ?: continue
                if (code <= installed || code <= (best?.code ?: 0) || code > Int.MAX_VALUE.toLong()) continue
                val size = asset.optLong("size")
                if (size !in 1..maxApkBytes || asset.optString("state") != "uploaded") continue
                val digest = digestPattern.matchEntire(asset.optString("digest"))?.groupValues?.get(1) ?: continue
                val url = "$downloads$tag/$name"
                if (asset.optString("browser_download_url") != url) continue
                best = AndroidRelease(version, code, size, digest.lowercase(), url)
            }
        }
        return best
    }

    fun allowsAssetUrl(url: URI): Boolean = url.scheme == "https" && url.userInfo == null &&
        url.port in setOf(-1, 443) && when (url.host) {
            "github.com" -> url.path.startsWith("/DeLorean-bot/NOVA/releases/download/")
            "release-assets.githubusercontent.com", "objects.githubusercontent.com",
                "github-releases.githubusercontent.com" -> true
            else -> false
        }
}
