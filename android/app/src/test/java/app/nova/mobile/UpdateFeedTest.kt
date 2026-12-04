package app.nova.mobile

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URI

class UpdateFeedTest {
    private val digest = "d".repeat(64)

    @Test fun highestPublishedAndroidVersionWinsRegardlessOfListOrder() {
        val releases = JSONArray().put(release("v0.9.9", "0.9.9", 99))
            .put(release("android-v0.1.7", "0.1.7", 8))
            .put(release("android-v0.1.9", "0.1.9", 10).put("prerelease", true))
            .put(release("android-v0.1.8", "0.1.8", 9))
            .put(release("android-v0.1.10", "0.1.10", 11).put("draft", true))
        val result = UpdateFeed.newest(releases.toString(), 7)
        assertEquals(9L, result?.code)
        assertEquals("0.1.8", result?.version)
        assertEquals(digest, result?.digest)
        assertNull(UpdateFeed.newest(releases.toString(), 9))
    }

    @Test fun missingDigestAndForeignAssetUrlsAreRejected() {
        val missing = release("android-v0.1.7", "0.1.7", 8)
        missing.getJSONArray("assets").getJSONObject(0).remove("digest")
        val foreign = release("android-v0.1.8", "0.1.8", 9)
        foreign.getJSONArray("assets").getJSONObject(0).put("browser_download_url", "https://example.test/update.apk")
        val tooLarge = release("android-v0.1.9", "0.1.9", 10)
        tooLarge.getJSONArray("assets").getJSONObject(0).put("size", UpdateFeed.maxApkBytes + 1)
        assertNull(UpdateFeed.newest(JSONArray().put(missing).put(foreign).put(tooLarge).toString(), 7))
    }

    @Test fun onlyGithubReleaseDownloadOriginsAreAccepted() {
        assertTrue(UpdateFeed.allowsAssetUrl(URI("https://release-assets.githubusercontent.com/asset")))
        assertTrue(UpdateFeed.allowsAssetUrl(URI("https://github.com/DeLorean-bot/NOVA/releases/download/android-v0.1.8/NOVA-Android-0.1.8-9.apk")))
        assertFalse(UpdateFeed.allowsAssetUrl(URI("https://github.com/other/NOVA/releases/download/update.apk")))
        assertFalse(UpdateFeed.allowsAssetUrl(URI("https://release-assets.githubusercontent.com.example.test/asset")))
        assertFalse(UpdateFeed.allowsAssetUrl(URI("http://release-assets.githubusercontent.com/asset")))
        assertFalse(UpdateFeed.allowsAssetUrl(URI("https://name@release-assets.githubusercontent.com/asset")))
    }

    private fun release(tag: String, version: String, code: Int): JSONObject {
        val name = "NOVA-Android-$version-$code.apk"
        val asset = JSONObject().put("name", name).put("size", 1000000).put("state", "uploaded")
            .put("digest", "sha256:$digest")
            .put("browser_download_url", "https://github.com/DeLorean-bot/NOVA/releases/download/$tag/$name")
        return JSONObject().put("tag_name", tag).put("assets", JSONArray().put(asset))
    }
}
