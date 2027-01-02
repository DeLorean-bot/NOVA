package app.nova.mobile

import android.net.Uri
import android.webkit.WebResourceResponse
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CompletableFuture

internal class CatalogGateway {
    private val api = "https://playcdnfb.top"
    private val source = "https://brogiro.top"
    private var restrictions: Set<Long>? = null
    private var checkedAt = 0L
    private var metadataEndpoint: Uri? = null
    private var metadataCheckedAt = 0L
    private var vibixOrigin: String? = null
    private var vibixCheckedAt = 0L

    fun route(uri: Uri): WebResourceResponse = try {
        when (uri.path) {
            "/mobile-api/catalog" -> {
                val type = uri.getQueryParameter("type")
                val page = uri.getQueryParameter("page")?.toIntOrNull()
                if (type !in listOf("films", "series") || page == null || page !in 1..34) response(400)
                else {
                    val restrictionsReady = CompletableFuture.supplyAsync { blacklist() }
                    val data = JSONObject(fetch("$api/api/popular?type=$type&page=$page")).getJSONObject("data")
                    val blocked = restrictionsReady.get()
                    val entries = data.getJSONArray("items")
                    val allowed = JSONArray()
                    for (i in 0 until entries.length()) {
                        entries.optJSONObject(i)?.takeIf { it.optLong("id") !in blocked }?.let(allowed::put)
                    }
                    val hasMore = page < 34 && entries.length() > 0 && page * 30 < data.optInt("total", 1000)
                    response(200, JSONObject().put("items", allowed).put("hasMore", hasMore).toString())
                }
            }
            "/mobile-api/players" -> {
                val id = uri.getQueryParameter("id")?.toLongOrNull() ?: 0
                if (id !in 1..999_999_999_999L || id in blacklist()) response(400)
                else {
                    val players = runCatching { JSONObject(fetch("$api/api/players?kinopoisk=$id")) }
                        .getOrNull()?.optJSONArray("data") ?: JSONArray()
                    response(200, JSONObject().put("data", players).toString())
                }
            }
            "/mobile-api/imdb-posters" -> {
                val query = uri.getQueryParameter("query").orEmpty()
                if (query.length !in 1..200 || query.first() !in "abcdefghijklmnopqrstuvwxyz0123456789" ||
                    query.any { it.isISOControl() || it == '/' || it == '\\' }) response(400)
                else response(200, fetch("https://v3.sg.media-imdb.com/suggestion/" + query.first() + "/" + Uri.encode(query) + ".json"))
            }
            "/mobile-api/metadata" -> metadata(uri)
            "/mobile-api/vibix" -> vibix(uri)
            "/mobile-api/catalog-restrictions" -> response(200, JSONObject().put("ids", JSONArray(blacklist().toList())).toString())
            "/mobile-api/plot" -> plot(uri)
            else -> response(404)
        }
    } catch (_: Exception) { response(502) }

    @Synchronized
    private fun vibixBase(): String? {
        val now = System.currentTimeMillis()
        if (now - vibixCheckedAt < 300_000) return vibixOrigin
        vibixCheckedAt = now
        vibixOrigin = runCatching {
            val config = JSONObject(fetch("https://delorean-bot.github.io/NOVA/vibix-catalog.json"))
            val url = Uri.parse(config.optString("origin"))
            if (url.scheme == "https" && !url.host.isNullOrBlank() && url.userInfo == null) {
                Uri.Builder().scheme("https").authority(url.authority).build().toString()
            } else null
        }.getOrNull()
        return vibixOrigin
    }

    private fun vibix(uri: Uri): WebResourceResponse {
        val base = vibixBase() ?: return response(404)
        val target = Uri.parse(base).buildUpon().path("/v1/vibix/catalog")
        for (name in listOf("type", "page", "name", "year", "minYear")) {
            uri.getQueryParameter(name)?.let { target.appendQueryParameter(name, it) }
        }
        val result = JSONObject(fetch(target.build().toString()))
        val items = result.getJSONArray("items")
        val blocked = blacklist()
        val allowed = JSONArray()
        for (i in 0 until items.length()) {
            items.optJSONObject(i)?.takeIf { it.optLong("kp_id") !in blocked }?.let(allowed::put)
        }
        result.put("items", allowed)
        return response(200, result.toString())
    }

    private fun metadata(uri: Uri): WebResourceResponse {
        val name = uri.getQueryParameter("name")?.trim()
        val kp = uri.getQueryParameter("kp")
        val imdb = uri.getQueryParameter("imdb")
        val tmdb = uri.getQueryParameter("tmdb")
        val page = uri.getQueryParameter("page")?.toIntOrNull() ?: 1
        val parameter = when {
            kp != null && id.matches(kp) -> "kp" to kp
            imdb != null && imdbId.matches(imdb) -> "imdb" to imdb
            tmdb != null && id.matches(tmdb) -> "tmdb" to tmdb
            name != null && name.length in 2..250 && name.none(Char::isISOControl) -> "name" to name
            else -> return response(400)
        }
        if (page !in 1..1000) return response(400)
        val blocked = blacklist()
        if (parameter.first == "kp" && parameter.second.toLong() in blocked) {
            return response(200, """{"status":"error","error_info":"not movie"}""")
        }

        val url = metadataBase().buildUpon().appendQueryParameter(parameter.first, parameter.second)
        if (parameter.first == "name") {
            url.appendQueryParameter("list", "1").appendQueryParameter("page", page.toString())
        }
        val body = JSONObject(fetch(url.build().toString()))
        if (body.optString("status") != "success") {
            if (body.optString("error_info") in setOf("not movie", "not movies")) {
                return response(200, """{"status":"error","error_info":"not movies"}""")
            }
            return response(502)
        }
        val entries = when (val data = body.opt("data")) {
            is JSONObject -> JSONArray().put(data)
            is JSONArray -> data
            else -> return response(502)
        }
        val allowed = JSONArray()
        for (i in 0 until entries.length()) {
            val item = entries.optJSONObject(i) ?: continue
            val movieId = item.optLong("id_kp").takeIf { it > 0 } ?: item.optLong("alternative_id_kp")
            if (movieId <= 0 || movieId in blocked) continue
            val film = JSONObject()
            for (field in metadataFields) if (item.has(field)) film.put(field, item.get(field))
            allowed.put(film)
        }
        return response(200, JSONObject().put("status", "success").put("data", allowed)
            .put("next_page", body.optInt("next_page")).toString())
    }

    @Synchronized
    private fun metadataBase(): Uri {
        val now = android.os.SystemClock.elapsedRealtime()
        if (now - metadataCheckedAt < 3600_000) metadataEndpoint?.let { return it }
        val (host, token) = metadataPattern.find(fetch("$source/titlename.js"))?.destructured
            ?: error("Metadata endpoint unavailable")
        return Uri.Builder().scheme("https").authority(host).path("/")
            .appendQueryParameter("token", token).build().also {
                metadataEndpoint = it
                metadataCheckedAt = now
            }
    }

    private fun plot(uri: Uri): WebResourceResponse {
        val text = uri.getQueryParameter("text")
        val ids = uri.getQueryParameter("ids")
        val language = uri.getQueryParameter("language")
        val url = Uri.Builder().scheme("https").path("/w/api.php")
            .appendQueryParameter("format", "json").appendQueryParameter("formatversion", "2")
        when {
            text != null && text.length in 2..550 && text.none(Char::isISOControl) && language in setOf("ru", "en") -> {
                url.authority("$language.wikipedia.org")
                mapOf("action" to "query", "generator" to "search", "gsrsearch" to text,
                    "gsrwhat" to "text", "gsrinfo" to "suggestion", "gsrlimit" to "12", "gsrnamespace" to "0", "prop" to "pageprops",
                    "ppprop" to "wikibase_item|disambiguation").forEach(url::appendQueryParameter)
            }
            ids != null && entityIds.matches(ids) -> {
                url.authority("www.wikidata.org")
                mapOf("action" to "wbgetentities", "ids" to ids, "props" to "claims|labels",
                    "languages" to "ru|en").forEach(url::appendQueryParameter)
            }
            else -> return response(400)
        }
        return response(200, fetch(url.build().toString()))
    }

    @Synchronized
    private fun blacklist(): Set<Long> {
        val now = android.os.SystemClock.elapsedRealtime()
        if (now - checkedAt < 3600_000) restrictions?.let { return it }
        val text = fetch("$source/blacklist.js")
        val list = Regex("BLACKLIST_IDS\\s*=\\s*\\[([\\d,\\s]*)\\]").find(text)
            ?: error("Catalog restrictions unavailable")
        return list.groupValues[1].split(',').mapNotNull { it.trim().toLongOrNull() }.toSet().also {
            restrictions = it
            checkedAt = now
        }
    }

    private fun fetch(address: String): String {
        val connection = URL(address).openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 8000
            connection.readTimeout = 8000
            connection.setRequestProperty("Accept", "application/json, text/javascript")
            connection.setRequestProperty("User-Agent", "NOVA Android (https://github.com/DeLorean-bot/NOVA)")
            if (connection.responseCode != 200) error("Catalog request failed")
            return connection.inputStream.use { input ->
                val bytes = java.io.ByteArrayOutputStream()
                val chunk = ByteArray(8192)
                while (true) {
                    val count = input.read(chunk)
                    if (count < 0) break
                    if (bytes.size() + count > 4_000_000) error("Catalog response is too large")
                    bytes.write(chunk, 0, count)
                }
                bytes.toString("UTF-8")
            }
        } finally { connection.disconnect() }
    }

    private companion object {
        val id = Regex("[1-9]\\d{0,11}")
        val imdbId = Regex("tt\\d{7,10}")
        val entityIds = Regex("""Q\d{1,12}(?:\|Q\d{1,12}){0,47}""")
        val metadataPattern = Regex("""https://(api\.(?:apbugall\.org|alloha\.tv))/\?token=([a-zA-Z0-9_-]{16,128})&kp=""")
        val metadataFields = setOf("id_kp", "alternative_id_kp", "category_id", "category", "name", "original_name",
            "year", "poster", "genre", "description", "seasons_count", "id_imdb", "id_tmdb", "rating_kp",
            "rating_imdb", "age_restrictions", "content_warnings", "premiere", "directors", "actors", "country",
            "time", "iframe_trailer")
    }
}
