package app.nova.mobile

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlayerAdBlockTest {
    private val block = PlayerAdBlock(sequenceOf(
        "||ads.example.test^",
        "@@||media.ads.example.test^",
        "||banner.example.test^\$third-party",
        "@@||safe.banner.example.test^\$third-party",
        "||video.example.test^\$domain=other.example.test"
    ))

    @Test fun domainRulesAreBoundedAndExceptionsTakePrecedence() {
        assertTrue(block.blocks("https", "srv.ADS.example.test.", "/feed.js", false))
        assertFalse(block.blocks("https", "notads.example.test", "/feed.js", false))
        assertFalse(block.blocks("https", "ads.example.test.cdn.test", "/feed.js", false))
        assertFalse(block.blocks("https", "a.media.ads.example.test", "/stream.mpd", true))
        assertFalse(block.blocks("https", "video.example.test", "/stream.mpd", true))
    }

    @Test fun thirdPartyRulesRequireCrossSiteContext() {
        assertTrue(block.blocks("https", "banner.example.test", "/feed.js", true))
        assertFalse(block.blocks("https", "banner.example.test", "/feed.js", false))
        assertFalse(block.blocks("https", "safe.banner.example.test", "/feed.js", true))
    }

    @Test fun standardVastRoutesAreBlockedAndOrdinaryMediaIsAllowed() {
        assertTrue(block.blocks("https", "player.example.test", "/api/vast", false))
        assertTrue(block.blocks("https", "player.example.test", "/api/vast/pod/12", false))
        assertTrue(block.blocks("https", "player.example.test", "/api/VAST.XML", false))
        assertFalse(block.blocks("https", "player.example.test", "/catalog/vast/video.m3u8", false))
        assertFalse(block.blocks("https", "player.example.test", "/catalog/vast/captions.vtt", false))
        assertFalse(block.blocks("https", "player.example.test", "/movies/vaster", false))
        assertFalse(block.blocks("https", "appassets.androidplatform.net", "/mobile-api/vast", false))
        assertFalse(block.blocks("blob", "player.example.test", "/api/vast", false))
    }
}
