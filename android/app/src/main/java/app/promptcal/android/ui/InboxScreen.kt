package app.promptcal.android.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.TaskAlt
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.ImageUtils
import app.promptcal.android.data.InboxItem
import app.promptcal.android.data.ProcessedImage
import app.promptcal.android.data.TextParsers
import kotlinx.coroutines.launch
import java.time.LocalDate

@Composable
fun InboxScreen(state: AppState) {
    val c = PcTheme.colors
    val zh = state.isZh
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val inputState = rememberTextFieldState()
    var attached by remember { mutableStateOf<List<ProcessedImage>>(emptyList()) }
    var expandedId by remember { mutableStateOf<String?>(null) }
    var promoteTarget by remember { mutableStateOf<InboxItem?>(null) }

    val openItems = remember(state.inbox) { state.inbox.filter { !it.done } }
    val doneItems = remember(state.inbox) { state.inbox.filter { it.done } }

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

    fun submitToInbox() {
        val text = inputState.text.toString().trim()
        if (text.isEmpty() && attached.isEmpty()) return
        val imgs = attached.map { it.dataUrl }
        inputState.clearText()
        attached = emptyList()
        state.addInboxItem(text, imgs)
    }

    Column(modifier = Modifier.fillMaxSize()) {
        EditorialTopBar(
            bigText = "Inbox",
            topCaption = if (zh) "随手记" else "Capture",
            bottomCaption = if (zh) "想法 · 链接 · 截图" else "NOTES · LINKS · IMAGES",
            badgeCount = openItems.size,
            online = state.online,
            syncing = state.googleState.syncing || state.syncingNow,
            hasError = state.googleState.lastError != null,
            onSyncClick = {
                if (!state.online || !state.googleState.connected || state.googleState.lastError != null) state.selectedTab = 4
                else state.triggerGoogleSync()
            },
            onRefreshClick = { scope.launch { state.refreshInboxOnly() } },
        )

        // Dashed-underline capture bar with native rich-content paste + clipboard + gallery
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RichContentInput(
                    state = inputState,
                    placeholder = if (zh) "+ 记想法、粘链接或粘贴图片…" else "+ Jot, paste link or image…",
                    imeAction = ImeAction.Send,
                    onSubmit = ::submitToInbox,
                    onImagesReceived = ::attachUris,
                    modifier = Modifier.weight(1f).padding(vertical = 8.dp),
                )
                IconBox(icon = Icons.Rounded.ContentPaste, desc = "Paste image") {
                    val uris = ImageUtils.getClipboardImageUris(ctx)
                    if (uris.isNotEmpty()) attachUris(uris)
                    else state.showMessage(if (zh) "剪贴板中没有图片" else "No image on clipboard")
                }
                IconBox(icon = Icons.Rounded.Image, desc = "Pick image") {
                    photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(if (inputState.text.isNotBlank() || attached.isNotEmpty()) c.ink else c.field)
                        .clickable { submitToInbox() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Rounded.Send,
                        contentDescription = "Add",
                        tint = if (inputState.text.isNotBlank() || attached.isNotEmpty()) c.paper else c.muted,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
            DashedRule(color = c.lineStrong)

            if (attached.isNotEmpty()) {
                Spacer(Modifier.height(6.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(OrganicCardShape)
                        .background(c.c3.copy(alpha = if (c.dark) 0.14f else 0.16f))
                        .border(1.1.dp, c.inkLine, OrganicCardShape)
                        .padding(10.dp),
                ) {
                    ImageAttachmentStrip(
                        images = attached,
                        onRemove = { idx -> attached = attached.filterIndexed { i, _ -> i != idx } },
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        RisoActionBtn(
                            label = if (zh) "存入 Inbox 总结" else "Save to Inbox",
                            primary = true,
                        ) { submitToInbox() }
                        RisoActionBtn(
                            label = if (zh) "AI 排日程" else "AI Schedule",
                            icon = Icons.Rounded.AutoAwesome,
                        ) {
                            val imgs = attached
                            val txt = inputState.text.toString().trim()
                            attached = emptyList()
                            inputState.clearText()
                            state.handoffImagesToChat(imgs, txt)
                        }
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (openItems.isEmpty() && doneItems.isEmpty()) {
                item {
                    OneLineArt(
                        kind = "plane",
                        caption = if (zh) "随手记下想法、链接与截图" else "Catch thoughts, links and screenshots here",
                    )
                }
            }
            items(openItems, key = { it.id }) { item ->
                InboxCard(
                    item = item,
                    zh = zh,
                    expanded = expandedId == item.id,
                    onToggleExpand = { expandedId = if (expandedId == item.id) null else item.id },
                    onOpenUrl = { url -> runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } },
                    onToggleDone = { state.toggleInboxDone(item) },
                    onSummarize = { state.digestInboxItem(item.id) },
                    onPromote = { promoteTarget = item },
                    onDelete = { state.deleteInboxItem(item.id) },
                )
            }
            if (doneItems.isNotEmpty()) {
                item {
                    DashedRule(modifier = Modifier.padding(vertical = 8.dp))
                    GroupHeader(
                        label = if (zh) "已处理 (${doneItems.size})" else "Processed (${doneItems.size})",
                        dashColor = c.lineStrong,
                    )
                }
                items(doneItems, key = { it.id }) { item ->
                    InboxCard(
                        item = item,
                        zh = zh,
                        expanded = expandedId == item.id,
                        onToggleExpand = { expandedId = if (expandedId == item.id) null else item.id },
                        onOpenUrl = { url -> runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } },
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
        RisoDialog(
            title = if (zh) "转为待办" else "Promote to To-do",
            onDismiss = { promoteTarget = null },
            footer = {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    RisoActionBtn(if (zh) "取消" else "Cancel") { promoteTarget = null }
                    Spacer(Modifier.width(8.dp))
                    RisoActionBtn(if (zh) "确定" else "Promote", primary = true) {
                        state.promoteInboxItem(target.id, dueStr.trim().ifBlank { null })
                        promoteTarget = null
                    }
                }
            },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    TextParsers.parseInboxLine(target.text).title,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    color = c.text,
                    fontSize = 13.5.sp,
                )
                OutlinedTextField(
                    value = dueStr,
                    onValueChange = { dueStr = it },
                    label = { Text(if (zh) "截止日期 (留空为无日期)" else "Due date (blank = none)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun IconBox(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, onClick: () -> Unit) {
    val c = PcTheme.colors
    Box(
        modifier = Modifier
            .size(32.dp)
            .clip(CircleShape)
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = desc, tint = c.muted, modifier = Modifier.size(18.dp))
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
    val c = PcTheme.colors
    val parsed = remember(item.text) { TextParsers.parseInboxLine(item.text) }
    val digest = item.meta?.digest
    val isPending = digest == "pending"
    val isFailed = digest == "failed"
    val points = item.meta?.points.orEmpty()

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(OrganicCardShape)
            .background(if (expanded) c.hover else if (isPending) c.c3.copy(alpha = 0.14f) else Color.Transparent)
            .clickable { onToggleExpand() }
            .padding(horizontal = 8.dp, vertical = 7.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Box(modifier = Modifier.padding(top = 2.dp)) {
                InkTickBox(checked = item.done, onClick = onToggleDone)
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = parsed.title,
                    fontSize = 13.5.sp,
                    fontWeight = if (parsed.url != null) FontWeight.SemiBold else FontWeight.Normal,
                    color = when {
                        item.done -> c.muted
                        parsed.url != null -> c.accent
                        else -> c.text
                    },
                    textDecoration = if (item.done) TextDecoration.LineThrough else TextDecoration.None,
                )
                if (!parsed.gist.isNullOrBlank()) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = parsed.gist,
                        fontSize = 12.sp,
                        lineHeight = 16.sp,
                        color = c.muted,
                        maxLines = if (expanded) 8 else 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (isPending) {
                    Spacer(Modifier.height(4.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 1.8.dp, color = c.accent)
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (item.meta?.kind == "image") (if (zh) "识图总结中…" else "Summarizing image…")
                            else (if (zh) "阅读总结中…" else "Reading & summarizing…"),
                            fontSize = 11.sp,
                            color = c.muted,
                        )
                    }
                } else if (isFailed) {
                    Spacer(Modifier.height(4.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.clickable { onSummarize() },
                    ) {
                        Icon(Icons.Rounded.WarningAmber, contentDescription = null, tint = c.danger, modifier = Modifier.size(13.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = listOfNotNull(item.meta?.error, item.meta?.hint).joinToString(" · ")
                                .ifBlank { if (zh) "读取失败，点此重试" else "Failed, tap to retry" },
                            fontSize = 11.sp,
                            color = c.danger,
                        )
                    }
                }
            }
        }

        if (expanded) {
            if (points.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                DashedRule(modifier = Modifier.padding(start = 28.dp))
                Spacer(Modifier.height(6.dp))
                Text(
                    text = (if (zh) "要点" else "Key points").uppercase(),
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.5.sp,
                    color = c.muted,
                    modifier = Modifier.padding(start = 28.dp),
                )
                points.forEach { pt ->
                    Text(
                        text = "• $pt",
                        fontSize = 12.sp,
                        lineHeight = 17.sp,
                        color = c.text,
                        modifier = Modifier.padding(start = 28.dp, top = 2.dp),
                    )
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 26.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (parsed.url != null) {
                    SmallChipBtn(Icons.Rounded.OpenInNew, if (zh) "打开" else "Open", c.accent) { onOpenUrl(parsed.url) }
                }
                if (parsed.hasUrl && !isPending) {
                    SmallChipBtn(Icons.Rounded.AutoAwesome, if (zh) "总结" else "Digest", c.ink) { onSummarize() }
                }
                if (!item.done) {
                    SmallChipBtn(Icons.Rounded.TaskAlt, if (zh) "转待办" else "To-do", c.c4) { onPromote() }
                }
                Spacer(Modifier.weight(1f))
                Box(
                    modifier = Modifier.size(28.dp).clip(CircleShape).clickable { onDelete() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = c.danger, modifier = Modifier.size(17.dp))
                }
            }
        }
    }
}

@Composable
private fun SmallChipBtn(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, color: Color, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(color.copy(alpha = 0.12f))
            .clickable { onClick() }
            .padding(horizontal = 9.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(13.dp))
        Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = color)
    }
}
