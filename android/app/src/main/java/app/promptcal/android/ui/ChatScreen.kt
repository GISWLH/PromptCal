package app.promptcal.android.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.DeleteSweep
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.ChatMessage
import app.promptcal.android.data.ImageUtils
import app.promptcal.android.data.ProcessedImage
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChatScreen(state: AppState) {
    val c = PcTheme.colors
    val zh = state.isZh
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val inputState = rememberTextFieldState()
    var attached by remember { mutableStateOf<List<ProcessedImage>>(emptyList()) }
    val listState = rememberLazyListState()

    // Consume any images handed off from InboxScreen ("AI 排日程")
    LaunchedEffect(state.pendingChatImages, state.pendingChatDraft) {
        if (state.pendingChatImages.isNotEmpty()) {
            attached = (attached + state.pendingChatImages).take(ImageUtils.MAX_IMAGES)
            state.pendingChatImages = emptyList()
        }
        if (state.pendingChatDraft.isNotBlank()) {
            val cur = inputState.text.toString().trim()
            val merged = if (cur.isEmpty()) state.pendingChatDraft else "$cur ${state.pendingChatDraft}"
            inputState.setTextAndPlaceCursorAtEnd(merged)
            state.pendingChatDraft = ""
        }
    }

    LaunchedEffect(state.chatMessages.size, state.chatBusy, state.chatSteps.size) {
        val total = state.chatMessages.size + (if (state.chatBusy) 1 else 0)
        if (total > 0) listState.animateScrollToItem(total - 1)
    }

    fun attachUris(uris: List<Uri>) {
        if (uris.isEmpty()) return
        scope.launch {
            val report = ImageUtils.processUrisWithReport(ctx, uris)
            if (report.errors.isNotEmpty()) {
                state.logClientIssue("pick_image", report.errors.joinToString(" | "))
            }
            if (report.images.isNotEmpty()) {
                attached = (attached + report.images).take(ImageUtils.MAX_IMAGES)
                if (report.errors.isNotEmpty()) {
                    state.showMessage(
                        if (zh) "已读取 ${report.images.size}/${uris.size} 张图片"
                        else "Loaded ${report.images.size}/${uris.size} image(s)",
                    )
                }
            } else {
                val hint = report.errors.firstOrNull()?.substringAfter("err=", "")?.take(50).orEmpty()
                state.showMessage(
                    if (zh) "无法读取该图片" + (if (hint.isNotBlank()) " ($hint)" else "")
                    else "Could not read image" + (if (hint.isNotBlank()) " ($hint)" else ""),
                )
            }
        }
    }

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickMultipleVisualMedia(ImageUtils.MAX_IMAGES),
    ) { uris -> attachUris(uris) }

    fun submit() {
        val text = inputState.text.toString().trim()
        if ((text.isEmpty() && attached.isEmpty()) || state.chatBusy) return
        val imgs = attached
        inputState.clearText()
        attached = emptyList()
        state.sendChat(text, imgs)
    }

    val inf = rememberInfiniteTransition(label = "chat_glow")
    val glowShift by inf.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(2400, easing = LinearEasing), RepeatMode.Reverse),
        label = "glow",
    )

    Column(modifier = Modifier.fillMaxSize()) {
        EditorialTopBar(
            bigText = "Ask AI",
            topCaption = if (zh) "智能助手" else "Assistant",
            bottomCaption = if (zh) "文字 · 链接 · 截图识别" else "TEXT · LINKS · IMAGES",
            online = state.online,
            syncing = state.googleState.syncing || state.syncingNow,
            hasError = state.googleState.lastError != null,
            onSyncClick = {
                if (!state.online || !state.googleState.connected || state.googleState.lastError != null) state.selectedTab = 4
                else state.triggerGoogleSync()
            },
            onRefreshClick = { scope.launch { state.refreshAll() } },
            trailing = if (state.chatMessages.isNotEmpty()) {
                {
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .clickable { state.clearChat() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            Icons.Rounded.DeleteSweep,
                            contentDescription = if (zh) "清空对话" else "Clear chat",
                            tint = c.muted,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            } else null,
        )

        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (state.chatMessages.isEmpty() && !state.chatBusy) {
                item {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp, horizontal = 14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Icon(
                            Icons.Rounded.AutoAwesome,
                            contentDescription = null,
                            tint = c.accent,
                            modifier = Modifier.size(30.dp),
                        )
                        Spacer(Modifier.height(10.dp))
                        Text(
                            text = if (zh) {
                                "直接说“明天下午三点和老王开会”，\n或粘贴/上传海报与聊天截图，AI 自动提取日程或存入 Inbox。"
                            } else {
                                "Say “Lunch with Mia Fri 1pm”, or paste/pick a screenshot to extract events or save to Inbox."
                            },
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                            color = c.muted,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }

            items(state.chatMessages) { msg ->
                ChatBubble(msg = msg)
            }

            if (state.chatBusy) {
                item {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(start = 2.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        val steps = state.chatSteps
                        steps.dropLast(1).filter { it.tool != "think" }.forEach { step ->
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(
                                    imageVector = if (step.failed) Icons.Rounded.Close else Icons.Rounded.Check,
                                    contentDescription = null,
                                    tint = if (step.failed) c.danger else c.ok,
                                    modifier = Modifier.size(13.dp),
                                )
                                Text(
                                    text = stepLabel(step.tool, zh) + (if (!step.detail.isNullOrBlank()) " · ${step.detail}" else ""),
                                    fontSize = 12.sp,
                                    color = c.muted,
                                )
                            }
                        }
                        val cur = steps.lastOrNull()
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 1.8.dp, color = c.accent)
                            Text(
                                text = (if (cur != null) stepLabel(cur.tool, zh) else (if (zh) "思考" else "Thinking")) +
                                    (if (!cur?.detail.isNullOrBlank()) " · ${cur?.detail}" else ""),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = c.text,
                            )
                        }
                        // Animated Riso progress rule
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.75f)
                                .height(2.5.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(c.line),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(0.35f + glowShift * 0.55f)
                                    .height(2.5.dp)
                                    .clip(RoundedCornerShape(2.dp))
                                    .background(Brush.horizontalGradient(listOf(c.c1, c.c2, c.c3))),
                            )
                        }
                    }
                }
            }
        }

        // Bottom organic Riso chat dock
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp)) {
            ImageAttachmentStrip(
                images = attached,
                onRemove = { idx -> attached = attached.filterIndexed { i, _ -> i != idx } },
            )
            val barBorderBrush = if (state.chatBusy) {
                Brush.linearGradient(
                    colors = listOf(c.c1, c.c2, c.c3, c.c4, c.c1),
                )
            } else {
                Brush.linearGradient(listOf(c.inkLine, c.inkLine))
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(OrganicPillShape)
                    .background(c.panelSolid.copy(alpha = 0.85f))
                    .border(if (state.chatBusy) 2.dp else 1.2.dp, barBorderBrush, OrganicPillShape)
                    .padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Rounded.AutoAwesome,
                    contentDescription = null,
                    tint = if (state.chatBusy) c.accent else c.muted,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(8.dp))
                RichContentInput(
                    state = inputState,
                    placeholder = if (attached.isNotEmpty()) {
                        if (zh) "回车让 AI 识别日程/Inbox，或补充说明…" else "Send for AI to parse image…"
                    } else {
                        if (zh) "安排日程、粘链接或粘贴截图…" else "Ask AI, paste link or image…"
                    },
                    imeAction = ImeAction.Send,
                    onSubmit = ::submit,
                    onImagesReceived = ::attachUris,
                    modifier = Modifier.weight(1f).padding(vertical = 4.dp),
                )
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .clickable {
                            val uris = ImageUtils.getClipboardImageUris(ctx)
                            if (uris.isNotEmpty()) attachUris(uris)
                            else state.showMessage(if (zh) "剪贴板中没有图片" else "No image on clipboard")
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.ContentPaste, contentDescription = "Paste image", tint = c.muted, modifier = Modifier.size(17.dp))
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .clickable {
                            photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Image, contentDescription = "Pick image", tint = c.muted, modifier = Modifier.size(17.dp))
                }
                Spacer(Modifier.width(2.dp))
                val canSend = (inputState.text.isNotBlank() || attached.isNotEmpty()) && !state.chatBusy
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .background(if (canSend) c.ink else c.field)
                        .clickable(enabled = canSend) { submit() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Send,
                        contentDescription = "Send",
                        tint = if (canSend) c.paper else c.muted,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChatBubble(msg: ChatMessage) {
    val c = PcTheme.colors
    val isUser = msg.role == "user"
    val linkColor = c.accent
    val annotated = remember(msg.content, linkColor) {
        renderMarkdownLite(msg.content, linkColor)
    }

    if (isUser) {
        val uShape = RoundedCornerShape(topStart = 15.dp, topEnd = 15.dp, bottomEnd = 4.dp, bottomStart = 15.dp)
        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
            Column(
                modifier = Modifier
                    .fillMaxWidth(0.84f)
                    .clip(uShape)
                    .background(c.c1.copy(alpha = if (c.dark) 0.24f else 0.14f))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            ) {
                val displayThumbs = msg.thumbs.ifEmpty { msg.images }
                if (displayThumbs.isNotEmpty()) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.padding(bottom = if (msg.content.isNotBlank()) 6.dp else 0.dp),
                    ) {
                        displayThumbs.forEach { dataUrl ->
                            val bmp = remember(dataUrl) { ImageUtils.decodeDataUrlBitmap(dataUrl) }
                            if (bmp != null) {
                                Image(
                                    bitmap = bmp,
                                    contentDescription = "attached",
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(72.dp)
                                        .clip(RoundedCornerShape(9.dp))
                                        .border(1.1.dp, c.inkLine, RoundedCornerShape(9.dp)),
                                )
                            }
                        }
                    }
                }
                if (msg.content.isNotBlank()) {
                    Text(text = msg.content, fontSize = 13.5.sp, lineHeight = 19.sp, color = c.text)
                }
            }
        }
    } else {
        // Editorial assistant message: left vertical yellow Riso rule (matches desktop styles.css)
        val isError = msg.content.startsWith("⚠")
        Row(modifier = Modifier.fillMaxWidth()) {
            Box(
                modifier = Modifier
                    .width(2.5.dp)
                    .height(24.dp)
                    .background(if (isError) c.danger else c.c3),
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = annotated,
                    fontSize = 13.5.sp,
                    lineHeight = 20.sp,
                    color = if (isError) c.danger else c.text,
                )
                if (msg.actions.isNotEmpty()) {
                    Spacer(Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        msg.actions.forEach { act ->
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
}

private val INLINE_TOKEN_RE = Regex(
    """\[([^\]]+)\]\((https?://[^)\s]+)\)|\*\*([^*]+)\*\*|(https?://[^\s<>)\]]+)""",
)

private fun renderMarkdownLite(raw: String, linkColor: Color): AnnotatedString {
    val linkStyle = TextLinkStyles(
        style = SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline),
    )
    return buildAnnotatedString {
        val lines = raw.lines()
        lines.forEachIndexed { idx, line ->
            val trimmed = line.trim()
            val headingMatch = Regex("^#{1,4}\\s+(.*)$").matchEntire(trimmed)
            val contentLine = when {
                headingMatch != null -> headingMatch.groupValues[1]
                trimmed.startsWith("- ") || trimmed.startsWith("* ") -> "• " + trimmed.drop(2)
                else -> line
            }
            if (headingMatch != null) {
                pushStyle(SpanStyle(fontWeight = FontWeight.Bold))
            }
            var cursor = 0
            for (m in INLINE_TOKEN_RE.findAll(contentLine)) {
                if (m.range.first > cursor) append(contentLine.substring(cursor, m.range.first))
                when {
                    m.groupValues[1].isNotEmpty() -> {
                        val label = m.groupValues[1]
                        val url = m.groupValues[2]
                        withLink(LinkAnnotation.Url(url, linkStyle)) { append(label) }
                    }
                    m.groupValues[3].isNotEmpty() -> {
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(m.groupValues[3]) }
                    }
                    m.groupValues[4].isNotEmpty() -> {
                        val url = m.groupValues[4]
                        withLink(LinkAnnotation.Url(url, linkStyle)) { append(url) }
                    }
                }
                cursor = m.range.last + 1
            }
            if (cursor < contentLine.length) append(contentLine.substring(cursor))
            if (headingMatch != null) pop()
            if (idx < lines.lastIndex) append("\n")
        }
    }
}

private fun stepLabel(tool: String, zh: Boolean): String = if (zh) {
    when (tool) {
        "read_url" -> "阅读链接"
        "list_events" -> "查看日程"
        "search_events" -> "搜索日程"
        "create_event" -> "创建日程"
        "update_event" -> "修改日程"
        "delete_event" -> "删除日程"
        "list_todos" -> "查看待办"
        "create_todo" -> "添加待办"
        "update_todo" -> "更新待办"
        "delete_todo" -> "删除待办"
        "add_inbox" -> "记入 Inbox"
        "list_inbox" -> "查看 Inbox"
        "update_inbox" -> "更新 Inbox"
        "promote_inbox" -> "Inbox → 待办"
        else -> "思考"
    }
} else {
    tool.replace('_', ' ')
}
