package app.nova.mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.os.Build
import android.os.SystemClock
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

internal data class UpdateStatus(val phase: String, val version: String? = null, val progress: Int? = null) {
    fun json() = JSONObject().put("phase", phase).put("version", version).put("progress", progress)
}

internal object AndroidUpdates {
    const val notificationId = 6205
    const val openAction = "app.nova.mobile.OPEN_UPDATES"
    private const val interval = 30L * 60 * 1000
    private const val channel = "nova-android-updates"
    private val worker = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean()
    private val listeners = CopyOnWriteArraySet<(UpdateStatus) -> Unit>()
    @Volatile private var status = UpdateStatus("idle")
    @Volatile private var lastChecked = -interval

    fun subscribe(listener: (UpdateStatus) -> Unit) { listeners.add(listener) }
    fun unsubscribe(listener: (UpdateStatus) -> Unit) { listeners.remove(listener) }
    fun current(context: Context) = if (status.phase == "idle") retained(context) ?: status else status

    fun schedule(context: Context) {
        val scheduler = context.getSystemService(JobScheduler::class.java)
        if (scheduler.getPendingJob(notificationId) != null) return
        scheduler.schedule(JobInfo.Builder(notificationId, ComponentName(context, NovaUpdateJob::class.java))
            .setPeriodic(interval).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setRequiresStorageNotLow(true).setPersisted(true).build())
    }

    fun check(context: Context, manual: Boolean = false, cancelled: () -> Boolean = { false },
              done: (Boolean) -> Unit = {}) {
        if ((!manual && SystemClock.elapsedRealtime() - lastChecked < interval) || !busy.compareAndSet(false, true)) {
            done(false)
            return
        }
        val app = context.applicationContext
        worker.execute {
            var retry = false
            try {
                if (current(app).phase != "ready") publish(UpdateStatus("checking"))
                refresh(app, manual, cancelled)
                lastChecked = SystemClock.elapsedRealtime()
            } catch (_: CancelledUpdate) {
                publish(retained(app) ?: UpdateStatus("idle"))
            } catch (_: Exception) {
                publish(retained(app) ?: UpdateStatus("error"))
                retry = true
            } finally {
                busy.set(false)
                done(retry)
            }
        }
    }

    private fun refresh(context: Context, manual: Boolean, cancelled: () -> Boolean) {
        val installed = installedCode(context)
        val cache = preferences(context)
        val queued = cache.getLong("readyCode", 0)
        val ready = readyFile(context, queued)
        if (queued in 1..installed) {
            cache.edit().remove("readyCode").remove("readyVersion").remove("readyDigest").apply()
            context.getSystemService(NotificationManager::class.java).cancel(notificationId)
        }
        ready.parentFile?.listFiles()?.forEach { file ->
            val code = file.name.removePrefix("update-").removeSuffix(".apk").toLongOrNull() ?: return@forEach
            if (code <= installed) file.delete()
        }
        val release = UpdateFeed.newest(fetchFeed(), installed)
        if (cancelled()) throw CancelledUpdate()
        if (queued > installed && ready.isFile && (release == null || queued >= release.code)) {
            publish(UpdateStatus("ready", cache.getString("readyVersion", null)))
            return
        }
        if (release == null) { publish(UpdateStatus("current")); return }
        if (cache.getString("incompatibleDigest", "") == release.digest) {
            publish(retained(context) ?: UpdateStatus("incompatible", release.version))
            return
        }
        if (!manual && context.getSystemService(ConnectivityManager::class.java).isActiveNetworkMetered) {
            publish(retained(context) ?: UpdateStatus("available", release.version))
            return
        }
        val temp = File(ready.parentFile, "download.apk")
        temp.parentFile?.mkdirs()
        try {
            download(release, temp, cancelled)
            if (!matchesApp(context, temp, release.code)) {
                cache.edit().putString("incompatibleDigest", release.digest).apply()
                publish(retained(context) ?: UpdateStatus("incompatible", release.version))
                return
            }
            if (cancelled()) throw CancelledUpdate()
            check(temp.renameTo(readyFile(context, release.code)))
            cache.edit().putLong("readyCode", release.code).putString("readyVersion", release.version)
                .putString("readyDigest", release.digest).apply()
            publish(UpdateStatus("ready", release.version))
            notify(context, release.version)
        } finally { temp.delete() }
    }

    private fun fetchFeed(): String {
        val connection = connect(URI(UpdateFeed.releases))
        try {
            connection.setRequestProperty("Accept", "application/vnd.github+json")
            if (connection.responseCode != 200) throw IOException("Release feed unavailable")
            return connection.inputStream.use { input ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    if (output.size() + count > 2 * 1024 * 1024) throw IOException("Release feed too large")
                    output.write(buffer, 0, count)
                }
                output.toString("UTF-8")
            }
        } finally { connection.disconnect() }
    }

    private fun download(release: AndroidRelease, file: File, cancelled: () -> Boolean) {
        var url = URI(release.url)
        repeat(5) {
            if (cancelled()) throw CancelledUpdate()
            if (!UpdateFeed.allowsAssetUrl(url)) throw IOException("Invalid download origin")
            val connection = connect(url)
            try {
                val code = connection.responseCode
                if (code in listOf(301, 302, 303, 307, 308)) {
                    val location = connection.getHeaderField("Location") ?: throw IOException("Invalid redirect")
                    url = url.resolve(location)
                    return@repeat
                }
                if (code != 200) throw IOException("APK unavailable")
                val announced = connection.getHeaderField("Content-Length")?.toLongOrNull()
                if (announced != null && announced != release.size) throw IOException("Wrong APK length")
                val hash = MessageDigest.getInstance("SHA-256")
                var written = 0L
                var reported = 0
                publish(UpdateStatus("downloading", release.version, 0))
                connection.inputStream.use { input ->
                    file.outputStream().use { output ->
                        val buffer = ByteArray(32 * 1024)
                        while (true) {
                            if (cancelled()) throw CancelledUpdate()
                            val count = input.read(buffer)
                            if (count < 0) break
                            written += count
                            if (written > release.size) throw IOException("APK too large")
                            output.write(buffer, 0, count)
                            hash.update(buffer, 0, count)
                            val percent = (100 * written / release.size).toInt()
                            if (percent >= reported + 5) { reported = percent; publish(UpdateStatus("downloading", release.version, percent)) }
                        }
                    }
                }
                if (written != release.size || hash.digest().hex() != release.digest) throw IOException("APK checksum mismatch")
                return
            } finally { connection.disconnect() }
        }
        throw IOException("Too many redirects")
    }

    private fun connect(url: URI) = (url.toURL().openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        connectTimeout = 10000
        readTimeout = 15000
        setRequestProperty("User-Agent", "NOVA Android")
        setRequestProperty("Accept-Encoding", "identity")
    }

    fun readyFile(context: Context, code: Long) = File(context.cacheDir, "nova-updates/update-$code.apk")
    private fun preferences(context: Context) = context.getSharedPreferences("nova.updates", Context.MODE_PRIVATE)
    private fun installedCode(context: Context) = versionCode(context.packageManager.getPackageInfo(context.packageName, 0))
    private fun retained(context: Context): UpdateStatus? {
        val cache = preferences(context)
        val version = cache.getString("readyVersion", null)
        val code = cache.getLong("readyCode", 0)
        return if (version != null && code > installedCode(context) && readyFile(context, code).isFile) {
            UpdateStatus("ready", version)
        } else null
    }

    fun verifyReady(context: Context, result: (Long?) -> Unit) {
        worker.execute {
            val cache = preferences(context)
            val code = cache.getLong("readyCode", 0)
            val digest = cache.getString("readyDigest", null)
            val file = readyFile(context, code)
            val valid = runCatching {
                if (digest == null || !file.isFile || code <= installedCode(context) || !matchesApp(context, file, code)) false
                else {
                    val hash = MessageDigest.getInstance("SHA-256")
                    file.inputStream().use { input ->
                        val buffer = ByteArray(32768)
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            hash.update(buffer, 0, count)
                        }
                    }
                    hash.digest().hex() == digest
                }
            }.getOrDefault(false)
            if (!valid) { file.delete(); publish(UpdateStatus("error")) }
            result(code.takeIf { valid })
        }
    }

    @Suppress("DEPRECATION")
    private fun matchesApp(context: Context, file: File, code: Long): Boolean {
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val manager = context.packageManager
        val archive = manager.getPackageArchiveInfo(file.absolutePath, flags) ?: return false
        val installed = manager.getPackageInfo(context.packageName, flags)
        if (archive.packageName != context.packageName || versionCode(archive) != code || code <= versionCode(installed)) return false
        fun signers(info: PackageInfo): Set<String> {
            val signatures = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
            return signatures?.map { MessageDigest.getInstance("SHA-256").digest(it.toByteArray()).hex() }?.toSet().orEmpty()
        }
        val expected = signers(installed)
        return expected.isNotEmpty() && signers(archive) == expected
    }

    @Suppress("DEPRECATION")
    private fun versionCode(info: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

    private fun publish(next: UpdateStatus) {
        status = next
        listeners.forEach { listener -> runCatching { listener(next) } }
    }

    private fun notify(context: Context, version: String) {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (!manager.areNotificationsEnabled()) return
        val name = context.getString(R.string.nova_update_channel)
        manager.createNotificationChannel(NotificationChannel(channel, name, NotificationManager.IMPORTANCE_DEFAULT))
        val intent = Intent(context, MainActivity::class.java).setAction(openAction)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val open = PendingIntent.getActivity(context, notificationId, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.nova_update_icon)
            .setContentTitle(context.getString(R.string.nova_update_ready, version))
            .setContentText(context.getString(R.string.nova_update_open))
            .setContentIntent(open).setAutoCancel(true).build()
        try { manager.notify(notificationId, notification) } catch (_: SecurityException) {}
    }

    private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
    private class CancelledUpdate : IOException()
}
