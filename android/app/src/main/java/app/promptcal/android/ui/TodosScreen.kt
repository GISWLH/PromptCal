package app.promptcal.android.ui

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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowRight
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.TodoItem
import kotlinx.coroutines.launch
import java.time.LocalDate

@Composable
fun TodosScreen(state: AppState) {
    val c = PcTheme.colors
    val zh = state.isZh
    val scope = rememberCoroutineScope()
    val zone = remember(state.settings.timezone) { DateHelpers.zoneOrDefault(state.settings.timezone) }
    val today = remember(zone) { LocalDate.now(zone) }

    var draft by remember { mutableStateOf("") }
    var quickDueMode by remember { mutableStateOf("today") }
    var editingTodo by remember { mutableStateOf<TodoItem?>(null) }
    var calsOpen by remember { mutableStateOf(false) }

    val openTodos = remember(state.todos) { state.todos.filter { !it.done } }
    val doneTodos = remember(state.todos) { state.todos.filter { it.done } }

    val overdue = remember(openTodos, today, zone) {
        openTodos.filter { DateHelpers.todoDate(it, zone)?.isBefore(today) == true }
    }
    val todayList = remember(openTodos, today, zone) {
        openTodos.filter { DateHelpers.todoDate(it, zone) == today }.sortedByDescending { it.priority }
    }
    val upcoming = remember(openTodos, today, zone) {
        openTodos.filter { DateHelpers.todoDate(it, zone)?.isAfter(today) == true }
    }
    val noDate = remember(openTodos, zone) {
        openTodos.filter { DateHelpers.todoDate(it, zone) == null }.sortedWith(compareByDescending<TodoItem> { it.priority }.thenBy { it.sort })
    }

    fun submitQuick() {
        if (draft.isBlank()) return
        val due = when (quickDueMode) {
            "today" -> today.toString()
            "tomorrow" -> today.plusDays(1).toString()
            else -> null
        }
        state.createTodo(draft, due)
        draft = ""
    }

    Column(modifier = Modifier.fillMaxSize()) {
        EditorialTopBar(
            bigText = if (zh) "To-do" else "To-do",
            topCaption = if (zh) "待办" else "Tasks",
            bottomCaption = if (zh) "带日期自动同步 Google" else "DATED SYNCS GOOGLE",
            badgeCount = openTodos.size,
            online = state.online,
            syncing = state.googleState.syncing || state.syncingNow,
            hasError = state.googleState.lastError != null,
            onSyncClick = {
                if (!state.online || !state.googleState.connected || state.googleState.lastError != null) state.selectedTab = 4
                else state.triggerGoogleSync()
            },
            onRefreshClick = { scope.launch { state.refreshAll() } },
        )

        // Dashed-underline add input + Riso segmented due picker
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(modifier = Modifier.weight(1f).padding(vertical = 8.dp)) {
                    if (draft.isEmpty()) {
                        Text(
                            text = if (zh) "+ 添加待办，回车保存" else "+ Add a to-do, press Enter",
                            color = c.muted,
                            fontSize = 13.5.sp,
                        )
                    }
                    BasicTextField(
                        value = draft,
                        onValueChange = { draft = it },
                        singleLine = true,
                        textStyle = TextStyle(color = c.text, fontSize = 13.5.sp),
                        cursorBrush = SolidColor(c.accent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { submitQuick() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(if (draft.isNotBlank()) c.ink else c.field)
                        .clickable { submitQuick() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Rounded.Add,
                        contentDescription = "Add",
                        tint = if (draft.isNotBlank()) c.paper else c.muted,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
            DashedRule()
            Spacer(Modifier.height(8.dp))
            RisoSegmentedBar(
                options = listOf(
                    "today" to (if (zh) "今天" else "Today"),
                    "tomorrow" to (if (zh) "明天" else "Tomorrow"),
                    "none" to (if (zh) "无日期" else "No date"),
                ),
                selected = quickDueMode,
                onSelect = { quickDueMode = it },
            )
        }

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 18.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            if (openTodos.isEmpty() && doneTodos.isEmpty()) {
                item {
                    OneLineArt(
                        kind = "cup",
                        caption = if (zh) "全部完成，喘口气吧。" else "All clear. Breathe.",
                    )
                }
            }
            if (overdue.isNotEmpty()) {
                item { GroupHeader(if (zh) "已逾期" else "Overdue", dashColor = c.danger, textColor = c.danger) }
                items(overdue, key = { "ov_${it.id}" }) { td ->
                    TodoRowCard(td, DateHelpers.formatTodoTime(td, zone, zh), isOverdue = true, isToday = false, { state.toggleTodo(td) }) { editingTodo = td }
                }
            }
            if (todayList.isNotEmpty()) {
                item { GroupHeader(if (zh) "今天" else "Today", dashColor = c.c1) }
                items(todayList, key = { "td_${it.id}" }) { td ->
                    TodoRowCard(td, DateHelpers.formatTodoTime(td, zone, zh), isOverdue = false, isToday = true, { state.toggleTodo(td) }) { editingTodo = td }
                }
            }
            if (upcoming.isNotEmpty()) {
                item { GroupHeader(if (zh) "即将到来" else "Upcoming", dashColor = c.c3) }
                items(upcoming, key = { "up_${it.id}" }) { td ->
                    TodoRowCard(td, DateHelpers.formatTodoTime(td, zone, zh), isOverdue = false, isToday = false, { state.toggleTodo(td) }) { editingTodo = td }
                }
            }
            if (noDate.isNotEmpty()) {
                item { GroupHeader(if (zh) "无日期" else "No date", dashColor = c.c3) }
                items(noDate, key = { "nd_${it.id}" }) { td ->
                    TodoRowCard(td, DateHelpers.formatTodoTime(td, zone, zh), isOverdue = false, isToday = false, { state.toggleTodo(td) }) { editingTodo = td }
                }
            }
            if (doneTodos.isNotEmpty()) {
                item { GroupHeader(if (zh) "已完成 (${doneTodos.size})" else "Completed (${doneTodos.size})", dashColor = c.lineStrong) }
                items(doneTodos, key = { "dn_${it.id}" }) { td ->
                    TodoRowCard(td, DateHelpers.formatTodoTime(td, zone, zh), isOverdue = false, isToday = false, { state.toggleTodo(td) }) { editingTodo = td }
                }
            }

            // Collapsible Calendars visibility toggles matching desktop sidebar.ts
            if (state.calendars.isNotEmpty()) {
                item {
                    Spacer(Modifier.height(10.dp))
                    DashedRule()
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { calsOpen = !calsOpen }
                            .padding(vertical = 8.dp, horizontal = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = (if (zh) "日历" else "Calendars").uppercase(),
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.6.sp,
                            color = c.muted,
                            modifier = Modifier.weight(1f),
                        )
                        Icon(
                            if (calsOpen) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowRight,
                            contentDescription = null,
                            tint = c.muted,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    if (calsOpen) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            state.calendars.forEach { cal ->
                                val colr = parseHexColor(cal.color, c.c1)
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable { state.toggleCalendarVisibility(cal.id, !cal.visible) }
                                        .padding(horizontal = 4.dp, vertical = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Checkbox(
                                        checked = cal.visible,
                                        onCheckedChange = { state.toggleCalendarVisibility(cal.id, it) },
                                        colors = CheckboxDefaults.colors(checkedColor = colr),
                                    )
                                    Box(Modifier.size(8.dp).clip(CircleShape).background(colr))
                                    Spacer(Modifier.width(8.dp))
                                    Text(cal.name, fontSize = 13.sp, color = c.text, modifier = Modifier.weight(1f))
                                    if (cal.readonly) {
                                        Text(if (zh) "只读" else "read-only", fontSize = 10.sp, color = c.muted)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    editingTodo?.let { td ->
        var title by remember { mutableStateOf(td.title) }
        var due by remember { mutableStateOf(td.due?.take(10) ?: "") }
        var notes by remember { mutableStateOf(td.notes) }
        var priority by remember { mutableIntStateOf(td.priority) }

        RisoDialog(
            title = if (zh) "编辑待办" else "Edit To-do",
            onDismiss = { editingTodo = null },
            footer = {
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(
                        onClick = {
                            state.deleteTodo(td.id)
                            editingTodo = null
                        },
                        modifier = Modifier.size(34.dp),
                    ) {
                        Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = c.danger)
                    }
                    Spacer(Modifier.weight(1f))
                    RisoActionBtn(if (zh) "取消" else "Cancel") { editingTodo = null }
                    Spacer(Modifier.width(8.dp))
                    RisoActionBtn(if (zh) "保存" else "Save", primary = true) {
                        val d = due.trim()
                        state.updateTodo(
                            id = td.id,
                            title = title.trim().ifEmpty { td.title },
                            notes = notes.trim(),
                            due = d.ifBlank { null },
                            clearDue = d.isBlank(),
                            priority = priority,
                        )
                        editingTodo = null
                    }
                }
            },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text(if (zh) "标题" else "Title") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = due,
                    onValueChange = { due = it },
                    label = { Text(if (zh) "截止日期 (YYYY-MM-DD，留空清除)" else "Due (YYYY-MM-DD, blank clears)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text(if (zh) "备注" else "Notes") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    listOf(
                        0 to (if (zh) "无" else "None"),
                        1 to "P1",
                        2 to "P2",
                        3 to "P3",
                    ).forEach { (p, lbl) ->
                        val pCol = when (p) {
                            1 -> c.p1
                            2 -> c.p2
                            3 -> c.p3
                            else -> c.muted
                        }
                        val sel = priority == p
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (p == 0) c.field else pCol.copy(alpha = 0.16f))
                                .border(if (sel) 1.6.dp else 0.dp, if (sel) c.inkLine else Color.Transparent, RoundedCornerShape(8.dp))
                                .clickable { priority = p }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(lbl, fontSize = 12.sp, fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium, color = c.text)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TodoRowCard(
    td: TodoItem,
    dueLabel: String,
    isOverdue: Boolean,
    isToday: Boolean,
    onToggle: () -> Unit,
    onClick: () -> Unit,
) {
    val c = PcTheme.colors
    val prioColor = when (td.priority) {
        3 -> c.p3
        2 -> c.p2
        1 -> c.p1
        else -> Color.Transparent
    }
    val shape = RoundedCornerShape(topStart = 10.dp, topEnd = 6.dp, bottomEnd = 11.dp, bottomStart = 7.dp)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(
                when {
                    td.done -> Color.Transparent
                    td.priority > 0 -> prioColor.copy(alpha = if (c.dark) 0.16f else 0.12f)
                    else -> Color.Transparent
                },
            )
            .clickable { onClick() },
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.Top,
        ) {
            if (td.priority > 0 && !td.done) {
                Box(
                    modifier = Modifier
                        .width(3.dp)
                        .height(22.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(prioColor),
                )
                Spacer(Modifier.width(7.dp))
            }
            Box(modifier = Modifier.padding(top = 1.dp)) {
                InkTickBox(
                    checked = td.done,
                    borderColor = if (td.priority > 0) prioColor else c.muted,
                    onClick = onToggle,
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = td.title,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Medium,
                    textDecoration = if (td.done) TextDecoration.LineThrough else TextDecoration.None,
                    color = if (td.done) c.muted else c.text,
                )
                if (td.notes.isNotBlank()) {
                    Text(
                        text = td.notes,
                        fontSize = 11.5.sp,
                        color = c.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Spacer(Modifier.width(8.dp))
            Text(
                text = dueLabel,
                fontSize = 11.sp,
                fontWeight = if (isToday) FontWeight.SemiBold else FontWeight.Normal,
                color = when {
                    isOverdue -> c.danger
                    isToday -> c.accent
                    else -> c.muted
                },
            )
        }
    }
}
