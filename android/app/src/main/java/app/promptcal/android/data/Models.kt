package app.promptcal.android.data

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

data class ConnConfig(
    val serverUrl: String = "",
    val token: String = "",
    val caPem: String = "",
) {
    val isConfigured: Boolean get() = serverUrl.isNotBlank() && token.isNotBlank()

    companion object {
        fun fromBundleJson(raw: String): ConnConfig {
            val o = JSONObject(raw.trim())
            return ConnConfig(
                serverUrl = o.optString("serverUrl", "").trim().trimEnd('/'),
                token = o.optString("token", "").trim(),
                caPem = o.optString("caPem", "").trim(),
            )
        }
    }
}

data class GoogleSyncState(
    val connected: Boolean = false,
    val syncing: Boolean = false,
    val lastSync: String? = null,
    val lastError: String? = null,
) {
    companion object {
        fun fromJson(o: JSONObject?): GoogleSyncState {
            if (o == null) return GoogleSyncState()
            return GoogleSyncState(
                connected = o.optBoolean("connected", false),
                syncing = o.optBoolean("syncing", false),
                lastSync = o.optNullableString("lastSync"),
                lastError = o.optNullableString("lastError"),
            )
        }
    }
}

data class AndroidReleaseInfo(
    val versionCode: Int,
    val versionName: String,
    val size: Long = 0L,
    val sha256: String = "",
    val notes: String = "",
    val updatedAt: String = "",
) {
    companion object {
        fun fromJson(o: JSONObject?): AndroidReleaseInfo? {
            if (o == null) return null
            val code = o.optInt("versionCode", 0)
            val name = o.optString("versionName", "").trim()
            if (code <= 0 || name.isEmpty()) return null
            return AndroidReleaseInfo(
                versionCode = code,
                versionName = name,
                size = o.optLong("size", 0L),
                sha256 = o.optString("sha256", "").trim().lowercase(),
                notes = o.optString("notes", "").trim(),
                updatedAt = o.optString("updatedAt", "").trim(),
            )
        }
    }
}

data class VersionResponse(
    val version: Long,
    val google: GoogleSyncState,
    val android: AndroidReleaseInfo? = null,
) {
    companion object {
        fun fromJson(o: JSONObject) = VersionResponse(
            version = o.optLong("version", 0L),
            google = GoogleSyncState.fromJson(o.optJSONObject("google")),
            android = AndroidReleaseInfo.fromJson(o.optJSONObject("android")),
        )
    }
}

data class CalendarInfo(
    val id: String,
    val name: String,
    val color: String,
    val visible: Boolean,
    val isDefault: Boolean,
    val googleId: String?,
    val readonly: Boolean,
    val syncEnabled: Boolean,
) {
    companion object {
        fun fromJson(o: JSONObject) = CalendarInfo(
            id = o.getString("id"),
            name = o.optString("name", "Calendar"),
            color = o.optString("color", "#2b50ff"),
            visible = o.optBoolean("visible", true),
            isDefault = o.optBoolean("isDefault", false),
            googleId = o.optNullableString("googleId"),
            readonly = o.optBoolean("readonly", false),
            syncEnabled = o.optBoolean("syncEnabled", true),
        )

        fun listFromJson(arr: JSONArray): List<CalendarInfo> =
            (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

data class CalEvent(
    val id: String,
    val calendarId: String,
    val title: String,
    val description: String,
    val location: String,
    val start: String,
    val end: String,
    val allDay: Boolean,
    val color: String?,
    val recurrence: String?,
    val googleId: String?,
    val updatedAt: String,
) {
    companion object {
        fun fromJson(o: JSONObject) = CalEvent(
            id = o.getString("id"),
            calendarId = o.optString("calendarId", ""),
            title = o.optString("title", "(untitled)"),
            description = o.optString("description", ""),
            location = o.optString("location", ""),
            start = o.optString("start", ""),
            end = o.optString("end", ""),
            allDay = o.optBoolean("allDay", false),
            color = o.optNullableString("color"),
            recurrence = o.optNullableString("recurrence"),
            googleId = o.optNullableString("googleId"),
            updatedAt = o.optString("updatedAt", ""),
        )

        fun listFromJson(arr: JSONArray): List<CalEvent> =
            (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

data class TodoItem(
    val id: String,
    val title: String,
    val notes: String,
    val due: String?,
    val dueAllDay: Boolean,
    val done: Boolean,
    val priority: Int,
    val sort: Double,
    val googleId: String?,
    val completedAt: String?,
    val updatedAt: String,
) {
    companion object {
        fun fromJson(o: JSONObject) = TodoItem(
            id = o.getString("id"),
            title = o.optString("title", ""),
            notes = o.optString("notes", ""),
            due = o.optNullableString("due"),
            dueAllDay = o.optBoolean("dueAllDay", true),
            done = o.optBoolean("done", false),
            priority = o.optInt("priority", 0),
            sort = o.optDouble("sort", 0.0),
            googleId = o.optNullableString("googleId"),
            completedAt = o.optNullableString("completedAt"),
            updatedAt = o.optString("updatedAt", ""),
        )

        fun listFromJson(arr: JSONArray): List<TodoItem> =
            (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

data class InboxMeta(
    val digest: String? = null,
    val kind: String? = null,
    val url: String? = null,
    val skill: String? = null,
    val points: List<String> = emptyList(),
    val error: String? = null,
    val hint: String? = null,
    val at: String? = null,
) {
    companion object {
        fun fromJson(o: JSONObject?): InboxMeta? {
            if (o == null) return null
            val ptsArr = o.optJSONArray("points")
            val pts = if (ptsArr != null) (0 until ptsArr.length()).mapNotNull { ptsArr.optString(it).takeIf { s -> s.isNotBlank() } } else emptyList()
            return InboxMeta(
                digest = o.optNullableString("digest"),
                kind = o.optNullableString("kind"),
                url = o.optNullableString("url"),
                skill = o.optNullableString("skill"),
                points = pts,
                error = o.optNullableString("error"),
                hint = o.optNullableString("hint"),
                at = o.optNullableString("at"),
            )
        }
    }
}

data class InboxItem(
    val id: String,
    val text: String,
    val done: Boolean,
    val sort: Double,
    val createdAt: String,
    val updatedAt: String,
    val doneAt: String?,
    val meta: InboxMeta?,
) {
    companion object {
        fun fromJson(o: JSONObject) = InboxItem(
            id = o.getString("id"),
            text = o.optString("text", ""),
            done = o.optBoolean("done", false),
            sort = o.optDouble("sort", 0.0),
            createdAt = o.optString("createdAt", ""),
            updatedAt = o.optString("updatedAt", ""),
            doneAt = o.optNullableString("doneAt"),
            meta = InboxMeta.fromJson(o.optJSONObject("meta")),
        )

        fun listFromJson(arr: JSONArray): List<InboxItem> =
            (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

data class SkillInfo(
    val id: String,
    val nameEn: String,
    val nameZh: String,
    val descEn: String,
    val descZh: String,
    val login: String,
    val cookieHelpEn: String?,
    val cookieHelpZh: String?,
    val enabled: Boolean,
    val hasCookie: Boolean,
    val cookieHint: String,
) {
    fun name(zh: Boolean) = if (zh) nameZh else nameEn
    fun desc(zh: Boolean) = if (zh) descZh else descEn
    fun cookieHelp(zh: Boolean) = if (zh) cookieHelpZh else cookieHelpEn

    companion object {
        fun fromJson(o: JSONObject): SkillInfo {
            val name = o.optJSONObject("name")
            val desc = o.optJSONObject("desc")
            val help = o.optJSONObject("cookieHelp")
            return SkillInfo(
                id = o.getString("id"),
                nameEn = name?.optString("en", o.getString("id")) ?: o.getString("id"),
                nameZh = name?.optString("zh", o.getString("id")) ?: o.getString("id"),
                descEn = desc?.optString("en", "") ?: "",
                descZh = desc?.optString("zh", "") ?: "",
                login = o.optString("login", "none"),
                cookieHelpEn = help?.optNullableString("en"),
                cookieHelpZh = help?.optNullableString("zh"),
                enabled = o.optBoolean("enabled", true),
                hasCookie = o.optBoolean("hasCookie", false),
                cookieHint = o.optString("cookieHint", ""),
            )
        }
    }
}

data class SkillsState(
    val autoSummarize: Boolean = true,
    val skills: List<SkillInfo> = emptyList(),
) {
    companion object {
        fun fromJson(o: JSONObject): SkillsState {
            val arr = o.optJSONArray("skills") ?: JSONArray()
            return SkillsState(
                autoSummarize = o.optBoolean("autoSummarize", true),
                skills = (0 until arr.length()).map { SkillInfo.fromJson(arr.getJSONObject(it)) },
            )
        }
    }
}

data class ReadPreview(
    val skill: String,
    val title: String,
    val author: String?,
    val site: String?,
    val published: String?,
    val chars: Int,
    val excerpt: String,
) {
    companion object {
        fun fromJson(o: JSONObject) = ReadPreview(
            skill = o.optString("skill", ""),
            title = o.optString("title", ""),
            author = o.optNullableString("author"),
            site = o.optNullableString("site"),
            published = o.optNullableString("published"),
            chars = o.optInt("chars", 0),
            excerpt = o.optString("excerpt", ""),
        )
    }
}

data class SettingsInfo(
    val timezone: String = "Asia/Shanghai",
    val llmBaseUrl: String = "",
    val llmModel: String = "",
    val llmHasKey: Boolean = false,
    val googleConfigured: Boolean = false,
    val googleConnected: Boolean = false,
    val googleEmail: String? = null,
    val googleLastSync: String? = null,
    val googleLastError: String? = null,
) {
    companion object {
        fun fromJson(o: JSONObject): SettingsInfo {
            val llm = o.optJSONObject("llm")
            val g = o.optJSONObject("google")
            return SettingsInfo(
                timezone = o.optString("timezone", "Asia/Shanghai"),
                llmBaseUrl = llm?.optString("baseUrl", "") ?: "",
                llmModel = llm?.optString("model", "") ?: "",
                llmHasKey = llm?.optBoolean("hasKey", false) ?: false,
                googleConfigured = g?.optBoolean("configured", false) ?: false,
                googleConnected = g?.optBoolean("connected", false) ?: false,
                googleEmail = g?.optNullableString("email"),
                googleLastSync = g?.optNullableString("lastSync"),
                googleLastError = g?.optNullableString("lastError"),
            )
        }
    }
}

data class AgentStep(
    val tool: String,
    val detail: String? = null,
    val state: String = "run",
) {
    val done: Boolean get() = state == "ok"
    val failed: Boolean get() = state == "fail"
}

data class AgentAction(
    val summary: String,
    val ok: Boolean = true,
) {
    fun toJson(): JSONObject = JSONObject().put("summary", summary).put("ok", ok)

    companion object {
        fun parseAny(raw: Any?): AgentAction? = when (raw) {
            is JSONObject -> raw.optString("summary").takeIf { it.isNotBlank() }?.let {
                AgentAction(summary = it, ok = raw.optBoolean("ok", true))
            }
            is String -> raw.takeIf { it.isNotBlank() }?.let { AgentAction(summary = it, ok = true) }
            else -> null
        }
    }
}

data class AgentJobStatus(
    val status: String,
    val steps: List<AgentStep> = emptyList(),
    val reply: String? = null,
    val actions: List<AgentAction> = emptyList(),
    val error: String? = null,
) {
    companion object {
        fun fromJson(o: JSONObject): AgentJobStatus {
            val stepsArr = o.optJSONArray("steps") ?: JSONArray()
            val steps = (0 until stepsArr.length()).map {
                val s = stepsArr.getJSONObject(it)
                val state = s.optNullableString("state") ?: if (s.optBoolean("done", false)) "ok" else "run"
                AgentStep(
                    tool = s.optString("tool", "think"),
                    detail = s.optNullableString("detail"),
                    state = state,
                )
            }
            val actArr = o.optJSONArray("actions") ?: JSONArray()
            val actions = (0 until actArr.length()).mapNotNull { AgentAction.parseAny(actArr.opt(it)) }
            return AgentJobStatus(
                status = o.optString("status", "running"),
                steps = steps,
                reply = o.optNullableString("reply"),
                actions = actions,
                error = o.optNullableString("error"),
            )
        }
    }
}

data class ChatMessage(
    val role: String,
    val content: String,
    val actions: List<AgentAction> = emptyList(),
    val images: List<String> = emptyList(),
    val thumbs: List<String> = emptyList(),
) {
    fun toJson(includeThumbs: Boolean = true): JSONObject = JSONObject().apply {
        put("role", role)
        put("content", content)
        if (actions.isNotEmpty()) {
            val arr = JSONArray()
            actions.forEach { arr.put(it.toJson()) }
            put("actions", arr)
        }
        if (includeThumbs && thumbs.isNotEmpty()) put("thumbs", JSONArray(thumbs))
    }

    companion object {
        fun fromJson(o: JSONObject): ChatMessage {
            val a = o.optJSONArray("actions")
            val acts = if (a != null) (0 until a.length()).mapNotNull { AgentAction.parseAny(a.opt(it)) } else emptyList()
            val th = o.optJSONArray("thumbs")
            val thumbs = if (th != null) (0 until th.length()).mapNotNull { th.optString(it).takeIf { s -> s.isNotBlank() } } else emptyList()
            return ChatMessage(
                role = o.optString("role", "user"),
                content = o.optString("content", ""),
                actions = acts,
                thumbs = thumbs,
            )
        }
    }
}

data class ParsedInboxLine(
    val title: String,
    val url: String?,
    val gist: String?,
    val hasUrl: Boolean,
)

object TextParsers {
    private val MD_LINK_RE = Regex("""\[([^\]]+)\]\((https?://[^)\s]+)\)""")
    private val BARE_URL_RE = Regex("""https?://[^\s<>)\]]+""")

    fun parseInboxLine(text: String): ParsedInboxLine {
        val parts = text.split(" — ", limit = 2)
        val head = parts[0].trim()
        val gist = parts.getOrNull(1)?.trim()?.takeIf { it.isNotBlank() }
        val md = MD_LINK_RE.find(head)
        if (md != null) {
            val label = md.groupValues[1].trim()
            val url = md.groupValues[2].trim()
            val extra = head.replace(md.value, "").trim()
            val title = if (extra.isNotBlank()) "$extra · $label" else label
            return ParsedInboxLine(title = title, url = url, gist = gist, hasUrl = true)
        }
        val bare = BARE_URL_RE.find(text)
        return ParsedInboxLine(
            title = head,
            url = bare?.value?.trimEnd('.', ',', ';', '!', '?'),
            gist = gist,
            hasUrl = bare != null,
        )
    }
}

object DateHelpers {
    private val TIME_FMT = DateTimeFormatter.ofPattern("HH:mm")

    fun zoneOrDefault(tz: String): ZoneId =
        try { ZoneId.of(tz) } catch (_: Exception) { ZoneId.of("Asia/Shanghai") }

    fun eventCoversDate(ev: CalEvent, date: LocalDate, zone: ZoneId): Boolean {
        return try {
            if (ev.allDay) {
                val s = LocalDate.parse(ev.start.take(10))
                val e = LocalDate.parse(ev.end.take(10))
                !date.isBefore(s) && date.isBefore(if (e.isAfter(s)) e else s.plusDays(1))
            } else {
                val s = Instant.parse(ev.start).atZone(zone).toLocalDate()
                val endZ = Instant.parse(ev.end).atZone(zone)
                val e = if (endZ.toLocalTime().toSecondOfDay() == 0 && endZ.toLocalDate().isAfter(s)) {
                    endZ.toLocalDate().minusDays(1)
                } else {
                    endZ.toLocalDate()
                }
                !date.isBefore(s) && !date.isAfter(e)
            }
        } catch (_: Exception) {
            false
        }
    }

    fun todoDate(todo: TodoItem, zone: ZoneId): LocalDate? {
        val d = todo.due ?: return null
        return try {
            if (todo.dueAllDay) LocalDate.parse(d.take(10))
            else Instant.parse(d).atZone(zone).toLocalDate()
        } catch (_: Exception) {
            null
        }
    }

    fun formatEventTime(ev: CalEvent, zone: ZoneId, zh: Boolean): String {
        if (ev.allDay) return if (zh) "全天" else "All day"
        return try {
            val s = Instant.parse(ev.start).atZone(zone).format(TIME_FMT)
            val e = Instant.parse(ev.end).atZone(zone).format(TIME_FMT)
            "$s – $e"
        } catch (_: Exception) {
            ""
        }
    }

    fun formatTodoTime(todo: TodoItem, zone: ZoneId, zh: Boolean): String {
        val d = todo.due ?: return if (zh) "无日期" else "No date"
        return try {
            if (todo.dueAllDay) d.take(10)
            else {
                val z = Instant.parse(d).atZone(zone)
                "${z.toLocalDate()} ${z.format(TIME_FMT)}"
            }
        } catch (_: Exception) {
            d
        }
    }

    fun formatSyncTime(iso: String?, zone: ZoneId): String {
        if (iso.isNullOrBlank()) return "—"
        return try {
            ZonedDateTime.ofInstant(Instant.parse(iso), zone).format(DateTimeFormatter.ofPattern("MM-dd HH:mm:ss"))
        } catch (_: Exception) {
            iso
        }
    }
}

fun JSONObject.optNullableString(key: String): String? {
    if (!has(key) || isNull(key)) return null
    val s = optString(key, "")
    return s.takeIf { it.isNotEmpty() }
}
