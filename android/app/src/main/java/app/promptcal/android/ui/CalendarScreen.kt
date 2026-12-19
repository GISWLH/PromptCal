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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckBox
import androidx.compose.material.icons.rounded.CheckBoxOutlineBlank
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Today
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.CalEvent
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.TodoItem
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun CalendarScreen(state: AppState) {
    val zh = state.isZh
    val zone = remember(state.settings.timezone) { DateHelpers.zoneOrDefault(state.settings.timezone) }
    val today = remember(zone) { LocalDate.now(zone) }
    var currentMonth by remember { mutableStateOf(YearMonth.from(today)) }
    var selectedDate by remember { mutableStateOf(today) }
    var editingEvent by remember { mutableStateOf<CalEvent?>(null) }
    var showCreateDialog by remember { mutableStateOf(false) }

    val visibleCalIds = remember(state.calendars) {
        state.calendars.filter { it.visible }.map { it.id }.toSet()
    }
    val calMap = remember(state.calendars) { state.calendars.associateBy { it.id } }

    val dayEvents = remember(state.events, selectedDate, visibleCalIds, zone) {
        state.events.filter {
            (visibleCalIds.isEmpty() || it.calendarId in visibleCalIds) &&
                DateHelpers.eventCoversDate(it, selectedDate, zone)
        }.sortedWith(compareBy<CalEvent> { !it.allDay }.thenBy { it.start })
    }
    val dayTodos = remember(state.todos, selectedDate, zone) {
        state.todos.filter { DateHelpers.todoDate(it, zone) == selectedDate }
            .sortedBy { it.done }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Month header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { currentMonth = currentMonth.minusMonths(1) }) {
                    Icon(Icons.Rounded.ChevronLeft, contentDescription = "Prev")
                }
                Text(
                    text = if (zh) "${currentMonth.year}年 ${currentMonth.monthValue}月"
                    else currentMonth.format(DateTimeFormatter.ofPattern("MMMM yyyy")),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = {
                    currentMonth = YearMonth.from(today)
                    selectedDate = today
                }) {
                    Icon(Icons.Rounded.Today, contentDescription = "Today")
                }
                IconButton(onClick = { currentMonth = currentMonth.plusMonths(1) }) {
                    Icon(Icons.Rounded.ChevronRight, contentDescription = "Next")
                }
            }

            // Weekday labels (Mon–Sun)
            val weekdays = if (zh) listOf("一", "二", "三", "四", "五", "六", "日")
            else listOf("M", "T", "W", "T", "F", "S", "S")
            Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp)) {
                weekdays.forEach { d ->
                    Text(
                        text = d,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f).padding(vertical = 2.dp),
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    )
                }
            }

            // Month grid
            val firstOfMonth = currentMonth.atDay(1)
            val offset = firstOfMonth.dayOfWeek.value - 1 // Monday = 0
            val daysInMonth = currentMonth.lengthOfMonth()
            val totalCells = ((offset + daysInMonth + 6) / 7) * 7
            val rows = totalCells / 7

            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 2.dp)) {
                for (r in 0 until rows) {
                    Row(modifier = Modifier.fillMaxWidth()) {
                        for (c in 0 until 7) {
                            val idx = r * 7 + c - offset + 1
                            if (idx !in 1..daysInMonth) {
                                Spacer(modifier = Modifier.weight(1f).height(42.dp))
                            } else {
                                val date = currentMonth.atDay(idx)
                                val isSel = date == selectedDate
                                val isToday = date == today
                                val hasEv = state.events.any {
                                    (visibleCalIds.isEmpty() || it.calendarId in visibleCalIds) &&
                                        DateHelpers.eventCoversDate(it, date, zone)
                                }
                                val hasTodo = state.todos.any { DateHelpers.todoDate(it, zone) == date }
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(42.dp)
                                        .padding(2.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(
                                            when {
                                                isSel -> MaterialTheme.colorScheme.primary
                                                isToday -> MaterialTheme.colorScheme.primaryContainer
                                                else -> Color.Transparent
                                            },
                                        )
                                        .clickable { selectedDate = date },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        Text(
                                            text = "$idx",
                                            style = MaterialTheme.typography.bodySmall,
                                            fontWeight = if (isToday || isSel) FontWeight.Bold else FontWeight.Normal,
                                            color = when {
                                                isSel -> MaterialTheme.colorScheme.onPrimary
                                                isToday -> MaterialTheme.colorScheme.onPrimaryContainer
                                                else -> MaterialTheme.colorScheme.onBackground
                                            },
                                        )
                                        if (hasEv || hasTodo) {
                                            Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                                                if (hasEv) {
                                                    Box(
                                                        Modifier
                                                            .size(4.dp)
                                                            .clip(CircleShape)
                                                            .background(if (isSel) MaterialTheme.colorScheme.onPrimary else RisoBlue),
                                                    )
                                                }
                                                if (hasTodo) {
                                                    Box(
                                                        Modifier
                                                            .size(4.dp)
                                                            .clip(CircleShape)
                                                            .background(if (isSel) MaterialTheme.colorScheme.onPrimary else RisoTeal),
                                                    )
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

            HorizontalDivider(modifier = Modifier.padding(top = 4.dp))

            // Selected day agenda
            Text(
                text = if (zh) "${selectedDate.monthValue}月${selectedDate.dayOfMonth}日"
                else selectedDate.format(DateTimeFormatter.ofPattern("EEE, MMM d")),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )

            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 84.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (dayEvents.isEmpty() && dayTodos.isEmpty()) {
                    item {
                        Text(
                            text = if (zh) "当天暂无日程或待办" else "No events or to-dos on this day",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(vertical = 20.dp),
                        )
                    }
                }
                items(dayEvents, key = { "ev_${it.id}" }) { ev ->
                    val cal = calMap[ev.calendarId]
                    val accent = parseHexColor(ev.color ?: cal?.color)
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surface,
                        tonalElevation = 1.dp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                            .clickable { if (cal?.readonly != true) editingEvent = ev },
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .width(4.dp)
                                    .height(36.dp)
                                    .clip(RoundedCornerShape(2.dp))
                                    .background(accent),
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = ev.title,
                                    style = MaterialTheme.typography.bodyLarge,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = DateHelpers.formatEventTime(ev, zone, zh) +
                                        (if (cal != null) " · ${cal.name}" else ""),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                if (ev.location.isNotBlank()) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            Icons.Rounded.LocationOn,
                                            contentDescription = null,
                                            modifier = Modifier.size(13.dp),
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        Spacer(Modifier.width(2.dp))
                                        Text(
                                            text = ev.location,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                items(dayTodos, key = { "td_${it.id}" }) { td ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { state.toggleTodo(td) },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = if (td.done) Icons.Rounded.CheckBox else Icons.Rounded.CheckBoxOutlineBlank,
                                contentDescription = null,
                                tint = if (td.done) RisoTeal else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = td.title,
                                    style = MaterialTheme.typography.bodyMedium,
                                    textDecoration = if (td.done) TextDecoration.LineThrough else TextDecoration.None,
                                    color = if (td.done) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                                )
                                if (td.notes.isNotBlank()) {
                                    Text(
                                        text = td.notes,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Text(
                                text = if (zh) "待办" else "To-do",
                                style = MaterialTheme.typography.labelSmall,
                                color = RisoTeal,
                            )
                        }
                    }
                }
            }
        }

        FloatingActionButton(
            onClick = { showCreateDialog = true },
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
            modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
        ) {
            Icon(Icons.Rounded.Add, contentDescription = if (zh) "新建日程" else "New Event")
        }
    }

    if (showCreateDialog) {
        EventEditorDialog(
            zh = zh,
            zone = zone,
            initialDate = selectedDate,
            existing = null,
            onDismiss = { showCreateDialog = false },
            onSave = { title, start, end, allDay, location, desc ->
                val defCal = state.calendars.firstOrNull { it.isDefault }?.id
                state.saveEvent(null, title, start, end, allDay, defCal, location, desc)
                showCreateDialog = false
            },
            onDelete = null,
        )
    }

    editingEvent?.let { ev ->
        EventEditorDialog(
            zh = zh,
            zone = zone,
            initialDate = selectedDate,
            existing = ev,
            onDismiss = { editingEvent = null },
            onSave = { title, start, end, allDay, location, desc ->
                state.saveEvent(ev.id, title, start, end, allDay, ev.calendarId, location, desc)
                editingEvent = null
            },
            onDelete = {
                state.deleteEvent(ev.id)
                editingEvent = null
            },
        )
    }
}

@Composable
private fun EventEditorDialog(
    zh: Boolean,
    zone: ZoneId,
    initialDate: LocalDate,
    existing: CalEvent?,
    onDismiss: () -> Unit,
    onSave: (title: String, start: String, end: String?, allDay: Boolean, location: String, desc: String) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val defaultStartDate = existing?.let {
        if (it.allDay) it.start.take(10)
        else try { Instant.parse(it.start).atZone(zone).toLocalDate().toString() } catch (_: Exception) { initialDate.toString() }
    } ?: initialDate.toString()

    val defaultStartTime = existing?.takeIf { !it.allDay }?.let {
        try { Instant.parse(it.start).atZone(zone).format(DateTimeFormatter.ofPattern("HH:mm")) } catch (_: Exception) { "09:00" }
    } ?: "09:00"

    val defaultEndTime = existing?.takeIf { !it.allDay }?.let {
        try { Instant.parse(it.end).atZone(zone).format(DateTimeFormatter.ofPattern("HH:mm")) } catch (_: Exception) { "10:00" }
    } ?: "10:00"

    var title by remember { mutableStateOf(existing?.title ?: "") }
    var dateStr by remember { mutableStateOf(defaultStartDate) }
    var allDay by remember { mutableStateOf(existing?.allDay ?: false) }
    var startTime by remember { mutableStateOf(defaultStartTime) }
    var endTime by remember { mutableStateOf(defaultEndTime) }
    var location by remember { mutableStateOf(existing?.location ?: "") }
    var desc by remember { mutableStateOf(existing?.description ?: "") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = if (existing == null) (if (zh) "新建日程" else "New Event") else (if (zh) "编辑日程" else "Edit Event"),
                    modifier = Modifier.weight(1f),
                )
                if (onDelete != null) {
                    IconButton(onClick = onDelete) {
                        Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error)
                    }
                }
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text(if (zh) "标题" else "Title") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = dateStr,
                    onValueChange = { dateStr = it },
                    label = { Text(if (zh) "日期 (YYYY-MM-DD)" else "Date (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = allDay, onCheckedChange = { allDay = it })
                    Text(if (zh) "全天事件" else "All-day")
                }
                if (!allDay) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = startTime,
                            onValueChange = { startTime = it },
                            label = { Text(if (zh) "开始" else "Start") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = endTime,
                            onValueChange = { endTime = it },
                            label = { Text(if (zh) "结束" else "End") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                OutlinedTextField(
                    value = location,
                    onValueChange = { location = it },
                    label = { Text(if (zh) "地点" else "Location") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = desc,
                    onValueChange = { desc = it },
                    label = { Text(if (zh) "备注" else "Notes") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val cleanTitle = title.trim().ifEmpty { if (zh) "（无标题）" else "(untitled)" }
                    val d = dateStr.trim().ifEmpty { initialDate.toString() }
                    val s = if (allDay) d else "${d}T${startTime.trim()}"
                    val e = if (allDay) null else "${d}T${endTime.trim()}"
                    onSave(cleanTitle, s, e, allDay, location.trim(), desc.trim())
                },
            ) {
                Text(if (zh) "保存" else "Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(if (zh) "取消" else "Cancel")
            }
        },
    )
}
