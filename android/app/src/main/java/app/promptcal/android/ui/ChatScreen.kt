package app.promptcal.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.DeleteSweep
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.ChatMessage

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChatScreen(state: AppState) {
    val zh = state.isZh
    var input by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(state.chatMessages.size, state.chatBusy, state.chatSteps.size) {
        val total = state.chatMessages.size + (if (state.chatBusy) 1 else 0)
        if (total > 0) listState.animateScrollToItem(total - 1)
    }

    Column(modifier = Modifier.fillMaxSize()) {
        if (state.chatMessages.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 2.dp),
                horizontalArrangement = Arrangement.End,
            ) {
                IconButton(onClick = { state.clearChat() }, modifier = Modifier.size(32.dp)) {
                    Icon(
                        Icons.Rounded.DeleteSweep,
                        contentDescription = if (zh) "清空对话" else "Clear chat",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (state.chatMessages.isEmpty() && !state.chatBusy) {
                item {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp, horizontal = 12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Icon(
                            Icons.Rounded.AutoAwesome,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(32.dp),
                        )
                        Spacer(Modifier.height(10.dp))
                        Text(
                            text = if (zh) "直接用自然语言安排日程、整理待办，\n或粘贴公众号/知乎/小红书/X 链接让我读取总结"
                            else "Manage events & to-dos naturally, or paste a link to read & summarize.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        )
                    }
                }
            }

            items(state.chatMessages) { msg ->
                ChatBubble(msg = msg)
            }

            if (state.chatBusy) {
                item {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        modifier = Modifier.fillMaxWidth(0.88f),
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = if (zh) "AI 正在处理…" else "Thinking…",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (state.chatSteps.isNotEmpty()) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    state.chatSteps.forEach { step ->
                                        val label = stepLabel(step.tool, zh) +
                                            (if (!step.detail.isNullOrBlank()) " · ${step.detail}" else "")
                                        Text(
                                            text = (if (step.done) "✓ " else "… ") + label,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (step.done) RisoTeal else MaterialTheme.colorScheme.primary,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(MaterialTheme.colorScheme.surface)
                                                .padding(horizontal = 8.dp, vertical = 3.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                placeholder = { Text(if (zh) "安排日程，或粘贴链接让 AI 总结…" else "Ask AI or paste a link…") },
                maxLines = 4,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = {
                    if (input.isNotBlank() && !state.chatBusy) {
                        state.sendChat(input)
                        input = ""
                    }
                }),
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            IconButton(
                enabled = input.isNotBlank() && !state.chatBusy,
                onClick = {
                    state.sendChat(input)
                    input = ""
                },
            ) {
                Icon(Icons.Rounded.Send, contentDescription = "Send", tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChatBubble(msg: ChatMessage) {
    val isUser = msg.role == "user"
    val linkColor = MaterialTheme.colorScheme.primary
    val annotated = remember(msg.content, linkColor) {
        renderMarkdownLite(msg.content, linkColor)
    }

    Box(
        modifier = Modifier.fillMaxWidth(),
        contentAlignment = if (isUser) Alignment.CenterEnd else Alignment.CenterStart,
    ) {
        Surface(
            shape = RoundedCornerShape(14.dp),
            color = if (isUser) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
            modifier = Modifier
                .fillMaxWidth(if (isUser) 0.85f else 0.94f)
                .then(
                    if (!isUser) Modifier.border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f), RoundedCornerShape(14.dp))
                    else Modifier,
                ),
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text(
                    text = annotated,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (isUser) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                )
                if (msg.actions.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        msg.actions.forEach { act ->
                            Text(
                                text = "✓ $act",
                                style = MaterialTheme.typography.labelSmall,
                                color = RisoTeal,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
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
