package app.promptcal.android

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.IntentCompat
import app.promptcal.android.data.AgentAction
import app.promptcal.android.data.AgentStep
import app.promptcal.android.data.ChatMessage
import app.promptcal.android.data.ImageUtils
import app.promptcal.android.data.PrefsStore
import app.promptcal.android.data.ProcessedImage
import app.promptcal.android.data.PromptCalClient
import app.promptcal.android.ui.DashedRule
import app.promptcal.android.ui.ImageAttachmentStrip
import app.promptcal.android.ui.InstrumentSerif
import app.promptcal.android.ui.PcTheme
import app.promptcal.android.ui.PromptCalTheme
import app.promptcal.android.ui.RisoActionBtn
import app.promptcal.android.ui.RisoSegmentedBar
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Receives system ACTION_SEND (text/plain, images) and ACTION_SEND_MULTIPLE (images) shares
 * from WeChat, Zhihu, Xiaohongshu, X, Photos, Screenshots, Chrome, etc.
 * Supports one-tap Inbox capture + auto-summarization AND AI multimodal schedule/to-do/Inbox extraction.
 */
class ShareActivity : ComponentActivity() {
    @OptIn(ExperimentalLayoutApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val sharedText = extractSharedText(intent)
        val sharedImageUris = extractSharedImageUris(intent)
        val prefs = PrefsStore(applicationContext)
        val conn = prefs.loadConnection()
        val lang = prefs.loadLang()
        val tz = prefs.loadTimezone()
        val zh = lang == "zh"

        setContent {
            PromptCalTheme(themeMode = prefs.loadTheme(), palette = prefs.loadPalette()) {
                val c = PcTheme.colors
                val scope = rememberCoroutineScope()

                var text by remember { mutableStateOf(sharedText) }
                var images by remember { mutableStateOf<List<ProcessedImage>>(emptyList()) }
                var decoding by remember { mutableStateOf(sharedImageUris.isNotEmpty()) }
                // Modes for images: "auto" (AI smart event/todo/inbox), "inbox" (save & summarize in Inbox), "schedule" (extract events/todos)
                var mode by remember { mutableStateOf(if (sharedImageUris.isNotEmpty()) "auto" else "inbox") }
                var sending by remember { mutableStateOf(false) }
                var steps by remember { mutableStateOf<List<AgentStep>>(emptyList()) }
                var doneMsg by remember { mutableStateOf<String?>(null) }
                var doneActions by remember { mutableStateOf<List<AgentAction>>(emptyList()) }
                var errMsg by remember { mutableStateOf<String?>(null) }

                LaunchedEffect(Unit) {
                    if (sharedImageUris.isNotEmpty()) {
                        val report = ImageUtils.processUrisWithReport(this@ShareActivity, sharedImageUris)
                        images = report.images
                        decoding = false
                        if (report.errors.isNotEmpty()) {
                            val summary = report.errors.joinToString(" | ")
                            if (conn.isConfigured) {
                                scope.launch { PromptCalClient(conn).reportClientLog("share_image", summary) }
                            }
                            if (images.isEmpty()) {
                                val shortReason = report.errors.firstOrNull()?.substringAfter("err=", "")?.take(60).orEmpty()
                                errMsg = if (zh) {
                                    "无法读取分享的图片" + (if (shortReason.isNotBlank()) " ($shortReason)" else "")
                                } else {
                                    "Could not decode shared image(s)" + (if (shortReason.isNotBlank()) " ($shortReason)" else "")
                                }
                            }
                        } else if (images.isEmpty()) {
                            errMsg = if (zh) "无法读取分享的图片" else "Could not decode shared image(s)"
                        }
                    }
                }

                fun submitInbox() {
                    val clean = text.trim()
                    if ((clean.isEmpty() && images.isEmpty()) || sending) return
                    if (!conn.isConfigured) {
                        errMsg = if (zh) "请先打开 PromptCal 配置服务器连接" else "Configure server connection in PromptCal first"
                        return
                    }
                    sending = true
                    errMsg = null
                    scope.launch {
                        try {
                            val client = PromptCalClient(conn)
                            val item = client.createInbox(clean, lang, images.map { it.dataUrl })
                            doneMsg = if (item.meta?.digest == "pending") {
                                if (images.isNotEmpty()) {
                                    if (zh) "✓ 已存入 Inbox，AI 正在后台识图总结…" else "✓ Saved to Inbox; summarizing image…"
                                } else {
                                    if (zh) "✓ 已存到 Inbox，AI 正在后台阅读总结…" else "✓ Saved to Inbox; summarizing in background…"
                                }
                            } else {
                                if (zh) "✓ 已存到 PromptCal Inbox" else "✓ Saved to PromptCal Inbox"
                            }
                            delay(900)
                            finish()
                        } catch (e: Exception) {
                            val msg = e.message ?: if (zh) "发送失败" else "Failed"
                            errMsg = msg
                            if (conn.isConfigured) {
                                scope.launch { PromptCalClient(conn).reportClientLog("share_inbox", msg) }
                            }
                            sending = false
                        }
                    }
                }

                fun submitToAi(scheduleOnly: Boolean) {
                    if ((text.isBlank() && images.isEmpty()) || sending) return
                    if (!conn.isConfigured) {
                        errMsg = if (zh) "请先打开 PromptCal 配置服务器连接" else "Configure server connection in PromptCal first"
                        return
                    }
                    sending = true
                    errMsg = null
                    steps = emptyList()
                    val promptText = when {
                        scheduleOnly && text.isNotBlank() ->
                            (if (zh) "请从内容中提取日程或待办并添加：" else "Extract events or to-dos from this and add them: ") + text.trim()
                        scheduleOnly ->
                            if (zh) "请识别图片中的日程、会议、讲座、票务或截止日期并创建对应日程或待办。" else "Extract any calendar events, meetings, tickets, or deadlines from the image(s) and create them."
                        else -> text.trim()
                    }
                    scope.launch {
                        try {
                            val client = PromptCalClient(conn)
                            val userMsg = ChatMessage(
                                role = "user",
                                content = promptText,
                                images = images.map { it.dataUrl },
                            )
                            val jobId = client.startAgentJob(listOf(userMsg), tz)
                            while (true) {
                                delay(550)
                                val st = client.pollAgentJob(jobId)
                                steps = st.steps
                                if (st.status == "done") {
                                    doneMsg = st.reply?.trim().orEmpty().ifBlank { if (zh) "✓ 已完成" else "✓ Done" }
                                    doneActions = st.actions
                                    sending = false
                                    break
                                } else if (st.status == "error") {
                                    errMsg = st.error ?: if (zh) "AI 处理失败" else "AI failed"
                                    sending = false
                                    break
                                }
                            }
                        } catch (e: Exception) {
                            val msg = e.message ?: if (zh) "网络错误" else "Network error"
                            errMsg = msg
                            if (conn.isConfigured) {
                                scope.launch { PromptCalClient(conn).reportClientLog("share_ai", msg) }
                            }
                            sending = false
                        }
                    }
                }

                // Auto-send immediately if a text URL (no images) was shared and server is configured.
                LaunchedEffect(Unit) {
                    val hasUrl = sharedText.contains("http://") || sharedText.contains("https://")
                    if (conn.isConfigured && sharedImageUris.isEmpty() && hasUrl) {
                        submitInbox()
                    }
                }

                val cardShape = RoundedCornerShape(topStart = 18.dp, topEnd = 22.dp, bottomEnd = 17.dp, bottomStart = 24.dp)
                Box(
                    modifier = Modifier.fillMaxSize().padding(18.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(modifier = Modifier.fillMaxWidth()) {
                        Box(
                            modifier = Modifier
                                .matchParentSize()
                                .offset(x = 6.dp, y = 6.dp)
                                .clip(cardShape)
                                .background(c.c1.copy(alpha = 0.28f)),
                        )
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(cardShape)
                                .background(c.panelSolid)
                                .border(1.5.dp, c.inkLine, cardShape)
                                .padding(18.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (sharedImageUris.isNotEmpty()) {
                                        if (zh) "PromptCal · 识图" else "PromptCal · Image"
                                    } else {
                                        if (zh) "PromptCal · 收件箱" else "PromptCal · Capture"
                                    },
                                    fontFamily = InstrumentSerif,
                                    fontStyle = FontStyle.Italic,
                                    fontSize = 25.sp,
                                    color = c.ink,
                                    modifier = Modifier.weight(1f),
                                )
                                Box(
                                    modifier = Modifier
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .clickable { finish() },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = c.muted, modifier = Modifier.size(18.dp))
                                }
                            }

                            Spacer(Modifier.height(8.dp))

                            if (decoding) {
                                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
                                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = c.accent)
                                    Spacer(Modifier.width(8.dp))
                                    Text(if (zh) "正在读取图片…" else "Loading image(s)…", fontSize = 13.sp, color = c.muted)
                                }
                            } else if (images.isNotEmpty()) {
                                ImageAttachmentStrip(
                                    images = images,
                                    onRemove = { idx -> images = images.filterIndexed { i, _ -> i != idx } },
                                )
                                Spacer(Modifier.height(8.dp))
                                RisoSegmentedBar(
                                    options = listOf(
                                        "auto" to (if (zh) "AI 智能" else "AI Auto"),
                                        "inbox" to "Inbox",
                                        "schedule" to (if (zh) "排日程" else "Schedule"),
                                    ),
                                    selected = mode,
                                    onSelect = { mode = it },
                                )
                                Spacer(Modifier.height(8.dp))
                            }

                            if (doneMsg == null) {
                                OutlinedTextField(
                                    value = text,
                                    onValueChange = { text = it },
                                    placeholder = {
                                        Text(
                                            if (sharedImageUris.isNotEmpty()) {
                                                if (zh) "可选：补充说明，例如“加到周五下午”" else "Optional note, e.g. add to Friday"
                                            } else {
                                                if (zh) "链接或消息内容…" else "Link or text…"
                                            },
                                        )
                                    },
                                    maxLines = 4,
                                    enabled = !sending,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            if (sending && steps.isNotEmpty()) {
                                Spacer(Modifier.height(10.dp))
                                val cur = steps.lastOrNull()
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    CircularProgressIndicator(modifier = Modifier.size(13.dp), strokeWidth = 1.8.dp, color = c.accent)
                                    Spacer(Modifier.width(7.dp))
                                    Text(
                                        text = (cur?.tool ?: "thinking").replace('_', ' ') +
                                            (if (!cur?.detail.isNullOrBlank()) " · ${cur?.detail}" else ""),
                                        fontSize = 12.sp,
                                        color = c.muted,
                                    )
                                }
                            }

                            doneMsg?.let { msg ->
                                Spacer(Modifier.height(10.dp))
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(c.ok.copy(alpha = 0.10f))
                                        .border(1.dp, c.ok.copy(alpha = 0.35f), RoundedCornerShape(10.dp))
                                        .padding(10.dp),
                                ) {
                                    Column {
                                        Text(msg, fontSize = 13.sp, lineHeight = 18.sp, color = c.text)
                                        if (doneActions.isNotEmpty()) {
                                            Spacer(Modifier.height(6.dp))
                                            FlowRow(
                                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                                verticalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                doneActions.forEach { act ->
                                                    val col = if (act.ok) c.ok else c.danger
                                                    Text(
                                                        text = (if (act.ok) "✓ " else "✗ ") + act.summary,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        color = col,
                                                        modifier = Modifier
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(col.copy(alpha = 0.12f))
                                                            .padding(horizontal = 8.dp, vertical = 2.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            errMsg?.let { err ->
                                Spacer(Modifier.height(8.dp))
                                Text("⚠ $err", fontSize = 12.sp, color = c.danger)
                            }

                            Spacer(Modifier.height(12.dp))
                            DashedRule()
                            Spacer(Modifier.height(10.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (doneMsg != null) {
                                    RisoActionBtn(if (zh) "打开 PromptCal" else "Open App") {
                                        val openIntent = Intent(this@ShareActivity, MainActivity::class.java).apply {
                                            putExtra("tab", if (doneActions.isNotEmpty()) 0 else 1)
                                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                                        }
                                        startActivity(openIntent)
                                        finish()
                                    }
                                    Spacer(Modifier.width(8.dp))
                                    RisoActionBtn(if (zh) "完成" else "Done", primary = true, icon = Icons.Rounded.Check) {
                                        finish()
                                    }
                                } else {
                                    if (sharedImageUris.isEmpty() && text.isNotBlank() && !sending) {
                                        RisoActionBtn(
                                            label = if (zh) "AI 排日程" else "AI",
                                            icon = Icons.Rounded.AutoAwesome,
                                        ) { submitToAi(scheduleOnly = true) }
                                        Spacer(Modifier.width(8.dp))
                                    }
                                    val canGo = !sending && !decoding && (text.isNotBlank() || images.isNotEmpty())
                                    val primaryLabel = when {
                                        sending -> if (zh) "处理中…" else "Working…"
                                        images.isNotEmpty() && mode == "auto" -> if (zh) "AI 识别" else "Analyze"
                                        images.isNotEmpty() && mode == "schedule" -> if (zh) "提取日程" else "Schedule"
                                        else -> if (zh) "存 Inbox" else "Save"
                                    }
                                    RisoActionBtn(primaryLabel, primary = true, enabled = canGo) {
                                        when {
                                            images.isNotEmpty() && mode == "auto" -> submitToAi(scheduleOnly = false)
                                            images.isNotEmpty() && mode == "schedule" -> submitToAi(scheduleOnly = true)
                                            else -> submitInbox()
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private fun extractSharedText(intent: Intent?): String {
        if (intent?.action != Intent.ACTION_SEND && intent?.action != Intent.ACTION_SEND_MULTIPLE) return ""
        val subj = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
        val body = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        return when {
            body.isEmpty() -> subj
            subj.isEmpty() || body.contains(subj) -> body
            else -> "$subj $body"
        }
    }

    private fun extractSharedImageUris(intent: Intent?): List<Uri> {
        if (intent == null) return emptyList()
        val out = LinkedHashSet<Uri>()
        when (intent.action) {
            Intent.ACTION_SEND -> {
                val stream = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
                if (stream != null) out.add(stream)
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val list = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
                if (list != null) {
                    out.addAll(list)
                } else {
                    @Suppress("DEPRECATION")
                    val raw = intent.extras?.get(Intent.EXTRA_STREAM)
                    if (raw is Iterable<*>) {
                        raw.filterIsInstance<Uri>().forEach { out.add(it) }
                    }
                }
            }
        }
        val clip = intent.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                val u = clip.getItemAt(i).uri ?: continue
                val mime = try { contentResolver.getType(u) } catch (_: Throwable) { null }
                val accept = mime == null ||
                    mime.startsWith("image/") ||
                    mime == "application/octet-stream" ||
                    !mime.startsWith("text/") ||
                    intent.type?.startsWith("image/") == true
                if (accept) out.add(u)
            }
        }
        return out.take(ImageUtils.MAX_IMAGES)
    }
}
