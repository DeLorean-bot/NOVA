package app.nova.mobile

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.widget.FrameLayout
import android.widget.TextView
import kotlin.math.abs
import kotlin.math.roundToInt

internal class PlayerGestures(private val activity: Activity, private val root: FrameLayout) {
    private val audio = activity.getSystemService(AudioManager::class.java)
    private val density = root.resources.displayMetrics.density
    private val threshold = maxOf(14 * density, ViewConfiguration.get(activity).scaledTouchSlop.toFloat())
    private var startX = 0f
    private var startY = 0f
    private var initial = 0f
    private var volume = false
    private var candidate = false
    private var dragging = false
    private var originalBrightness: Float? = null
    private val badge = TextView(activity).apply {
        gravity = Gravity.CENTER
        setTextColor(Color.WHITE)
        textSize = 16f
        background = GradientDrawable().apply {
            setColor(0xB818191F.toInt())
            cornerRadius = 24 * density
        }
    }
    private val hide = Runnable { badge.animate().alpha(0f).setDuration(150).withEndAction { root.removeView(badge) }.start() }

    fun clear() {
        candidate = false
        dragging = false
        badge.removeCallbacks(hide)
        badge.animate().cancel()
        root.removeView(badge)
        originalBrightness?.let { setBrightness(it) }
        originalBrightness = null
    }

    private fun setBrightness(value: Float) {
        activity.window.attributes = activity.window.attributes.apply { screenBrightness = value }
    }

    fun handle(event: MotionEvent, cancelPlayer: () -> Unit): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            startX = event.x
            startY = event.y
            dragging = false
            volume = startX > root.width * .5f
            // Leave edge navigation, top menus, centre play button and timeline to the player.
            candidate = root.width > 0 && root.height > 0 &&
                startY in root.height * .24f..root.height * .72f &&
                abs(startX / root.width - .5f) in 0.22f..0.43f && (!volume || !audio.isVolumeFixed)
            return false
        }
        if (event.actionMasked == MotionEvent.ACTION_CANCEL || event.actionMasked == MotionEvent.ACTION_UP) {
            val handled = dragging
            candidate = false
            dragging = false
            return handled
        }
        if (event.pointerCount != 1) candidate = false
        if (!candidate || event.actionMasked != MotionEvent.ACTION_MOVE) return dragging
        val dy = startY - event.y
        if (!dragging) {
            val dx = abs(startX - event.x)
            if (dx >= threshold && dx * 1.5f >= abs(dy)) candidate = false
            if (!candidate || abs(dy) < threshold) return false
            initial = if (volume) audio.getStreamVolume(AudioManager.STREAM_MUSIC).toFloat() else {
                val current = activity.window.attributes.screenBrightness
                if (originalBrightness == null) originalBrightness = current
                if (current >= 0) current else Settings.System.getInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128) / 255f
            }
            dragging = true
            cancelPlayer()
        }
        val delta = dy / (root.height * .75f)
        if (volume) {
            val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val index = (initial + delta * max).roundToInt().coerceIn(0, max)
            try {
                if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) != index)
                    audio.setStreamVolume(AudioManager.STREAM_MUSIC, index, 0)
            } catch (_: SecurityException) { return true }
            badge.text = activity.getString(R.string.player_level, "♫", audio.getStreamVolume(AudioManager.STREAM_MUSIC) * 100 / max)
        } else {
            val value = (initial + delta).coerceIn(.03f, 1f)
            setBrightness(value)
            badge.text = activity.getString(R.string.player_level, "☀", (value * 100).roundToInt())
        }
        badge.removeCallbacks(hide)
        badge.animate().cancel()
        if (badge.parent == null) root.addView(badge, FrameLayout.LayoutParams((114 * density).toInt(), (46 * density).toInt(), Gravity.CENTER))
        badge.alpha = 1f
        badge.postDelayed(hide, 680)
        return true
    }
}
