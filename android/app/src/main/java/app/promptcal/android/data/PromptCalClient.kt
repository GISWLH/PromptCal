package app.promptcal.android.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.URLEncoder
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

class ApiException(val statusCode: Int, message: String) : Exception(message)

object PinnedTls {
    private val CERT_RE = Regex(
        """-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----""",
    )

    fun parseCertificates(caPem: String): List<X509Certificate> {
        val matches = CERT_RE.findAll(caPem).map { it.value }.toList()
        require(matches.isNotEmpty()) { "CA PEM does not contain a valid CERTIFICATE block" }
        val cf = CertificateFactory.getInstance("X.509")
        return matches.map { pem ->
            cf.generateCertificate(ByteArrayInputStream(pem.toByteArray(Charsets.UTF_8))) as X509Certificate
        }
    }

    fun buildTrustManager(caPem: String): X509TrustManager {
        val certs = parseCertificates(caPem)
        val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
            load(null, null)
            certs.forEachIndexed { i, cert -> setCertificateEntry("ca_$i", cert) }
        }
        val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply {
            init(ks)
        }
        return tmf.trustManagers.filterIsInstance<X509TrustManager>().first()
    }

    fun buildOkHttp(caPem: String, readTimeoutSec: Long = 180): OkHttpClient {
        val b = OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(readTimeoutSec, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
        if (caPem.isNotBlank()) {
            val tm = buildTrustManager(caPem)
            val ssl = SSLContext.getInstance("TLS").apply { init(null, arrayOf(tm), null) }
            b.sslSocketFactory(ssl.socketFactory, tm)
        }
        return b.build()
    }
}

class PromptCalClient(initialConfig: ConnConfig) {
    private val jsonType = "application/json; charset=utf-8".toMediaType()
    @Volatile
    private var config: ConnConfig = initialConfig
    @Volatile
    private var http: OkHttpClient? = null

    fun updateConfig(newConfig: ConnConfig) {
        config = newConfig
        http = null
    }

    private fun client(): OkHttpClient {
        http?.let { return it }
        val built = PinnedTls.buildOkHttp(config.caPem)
        http = built
        return built
    }

    suspend fun requestRaw(method: String, path: String, body: JSONObject? = null): String = withContext(Dispatchers.IO) {
        val cfg = config
        if (!cfg.isConfigured) throw ApiException(0, "尚未配置服务器连接")
        val url = cfg.serverUrl.trimEnd('/') + path
        val reqBody = when (method) {
            "POST", "PUT", "PATCH" -> (body?.toString() ?: "{}").toRequestBody(jsonType)
            else -> null
        }
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${cfg.token}")
            .method(method, reqBody)
            .build()
        client().newCall(req).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val msg = try {
                    JSONObject(text).optString("error").takeIf { it.isNotBlank() } ?: "HTTP ${res.code}"
                } catch (_: Exception) {
                    "HTTP ${res.code}: ${text.take(160)}"
                }
                throw ApiException(res.code, msg)
            }
            text
        }
    }

    private suspend fun reqObj(method: String, path: String, body: JSONObject? = null): JSONObject {
        val raw = requestRaw(method, path, body)
        return if (raw.isBlank()) JSONObject() else JSONObject(raw)
    }

    private suspend fun reqArr(method: String, path: String): Pair<JSONArray, String> {
        val raw = requestRaw(method, path)
        return JSONArray(raw) to raw
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    suspend fun getVersion(poke: Boolean = false): VersionResponse =
        VersionResponse.fromJson(reqObj("GET", if (poke) "/api/version?poke=1" else "/api/version"))

    suspend fun getSettings(): Pair<SettingsInfo, String> {
        val raw = requestRaw("GET", "/api/settings")
        return SettingsInfo.fromJson(JSONObject(raw)) to raw
    }

    suspend fun updateTimezone(tz: String) {
        reqObj("PUT", "/api/settings", JSONObject().put("timezone", tz))
    }

    suspend fun getCalendars(): Pair<List<CalendarInfo>, String> {
        val (arr, raw) = reqArr("GET", "/api/calendars")
        return CalendarInfo.listFromJson(arr) to raw
    }

    suspend fun updateCalendarSync(id: String, syncEnabled: Boolean) {
        reqObj("PATCH", "/api/calendars/${enc(id)}", JSONObject().put("syncEnabled", syncEnabled))
    }

    suspend fun updateCalendarVisibility(id: String, visible: Boolean) {
        reqObj("PATCH", "/api/calendars/${enc(id)}", JSONObject().put("visible", visible))
    }

    suspend fun getEvents(fromIso: String, toIso: String): Pair<List<CalEvent>, String> {
        val (arr, raw) = reqArr("GET", "/api/events?from=${enc(fromIso)}&to=${enc(toIso)}")
        return CalEvent.listFromJson(arr) to raw
    }

    suspend fun createEvent(
        title: String,
        start: String,
        end: String?,
        allDay: Boolean,
        calendarId: String?,
        location: String,
        description: String,
        color: String? = null,
    ) {
        val body = JSONObject().apply {
            put("title", title)
            put("start", start)
            if (!end.isNullOrBlank()) put("end", end)
            put("allDay", allDay)
            if (!calendarId.isNullOrBlank()) put("calendarId", calendarId)
            put("location", location)
            put("description", description)
            if (!color.isNullOrBlank()) put("color", color)
        }
        requestRaw("POST", "/api/events", body)
    }

    suspend fun updateEvent(
        id: String,
        title: String,
        start: String,
        end: String?,
        allDay: Boolean,
        location: String,
        description: String,
        color: String? = null,
        clearColor: Boolean = false,
    ) {
        val body = JSONObject().apply {
            put("title", title)
            put("start", start)
            if (!end.isNullOrBlank()) put("end", end)
            put("allDay", allDay)
            put("location", location)
            put("description", description)
            if (clearColor) put("color", JSONObject.NULL) else if (!color.isNullOrBlank()) put("color", color)
        }
        reqObj("PATCH", "/api/events/${enc(id)}", body)
    }

    suspend fun deleteEvent(id: String) {
        reqObj("DELETE", "/api/events/${enc(id)}")
    }

    suspend fun getTodos(): Pair<List<TodoItem>, String> {
        val (arr, raw) = reqArr("GET", "/api/todos")
        return TodoItem.listFromJson(arr) to raw
    }

    suspend fun createTodo(title: String, due: String?, notes: String = "", priority: Int = 0): TodoItem {
        val body = JSONObject().apply {
            put("title", title)
            put("notes", notes)
            put("priority", priority)
            if (due != null) put("due", due) else put("due", JSONObject.NULL)
        }
        return TodoItem.fromJson(reqObj("POST", "/api/todos", body))
    }

    suspend fun updateTodo(
        id: String,
        title: String? = null,
        notes: String? = null,
        due: String? = null,
        clearDue: Boolean = false,
        done: Boolean? = null,
        priority: Int? = null,
    ): TodoItem {
        val body = JSONObject().apply {
            if (title != null) put("title", title)
            if (notes != null) put("notes", notes)
            if (clearDue) put("due", JSONObject.NULL) else if (due != null) put("due", due)
            if (done != null) put("done", done)
            if (priority != null) put("priority", priority)
        }
        return TodoItem.fromJson(reqObj("PATCH", "/api/todos/${enc(id)}", body))
    }

    suspend fun deleteTodo(id: String) {
        reqObj("DELETE", "/api/todos/${enc(id)}")
    }

    suspend fun getInbox(): Pair<List<InboxItem>, String> {
        val (arr, raw) = reqArr("GET", "/api/inbox")
        return InboxItem.listFromJson(arr) to raw
    }

    suspend fun createInbox(text: String, lang: String, images: List<String> = emptyList()): InboxItem {
        val body = JSONObject().put("text", text).put("lang", lang)
        if (images.isNotEmpty()) body.put("images", JSONArray(images))
        return InboxItem.fromJson(reqObj("POST", "/api/inbox", body))
    }

    suspend fun updateInbox(id: String, text: String? = null, done: Boolean? = null): InboxItem {
        val body = JSONObject().apply {
            if (text != null) put("text", text)
            if (done != null) put("done", done)
        }
        return InboxItem.fromJson(reqObj("PATCH", "/api/inbox/${enc(id)}", body))
    }

    suspend fun deleteInbox(id: String) {
        reqObj("DELETE", "/api/inbox/${enc(id)}")
    }

    suspend fun digestInbox(id: String, lang: String): InboxItem =
        InboxItem.fromJson(reqObj("POST", "/api/inbox/${enc(id)}/digest", JSONObject().put("lang", lang)))

    suspend fun promoteInbox(id: String, due: String? = null): TodoItem {
        val body = JSONObject().apply {
            if (due != null) put("due", due) else put("due", JSONObject.NULL)
        }
        return TodoItem.fromJson(reqObj("POST", "/api/inbox/${enc(id)}/promote", body))
    }

    suspend fun getSkills(): SkillsState = SkillsState.fromJson(reqObj("GET", "/api/skills"))

    suspend fun updateSkills(patch: JSONObject): SkillsState =
        SkillsState.fromJson(reqObj("PUT", "/api/skills", patch))

    suspend fun readSkillUrl(url: String): ReadPreview =
        ReadPreview.fromJson(reqObj("POST", "/api/skills/read", JSONObject().put("url", url)))

    suspend fun syncGoogle(): String? =
        reqObj("POST", "/api/sync").optNullableString("lastSync")

    suspend fun startAgentJob(messages: List<ChatMessage>, timezone: String): String {
        val arr = JSONArray()
        messages.takeLast(14).forEach { msg ->
            val obj = JSONObject().put("role", msg.role).put("content", msg.content)
            val imgs = if (msg.images.isNotEmpty()) msg.images else msg.thumbs
            if (msg.role == "user" && imgs.isNotEmpty()) obj.put("images", JSONArray(imgs))
            arr.put(obj)
        }
        val body = JSONObject().put("messages", arr).put("timezone", timezone)
        return reqObj("POST", "/api/agent/jobs", body).getString("id")
    }

    suspend fun pollAgentJob(jobId: String): AgentJobStatus =
        AgentJobStatus.fromJson(reqObj("GET", "/api/agent/jobs/${enc(jobId)}"))

    suspend fun reportClientLog(tag: String, message: String) {
        if (!config.isConfigured) return
        runCatching {
            val body = JSONObject()
                .put("tag", tag.take(64))
                .put("message", message.take(1500))
                .put("device", "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL} (SDK ${android.os.Build.VERSION.SDK_INT})")
                .put("appVersion", "${app.promptcal.android.BuildConfig.VERSION_NAME} (${app.promptcal.android.BuildConfig.VERSION_CODE})")
            reqObj("POST", "/api/client-log", body)
        }
    }

    suspend fun downloadAndroidApk(
        destFile: File,
        expectedSha256: String,
        onProgress: (Float) -> Unit,
    ): File = withContext(Dispatchers.IO) {
        val cfg = config
        if (!cfg.isConfigured) throw ApiException(0, "尚未配置服务器连接")
        val url = cfg.serverUrl.trimEnd('/') + "/api/android/apk"
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${cfg.token}")
            .get()
            .build()
        val tmp = File(destFile.parentFile, destFile.name + ".part")
        if (tmp.exists()) tmp.delete()
        client().newCall(req).execute().use { res ->
            if (!res.isSuccessful) {
                throw ApiException(res.code, "下载更新失败 (HTTP ${res.code})")
            }
            val body = res.body ?: throw ApiException(502, "服务器未返回 APK 内容")
            val total = body.contentLength()
            val digest = MessageDigest.getInstance("SHA-256")
            var readSoFar = 0L
            var lastReported = -1f
            FileOutputStream(tmp).use { fos ->
                body.byteStream().use { input ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        fos.write(buf, 0, n)
                        digest.update(buf, 0, n)
                        readSoFar += n
                        if (total > 0) {
                            val p = (readSoFar.toFloat() / total.toFloat()).coerceIn(0f, 1f)
                            if (p - lastReported >= 0.02f || p >= 1f) {
                                lastReported = p
                                onProgress(p)
                            }
                        }
                    }
                }
            }
            val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
            if (expectedSha256.isNotBlank() && actualSha != expectedSha256.lowercase()) {
                tmp.delete()
                throw ApiException(500, "APK 校验失败 (SHA-256 mismatch)")
            }
            if (destFile.exists()) destFile.delete()
            if (!tmp.renameTo(destFile)) {
                tmp.copyTo(destFile, overwrite = true)
                tmp.delete()
            }
            destFile
        }
    }
}
