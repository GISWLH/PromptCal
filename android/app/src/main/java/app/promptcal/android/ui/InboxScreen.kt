package app.promptcal.android.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.TaskAlt
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.InboxItem
import app.promptcal.android.data.TextParsers
import java.time.LocalDate

@Composable
fun InboxScreen(state: AppState) {
    val zh = state.isZh
    val ctx = LocalContext.current
    var draft by remember { mutableStateOf("") }
    var expandedId by remember { mutableStateOf<String?>(null) }
    var promoteTarget by remember { mutableStateOf<InboxItem?>(null) }

    val openItems = remember(state.inbox) { state.inbox.filter { !it.done } }
    val doneItems = remember(state.inbox) { state.inbox.filter { it.done } }

    Column(modifier = Modifier.fillMaxSize()) {
        // Capture bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it },
                placeholder = { Text(if (zh) "记下想法，或粘贴链接自动总结…" else "Capture a thought or paste a link…") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = {
                    if (draft.isNotBlank()) {
                        state.addInboxItem(draft)
                        draft = ""
                    }
                }),
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            IconButton(
                onClick = {
                    if (draft.isNotBlank()) {
                        state.addInboxItem(draft)
                        draft = ""
                    }
                },
            ) {
                Icon(Icons.Rounded.Send, contentDescription = "Add", tint = MaterialTheme.colorScheme.primary)
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (openItems.isEmpty() && doneItems.isEmpty()) {
                item {
                    Text(
                        text = if (zh) "收件箱为空。你可以直接粘贴公众号/知乎/小红书/X 链接，或从其他 App 分享到这里。"
                        else "Inbox is empty. Paste a link or share from any app to summarize automatically.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
            items(openItems, key = { it.id }) { item ->
                InboxCard(
                    item = item,
                    zh = zh,
                    expanded = expandedId == item.id,
                    onToggleExpand = { expandedId = if (expandedId == item.id) null else item.id },
                    onOpenUrl = { url ->
                        runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                    },
                    onToggleDone = { state.toggleInboxDone(item) },
                    onSummarize = { state.digestInboxItem(item.id) },
                    onPromote = { promoteTarget = item },
                    onDelete = { state.deleteInboxItem(item.id) },
                )
            }
            if (doneItems.isNotEmpty()) {
                item {
                    Text(
                        text = if (zh) "已处理 (${doneItems.size})" else "Processed (${doneItems.size})",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 12.dp, bottom = 2.dp),
                    )
                }
                items(doneItems, key = { it.id }) { item ->
                    InboxCard(
                        item = item,
                        zh = zh,
                        expanded = expandedId == item.id,
                        onToggleExpand = { expandedId = if (expandedId == item.id) null else item.id },
                        onOpenUrl = { url ->
                            runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                        },
                        onToggleDone = { state.toggleInboxDone(item) },
                        onSummarize = { state.digestInboxItem(item.id) },
                        onPromote = { promoteTarget = item },
                        onDelete = { state.deleteInboxItem(item.id) },
                    )
                }
            }
        }
    }

    promoteTarget?.let { target ->
        val zone = DateHelpers.zoneOrDefault(state.settings.timezone)
        var dueStr by remember { mutableStateOf(LocalDate.now(zone).toString()) }
        AlertDialog(
            onDismissRequest = { promoteTarget = null },
            title = { Text(if (zh) "转为待办" else "Promote to To-do") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(TextParsers.parseInboxLine(target.text).title, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    OutlinedTextField(
                        value = dueStr,
                        onValueChange = { dueStr = it },
                        label = { Text(if (zh) "截止日期 (留空为无日期)" else "Due date (blank = none)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    state.promoteInboxItem(target.id, dueStr.trim().ifBlank { null })
                    promoteTarget = null
                }) {
                    Text(if (zh) "确定" else "Promote")
                }
            },
            dismissButton = {
                TextButton(onClick = { promoteTarget = null }) {
                    Text(if (zh) "取消" else "Cancel")
                }
            },
        )
    }
}

@Composable
private fun InboxCard(
    item: InboxItem,
    zh: Boolean,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpenUrl: (String) -> Unit,
    onToggleDone: () -> Unit,
    onSummarize: () -> Unit,
    onPromote: () -> Unit,
    onDelete: () -> Unit,
) {
    val parsed = remember(item.text) { TextParsers.parseInboxLine(item.text) }
    val digest = item.meta?.digest
    val isPending = digest == "pending"
    val isFailed = digest == "failed"
    val points = item.meta?.points.orEmpty()

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f), RoundedCornerShape(12.dp))
            .clickable { onToggleExpand() },
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                IconButton(onClick = onToggleDone, modifier = Modifier.size(28.dp)) {
                    Icon(
                        imageVector = if (item.done) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                        contentDescription = "Done",
                        tint = if (item.done) RisoTeal else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp),
                    )
                }
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = parsed.title,
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = if (parsed.url != null) FontWeight.Medium else FontWeight.Normal,
                        color = when {
                            item.done -> MaterialTheme.colorScheme.onSurfaceVariant
                            parsed.url != null -> MaterialTheme.colorScheme.primary
                            else -> MaterialTheme.colorScheme.onSurface
                        },
                        textDecoration = if (item.done) TextDecoration.LineThrough else TextDecoration.None,
                    )
                    if (!parsed.gist.isNullOrBlank()) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = parsed.gist,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = if (expanded) 6 else 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (isPending) {
                        Spacer(Modifier.height(4.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(modifier = Modifier.size(13.dp), strokeWidth = 2.dp)
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = if (zh) "AI 阅读总结中…" else "Reading & summarizing…",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    } else if (isFailed) {
                        Spacer(Modifier.height(4.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.clickable { onSummarize() },
                        ) {
                            Icon(
                                Icons.Rounded.WarningAmber,
                                contentDescription = null,
                                tint = ColorWarning,
                                modifier = Modifier.size(14.dp),
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = listOfNotNull(item.meta?.error, item.meta?.hint).joinToString(" · ")
                                    .ifBlank { if (zh) "读取失败，点此重试" else "Read failed, tap to retry" },
                                style = MaterialTheme.typography.labelSmall,
                                color = ColorWarning,
                            )
                        }
                    }
                }
            }

            if (expanded) {
                if (points.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = if (zh) "核心要点" else "Key points",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    points.forEach { pt ->
                        Text(
                            text = "• $pt",
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(top = 2.dp),
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (parsed.url != null) {
                        TextButton(onClick = { onOpenUrl(parsed.url) }) {
                            Icon(Icons.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (zh) "打开链接" else "Open")
                        }
                    }
                    if (parsed.hasUrl && !isPending) {
                        TextButton(onClick = onSummarize) {
                            Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (zh) "AI 总结" else "Summarize")
                        }
                    }
                    if (!item.done) {
                        TextButton(onClick = onPromote) {
                            Icon(Icons.Rounded.TaskAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (zh) "转待办" else "To-do")
                        }
                    }
                    IconButton(onClick = onDelete, modifier = Modifier.size(32.dp)) {
                        Icon(
                            Icons.Rounded.DeleteOutline,
                            contentDescription = "Delete",
                            tint = MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }
    }
}

private val ColorWarning = androidx.compose.ui.graphics.Color(0xFFE08B00)
