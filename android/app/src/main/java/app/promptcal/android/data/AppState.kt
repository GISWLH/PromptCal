package app.promptcal.android.data

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.promptcal.android.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File
import java.time.LocalDate
import java.time.ZoneOffset
import kotlin.random.Random

class AppState(
    val prefs: PrefsStore,
    private val scope: CoroutineScope,
) {
    var conn by mutableStateOf(prefs.loadConnection())
        private set
    val client = PromptCalClient(conn)

    var themeMode by mutableStateOf(prefs.loadTheme())
        private set
    var palette by mutableStateOf(prefs.loadPalette())
        private set
    var motion by mutableStateOf(prefs.loadMotion())
        private set
    var contours by mutableStateOf(prefs.loadContours())
        private set
    var artSeed by mutableIntStateOf(prefs.loadArtSeed())
        private set
    var calView by mutableStateOf(prefs.loadCalView())
        private set
    var lang by mutableStateOf(prefs.loadLang())
        private set
    val isZh: Boolean get() = lang == "zh"

    var selectedTab by mutableIntStateOf(if (conn.isConfigured) 0 else 4)
    var pendingChatImages by mutableStateOf<List<ProcessedImage>>(emptyList())
    var pendingChatDraft by mutableStateOf("")

    var online by mutableStateOf(false)
    var syncingNow by mutableStateOf(false)
    var googleState by mutableStateOf(GoogleSyncState())
    var settings by mutableStateOf(SettingsInfo(timezone = prefs.loadTimezone()))
    var skillsState by mutableStateOf<SkillsState?>(null)

    var calendars by mutableStateOf<List<CalendarInfo>>(emptyList())
    var events by mutableStateOf<List<CalEvent>>(emptyList())
    var todos by mutableStateOf<List<TodoItem>>(emptyList())
    var inbox by mutableStateOf<List<InboxItem>>(emptyList())

    var chatMessages by mutableStateOf(prefs.loadChat())
    var chatBusy by mutableStateOf(false)
    var chatSteps by mutableStateOf<List<AgentStep>>(emptyList())

    var snackbarMessage by mutableStateOf<String?>(null)

    var availableUpdate by mutableStateOf<AndroidReleaseInfo?>(null)
        private set
    var dismissedUpdateCode by mutableIntStateOf(0)
        private set
    var otaDownloading by mutableStateOf(false)
        private set
    var otaProgress by mutableFloatStateOf(0f)
        private set
    var readyApkFile by mutableStateOf<File?>(null)
        private set
    var readyApkCode by mutableIntStateOf(0)
        private set

    private var lastVersion: Long = 0L
    private var pollJob: Job? = null
    private var digestWatchJob: Job? = null

    init {
        loadOfflineCache()
    }

    private fun loadOfflineCache() {
        prefs.loadCacheArray("calendars")?.let { calendars = CalendarInfo.listFromJson(it) }
        prefs.loadCacheArray("events")?.let { events = CalEvent.listFromJson(it) }
        prefs.loadCacheArray("todos")?.let { todos = TodoItem.listFromJson(it) }
        prefs.loadCacheArray("inbox")?.let { inbox = InboxItem.listFromJson(it) }
        prefs.loadCacheObject("settings")?.let { settings = SettingsInfo.fromJson(it) }
    }

    fun showMessage(msg: String) {
        snackbarMessage = msg
    }

    fun logClientIssue(tag: String, message: String) {
        if (!conn.isConfigured || message.isBlank()) return
        scope.launch { client.reportClientLog(tag, message) }
    }

    fun clearMessage() {
        snackbarMessage = null
    }

    fun setTheme(mode: String) {
        themeMode = mode
        prefs.saveTheme(mode)
    }

    fun updatePalette(name: String) {
        palette = name
        prefs.savePalette(name)
    }

    fun updateMotion(mode: String) {
        motion = mode
        prefs.saveMotion(mode)
    }

    fun updateContours(on: Boolean) {
        contours = on
        prefs.saveContours(on)
    }

    fun reshuffleArt() {
        val next = Random.nextInt(1, 999_999)
        artSeed = next
        prefs.saveArtSeed(next)
    }

    fun updateCalView(view: String) {
        calView = view
        prefs.saveCalView(view)
    }

    fun handoffImagesToChat(images: List<ProcessedImage>, draft: String = "") {
        pendingChatImages = (pendingChatImages + images).take(ImageUtils.MAX_IMAGES)
        if (draft.isNotBlank()) pendingChatDraft = draft
        selectedTab = 3
    }

    fun setLanguage(l: String) {
        lang = l
        prefs.saveLang(l)
    }

    fun saveConnection(newCfg: ConnConfig) {
        conn = newCfg
        prefs.saveConnection(newCfg)
        client.updateConfig(newCfg)
    }

    fun startPolling() {
        if (pollJob?.isActive == true) return
        pollJob = scope.launch {
            pollVersion(forceRefresh = true, poke = true)
            while (isActive) {
                delay(20_000)
                pollVersion(forceRefresh = false, poke = false)
            }
        }
    }

    fun onForeground() {
        scope.launch { pollVersion(forceRefresh = false, poke = true) }
    }

    suspend fun pollVersion(forceRefresh: Boolean = false, poke: Boolean = false) {
        if (!conn.isConfigured) {
            online = false
            return
        }
        try {
            val v = client.getVersion(poke = poke)
            online = true
            googleState = v.google
            val rel = v.android
            availableUpdate = if (rel != null && rel.versionCode > BuildConfig.VERSION_CODE) rel else null
            if (forceRefresh || v.version != lastVersion) {
                lastVersion = v.version
                refreshAll()
            }
            if (v.google.syncing) {
                scope.launch {
                    delay(3500)
                    pollVersion(forceRefresh = false, poke = false)
                }
            }
        } catch (_: Exception) {
            online = false
        }
    }

    suspend fun refreshAll() {
        if (!conn.isConfigured) return
        try {
            val today = LocalDate.now(DateHelpers.zoneOrDefault(settings.timezone))
            val fromIso = today.minusMonths(2).atStartOfDay(ZoneOffset.UTC).toInstant().toString()
            val toIso = today.plusMonths(6).atStartOfDay(ZoneOffset.UTC).toInstant().toString()

            val (cals, calsRaw) = client.getCalendars()
            val (evs, evsRaw) = client.getEvents(fromIso, toIso)
            val (tds, tdsRaw) = client.getTodos()
            val (inb, inbRaw) = client.getInbox()

            calendars = cals
            events = evs
            todos = tds
            inbox = inb
            prefs.saveCache("calendars", calsRaw)
            prefs.saveCache("events", evsRaw)
            prefs.saveCache("todos", tdsRaw)
            prefs.saveCache("inbox", inbRaw)
            online = true

            try {
                val (s, sRaw) = client.getSettings()
                settings = s
                prefs.saveTimezone(s.timezone)
                prefs.saveCache("settings", sRaw)
            } catch (_: Exception) { /* non-fatal */ }

            ensureDigestWatcher()
        } catch (e: Exception) {
            online = false
            showMessage(e.message ?: "刷新失败")
        }
    }

    suspend fun refreshInboxOnly() {
        if (!conn.isConfigured) return
        try {
            val (inb, raw) = client.getInbox()
            inbox = inb
            prefs.saveCache("inbox", raw)
            ensureDigestWatcher()
        } catch (_: Exception) { /* ignore */ }
    }

    private fun ensureDigestWatcher() {
        val hasPending = inbox.any { it.meta?.digest == "pending" }
        if (!hasPending) {
            digestWatchJob?.cancel()
            digestWatchJob = null
            return
        }
        if (digestWatchJob?.isActive == true) return
        digestWatchJob = scope.launch {
            while (isActive && inbox.any { it.meta?.digest == "pending" }) {
                delay(2500)
                refreshInboxOnly()
            }
        }
    }

    fun loadSkills() {
        scope.launch {
            try {
                skillsState = client.getSkills()
            } catch (e: Exception) {
                showMessage(e.message ?: "读取技能失败")
            }
        }
    }

    fun updateSkills(patch: JSONObject) {
        scope.launch {
            try {
                skillsState = client.updateSkills(patch)
                showMessage(if (isZh) "已保存技能设置" else "Skill settings saved")
            } catch (e: Exception) {
                showMessage(e.message ?: "保存失败")
            }
        }
    }

    fun triggerGoogleSync() {
        if (syncingNow || !conn.isConfigured) return
        scope.launch {
            syncingNow = true
            googleState = googleState.copy(syncing = true)
            try {
                val lastSync = client.syncGoogle()
                googleState = googleState.copy(syncing = false, lastSync = lastSync, lastError = null)
                refreshAll()
                showMessage(if (isZh) "Google 日历已同步" else "Google Calendar synced")
            } catch (e: Exception) {
                googleState = googleState.copy(syncing = false, lastError = e.message)
                showMessage(e.message ?: "同步失败")
            } finally {
                syncingNow = false
            }
        }
    }

    fun addInboxItem(text: String, images: List<String> = emptyList()) {
        val trimmed = text.trim()
        if (trimmed.isEmpty() && images.isEmpty()) return
        scope.launch {
            try {
                client.createInbox(trimmed, lang, images)
                refreshInboxOnly()
                if (images.isNotEmpty()) {
                    showMessage(if (isZh) "已存入 Inbox，AI 正在识图总结…" else "Saved to Inbox; summarizing image…")
                }
            } catch (e: Exception) {
                logClientIssue("inbox_create", e.message ?: e.javaClass.simpleName)
                showMessage(e.message ?: "添加失败")
            }
        }
    }

    fun toggleCalendarVisibility(id: String, visible: Boolean) {
        calendars = calendars.map { if (it.id == id) it.copy(visible = visible) else it }
        scope.launch {
            try {
                client.updateCalendarVisibility(id, visible)
                refreshAll()
            } catch (e: Exception) {
                showMessage(e.message ?: "更新失败")
            }
        }
    }

    fun toggleInboxDone(item: InboxItem) {
        scope.launch {
            try {
                client.updateInbox(item.id, done = !item.done)
                refreshInboxOnly()
            } catch (e: Exception) {
                showMessage(e.message ?: "更新失败")
            }
        }
    }

    fun deleteInboxItem(id: String) {
        scope.launch {
            try {
                client.deleteInbox(id)
                refreshInboxOnly()
            } catch (e: Exception) {
                showMessage(e.message ?: "删除失败")
            }
        }
    }

    fun digestInboxItem(id: String) {
        scope.launch {
            try {
                client.digestInbox(id, lang)
                refreshInboxOnly()
            } catch (e: Exception) {
                showMessage(e.message ?: "总结失败")
            }
        }
    }

    fun promoteInboxItem(id: String, due: String?) {
        scope.launch {
            try {
                client.promoteInbox(id, due)
                refreshAll()
                showMessage(if (isZh) "已转为待办" else "Promoted to to-do")
            } catch (e: Exception) {
                showMessage(e.message ?: "转换失败")
            }
        }
    }

    fun createTodo(title: String, due: String?, notes: String = "", priority: Int = 0) {
        val t = title.trim()
        if (t.isEmpty()) return
        scope.launch {
            try {
                client.createTodo(t, due, notes, priority)
                refreshAll()
            } catch (e: Exception) {
                showMessage(e.message ?: "创建待办失败")
            }
        }
    }

    fun toggleTodo(todo: TodoItem) {
        scope.launch {
            try {
                client.updateTodo(todo.id, done = !todo.done)
                refreshAll()
            } catch (e: Exception) {
                showMessage(e.message ?: "更新待办失败")
            }
        }
    }

    fun updateTodo(id: String, title: String, notes: String, due: String?, clearDue: Boolean, priority: Int) {
        scope.launch {
            try {
                client.updateTodo(id, title = title, notes = notes, due = due, clearDue = clearDue, priority = priority)
                refreshAll()
            } catch (e: Exception) {
                showMessage(e.message ?: "更新待办失败")
            }
        }
    }

    fun deleteTodo(id: String) {
        scope.launch {
            try {
                client.deleteTodo(id)
                refreshAll()
            } catch (e: Exception) {
                showMessage(e.message ?: "删除待办失败")
            }
        }
    }

    fun saveEvent(
        existingId: String?,
        title: String,
        start: String,
        end: String?,
        allDay: Boolean,
        calendarId: String?,
        location: String,
        description: String,
        color: String? = null,
        clearColor: Boolean = false,
    ) {
        scope.launch {
            try {
                if (existingId == null) {
                    client.createEvent(title, start, end, allDay, calendarId, location, description, color)
                } else {
                    client.updateEvent(existingId, title, start, end, allDay, location, description, color, clearColor)
                }
                refreshAll()
            } catch (e: Exception) {
                showMessage(e.message ?: "保存日程失败")
            }
        }
    }

    fun deleteEvent(id: String) {
        scope.launch {
            try {
                client.deleteEvent(id)
                refreshAll()
            } catch (e: Exception) {
                showMessage(e.message ?: "删除日程失败")
            }
        }
    }

    fun sendChat(prompt: String, attached: List<ProcessedImage> = emptyList()) {
        val text = prompt.trim()
        if ((text.isEmpty() && attached.isEmpty()) || chatBusy) return
        val userMsg = ChatMessage(
            role = "user",
            content = text,
            images = attached.map { it.dataUrl },
            thumbs = attached.map { it.thumbUrl },
        )
        val next = chatMessages + userMsg
        chatMessages = next
        prefs.saveChat(next)
        chatBusy = true
        chatSteps = emptyList()

        scope.launch {
            try {
                val jobId = client.startAgentJob(next, settings.timezone)
                while (true) {
                    delay(550)
                    val st = client.pollAgentJob(jobId)
                    chatSteps = st.steps
                    if (st.status == "done") {
                        val reply = ChatMessage("assistant", st.reply.orEmpty().ifBlank { "✓" }, st.actions)
                        val updated = chatMessages + reply
                        chatMessages = updated
                        prefs.saveChat(updated)
                        if (st.actions.isNotEmpty()) refreshAll()
                        break
                    } else if (st.status == "error") {
                        val err = ChatMessage("assistant", "⚠ ${st.error ?: "请求失败"}")
                        val updated = chatMessages + err
                        chatMessages = updated
                        prefs.saveChat(updated)
                        break
                    }
                }
            } catch (e: Exception) {
                logClientIssue("agent_chat", e.message ?: e.javaClass.simpleName)
                val err = ChatMessage("assistant", "⚠ ${e.message ?: "网络错误"}")
                val updated = chatMessages + err
                chatMessages = updated
                prefs.saveChat(updated)
            } finally {
                chatBusy = false
                chatSteps = emptyList()
            }
        }
    }

    fun clearChat() {
        chatMessages = emptyList()
        prefs.saveChat(emptyList())
    }

    fun dismissUpdateBanner() {
        availableUpdate?.let { dismissedUpdateCode = it.versionCode }
    }

    fun checkAndroidUpdateNow() {
        scope.launch {
            if (!conn.isConfigured) {
                showMessage(if (isZh) "请先配置服务器连接" else "Configure server first")
                return@launch
            }
            pollVersion(forceRefresh = false, poke = false)
            val rel = availableUpdate
            if (rel != null) {
                dismissedUpdateCode = 0
                showMessage(if (isZh) "发现新版本 v${rel.versionName}" else "Update v${rel.versionName} available")
            } else {
                showMessage(if (isZh) "当前已是最新版本 v${BuildConfig.VERSION_NAME}" else "Up to date (v${BuildConfig.VERSION_NAME})")
            }
        }
    }

    fun triggerOtaInstall(context: Context) {
        val rel = availableUpdate ?: return
        if (otaDownloading) return
        val existing = readyApkFile
        if (existing != null && existing.exists() && readyApkCode == rel.versionCode) {
            if (!OtaUpdater.launchApkInstaller(context, existing)) {
                showMessage(if (isZh) "请允许安装未知应用后再次点击「立即安装」" else "Allow app installs, then tap Install again")
            }
            return
        }
        scope.launch {
            otaDownloading = true
            otaProgress = 0f
            try {
                val dir = File(context.cacheDir, "updates").apply { mkdirs() }
                val dest = File(dir, "PromptCal-v${rel.versionName}.apk")
                client.downloadAndroidApk(dest, rel.sha256) { p -> otaProgress = p }
                readyApkFile = dest
                readyApkCode = rel.versionCode
                otaProgress = 1f
                if (!OtaUpdater.launchApkInstaller(context, dest)) {
                    showMessage(if (isZh) "已下载完成！请开启安装权限后点「立即安装」" else "Downloaded! Grant permission then tap Install")
                }
            } catch (e: Exception) {
                showMessage(e.message ?: if (isZh) "下载更新失败" else "Update download failed")
            } finally {
                otaDownloading = false
            }
        }
    }
}
