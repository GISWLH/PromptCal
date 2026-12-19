package app.promptcal.android.ui

import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.CalEvent
import app.promptcal.android.data.CalendarInfo
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.TodoItem
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.IsoFields
import java.time.temporal.TemporalAdjusters
import java.util.Locale

@Composable
fun CalendarScreen(state: AppState) {
    val c = PcTheme.colors
    val zh = state.isZh
    val scope = rememberCoroutineScope()
    val locale = if (zh) Locale.SIMPLIFIED_CHINESE else Locale.US
    val zone = remember(state.settings.timezone) { DateHelpers.zoneOrDefault(state.settings.timezone) }
    val today = remember(zone) { LocalDate.now(zone) }
    var currentMonth by remember { mutableStateOf(YearMonth.from(today)) }
    var selectedDate by remember { mutableStateOf(today) }
    var editingEvent by remember { mutableStateOf<CalEvent?>(null) }
    var showCreateDialog by remember { mutableStateOf(false) }

    val view = state.calView
    val visibleCalIds = remember(state.calendars) {
        state.calendars.filter { it.visible }.map { it.id }.toSet()
    }
    val calMap = remember(state.calendars) { state.calendars.associateBy { it.id } }

    fun eventsOn(date: LocalDate): List<CalEvent> = state.events.filter {
        (visibleCalIds.isEmpty() || it.calendarId in visibleCalIds) &&
            DateHelpers.eventCoversDate(it, date, zone)
    }.sortedWith(compareBy<CalEvent> { !it.allDay }.thenBy { it.start })

    fun todosOn(date: LocalDate): List<TodoItem> = state.todos
        .filter { DateHelpers.todoDate(it, zone) == date }
        .sortedWith(compareBy<TodoItem> { it.done }.thenByDescending { it.priority })

    val nowLabel = remember(state.events, today, zone) {
        val nowInst = Instant.now()
        val upcoming = eventsOn(today).firstOrNull { !it.allDay && runCatching { Instant.parse(it.end).isAfter(nowInst) }.getOrDefault(false) }
        if (upcoming != null) {
            runCatching {
                Instant.parse(upcoming.start).atZone(zone).format(DateTimeFormatter.ofPattern("HH:mm"))
            }.getOrDefault("")
        } else ""
    }

    // Editorial title matching desktop renderTitle()
    val (bigText, topCaption, bottomCaption) = when (view) {
        "week" -> {
            val mon = selectedDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            val sun = mon.plusDays(6)
            val wk = mon.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR)
            val top = if (mon.month == sun.month) {
                mon.format(DateTimeFormatter.ofPattern("MMMM", locale))
            } else {
                "${mon.format(DateTimeFormatter.ofPattern("MMM", locale))} – ${sun.format(DateTimeFormatter.ofPattern("MMM", locale))}"
            }
            val bot = if (zh) "${mon.dayOfMonth}–${sun.dayOfMonth}日 · ${sun.year}" else "${mon.dayOfMonth} – ${sun.dayOfMonth}, ${sun.year}"
            Triple("W$wk", top, bot)
        }
        "day" -> {
            val top = selectedDate.format(DateTimeFormatter.ofPattern("EEEE", locale))
            val bot = selectedDate.format(DateTimeFormatter.ofPattern(if (zh) "yyyy年M月" else "MMM yyyy", locale))
            Triple(String.format(Locale.US, "%02d", selectedDate.dayOfMonth), top, bot)
        }
        "agenda" -> {
            val top = if (zh) "日程清单" else "Agenda"
            val bot = currentMonth.format(DateTimeFormatter.ofPattern(if (zh) "yyyy年M月" else "MMMM yyyy", locale))
            Triple(String.format(Locale.US, "%02d", currentMonth.monthValue), top, bot)
        }
        else -> {
            val top = currentMonth.format(DateTimeFormatter.ofPattern("MMMM", locale))
            val bot = "${currentMonth.year}"
            Triple(String.format(Locale.US, "%02d", currentMonth.monthValue), top, bot)
        }
    }

    fun stepDate(dir: Int) {
        when (view) {
            "week" -> {
                selectedDate = selectedDate.plusWeeks(dir.toLong())
                currentMonth = YearMonth.from(selectedDate)
            }
            "day" -> {
                selectedDate = selectedDate.plusDays(dir.toLong())
                currentMonth = YearMonth.from(selectedDate)
            }
            else -> {
                currentMonth = currentMonth.plusMonths(dir.toLong())
                selectedDate = currentMonth.atDay(1)
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            EditorialTopBar(
                bigText = bigText,
                topCaption = topCaption,
                bottomCaption = bottomCaption,
                nowLabel = nowLabel,
                online = state.online,
                syncing = state.googleState.syncing || state.syncingNow,
                hasError = state.googleState.lastError != null,
                onSyncClick = {
                    if (!state.online || !state.googleState.connected || state.googleState.lastError != null) {
                        state.selectedTab = 4
                    } else {
                        state.triggerGoogleSync()
                    }
                },
                onRefreshClick = { scope.launch { state.refreshAll() } },
            )

            // Controls bar: < TODAY > + Month | Week | Day | Agenda
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RoundIconBtn(Icons.Rounded.ChevronLeft, "Prev") { stepDate(-1) }
                Spacer(Modifier.width(5.dp))
                TodayStamp(if (zh) "今天" else "Today") {
                    currentMonth = YearMonth.from(today)
                    selectedDate = today
                }
                Spacer(Modifier.width(5.dp))
                RoundIconBtn(Icons.Rounded.ChevronRight, "Next") { stepDate(1) }
                Spacer(Modifier.weight(1f))
                RisoSegmentedBar(
                    options = listOf(
                        "month" to (if (zh) "月" else "Mo"),
                        "week" to (if (zh) "周" else "Wk"),
                        "day" to (if (zh) "日" else "Day"),
                        "agenda" to (if (zh) "日程" else "List"),
                    ),
                    selected = view,
                    onSelect = { state.updateCalView(it) },
                )
            }

            Spacer(Modifier.height(4.dp))

            when (view) {
                "week" -> WeekView(
                    selectedDate = selectedDate,
                    today = today,
                    zh = zh,
                    zone = zone,
                    calMap = calMap,
                    eventsOn = ::eventsOn,
                    todosOn = ::todosOn,
                    onSelectDate = { selectedDate = it; currentMonth = YearMonth.from(it) },
                    onEditEvent = { editingEvent = it },
                    onToggleTodo = { state.toggleTodo(it) },
                )
                "day" -> DayView(
                    selectedDate = selectedDate,
                    today = today,
                    zh = zh,
                    zone = zone,
                    calMap = calMap,
                    events = eventsOn(selectedDate),
                    todos = todosOn(selectedDate),
                    onEditEvent = { editingEvent = it },
                    onToggleTodo = { state.toggleTodo(it) },
                )
                "agenda" -> AgendaView(
                    startDate = today.minusDays(1),
                    zh = zh,
                    zone = zone,
                    locale = locale,
                    today = today,
                    calMap = calMap,
                    eventsOn = ::eventsOn,
                    todosOn = ::todosOn,
                    onEditEvent = { editingEvent = it },
                    onToggleTodo = { state.toggleTodo(it) },
                )
                else -> MonthView(
                    currentMonth = currentMonth,
                    selectedDate = selectedDate,
                    today = today,
                    zh = zh,
                    zone = zone,
                    locale = locale,
                    calMap = calMap,
                    eventsOn = ::eventsOn,
                    todosOn = ::todosOn,
                    onSelectDate = { selectedDate = it },
                    onEditEvent = { editingEvent = it },
                    onToggleTodo = { state.toggleTodo(it) },
                )
            }
        }

        // Riso "+" stamp button
        val fabShape = RoundedCornerShape(topStart = 14.dp, topEnd = 17.dp, bottomEnd = 13.dp, bottomStart = 18.dp)
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 18.dp, bottom = 10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .offset(x = 3.dp, y = 3.dp)
                    .clip(fabShape)
                    .background(c.c2),
            )
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(fabShape)
                    .background(c.ink)
                    .border(1.4.dp, c.inkLine, fabShape)
                    .clickable { showCreateDialog = true },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Add, contentDescription = "New Event", tint = c.paper, modifier = Modifier.size(24.dp))
            }
        }
    }

    if (showCreateDialog) {
        EventEditorDialog(
            zh = zh,
            zone = zone,
            initialDate = selectedDate,
            existing = null,
            onDismiss = { showCreateDialog = false },
            onSave = { title, start, end, allDay, location, desc, color, _ ->
                val defCal = state.calendars.firstOrNull { it.isDefault }?.id
                state.saveEvent(null, title, start, end, allDay, defCal, location, desc, color, false)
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
            onSave = { title, start, end, allDay, location, desc, color, clearColor ->
                state.saveEvent(ev.id, title, start, end, allDay, ev.calendarId, location, desc, color, clearColor)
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
private fun MonthView(
    currentMonth: YearMonth,
    selectedDate: LocalDate,
    today: LocalDate,
    zh: Boolean,
    zone: ZoneId,
    locale: Locale,
    calMap: Map<String, CalendarInfo>,
    eventsOn: (LocalDate) -> List<CalEvent>,
    todosOn: (LocalDate) -> List<TodoItem>,
    onSelectDate: (LocalDate) -> Unit,
    onEditEvent: (CalEvent) -> Unit,
    onToggleTodo: (TodoItem) -> Unit,
) {
    val c = PcTheme.colors
    val weekdays = if (zh) listOf("一", "二", "三", "四", "五", "六", "日")
    else listOf("MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN")

    Column(modifier = Modifier.fillMaxSize()) {
        Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 2.dp)) {
            weekdays.forEachIndexed { idx, d ->
                val weekend = idx >= 5
                Text(
                    text = d,
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.4.sp,
                    color = if (weekend) c.c2.copy(alpha = 0.78f) else c.muted,
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.Center,
                )
            }
        }

        val firstOfMonth = currentMonth.atDay(1)
        val offset = firstOfMonth.dayOfWeek.value - 1
        val daysInMonth = currentMonth.lengthOfMonth()
        val rows = ((offset + daysInMonth + 6) / 7)

        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp)) {
            for (r in 0 until rows) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    for (col in 0 until 7) {
                        val idx = r * 7 + col - offset + 1
                        if (idx !in 1..daysInMonth) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(50.dp)
                                    .border(0.4.dp, c.grid.copy(alpha = 0.5f)),
                            )
                        } else {
                            val date = currentMonth.atDay(idx)
                            val isSel = date == selectedDate
                            val isToday = date == today
                            val isWeekend = col >= 5
                            val evs = eventsOn(date)
                            val tds = todosOn(date)
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(50.dp)
                                    .background(
                                        when {
                                            isToday -> c.c3.copy(alpha = if (c.dark) 0.14f else 0.18f)
                                            isSel -> c.c1.copy(alpha = if (c.dark) 0.16f else 0.10f)
                                            else -> Color.Transparent
                                        },
                                    )
                                    .border(
                                        width = if (isSel) 1.2.dp else 0.4.dp,
                                        color = if (isSel) c.accent else c.grid,
                                    )
                                    .clickable { onSelectDate(date) }
                                    .padding(horizontal = 2.dp, vertical = 2.dp),
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxSize(),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    if (isToday) {
                                        PenCircleBadge(
                                            text = "$idx",
                                            textColor = c.accent,
                                            circleColor = c.accent,
                                            fontSize = 14f,
                                            modifier = Modifier.size(22.dp),
                                        )
                                    } else {
                                        Text(
                                            text = "$idx",
                                            fontFamily = InstrumentSerif,
                                            fontSize = 15.sp,
                                            lineHeight = 16.sp,
                                            color = if (isWeekend) c.c2.copy(alpha = 0.8f) else c.text,
                                        )
                                    }
                                    Spacer(Modifier.height(1.dp))
                                    // Up to 2 miniature Riso bars per cell
                                    val chips = evs.take(2)
                                    chips.forEach { ev ->
                                        val colr = parseHexColor(ev.color ?: calMap[ev.calendarId]?.color, c.c1)
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 1.dp, vertical = 0.5.dp)
                                                .height(5.dp)
                                                .clip(RoundedCornerShape(2.dp))
                                                .background(colr.copy(alpha = 0.78f)),
                                        )
                                    }
                                    val extra = (evs.size - 2).coerceAtLeast(0) + tds.size
                                    if (extra > 0 && chips.size < 2 && tds.isNotEmpty()) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                            tds.take(3).forEach {
                                                Box(
                                                    Modifier
                                                        .size(4.dp)
                                                        .clip(CircleShape)
                                                        .background(if (it.done) c.muted.copy(alpha = 0.4f) else c.c4),
                                                )
                                            }
                                        }
                                    } else if (evs.size > 2) {
                                        Text("+${evs.size - 2}", fontSize = 8.sp, lineHeight = 8.sp, color = c.accent, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        DashedRule(modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp))

        DayAgendaList(
            date = selectedDate,
            zh = zh,
            zone = zone,
            locale = locale,
            events = eventsOn(selectedDate),
            todos = todosOn(selectedDate),
            calMap = calMap,
            onEditEvent = onEditEvent,
            onToggleTodo = onToggleTodo,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun WeekView(
    selectedDate: LocalDate,
    today: LocalDate,
    zh: Boolean,
    zone: ZoneId,
    calMap: Map<String, CalendarInfo>,
    eventsOn: (LocalDate) -> List<CalEvent>,
    todosOn: (LocalDate) -> List<TodoItem>,
    onSelectDate: (LocalDate) -> Unit,
    onEditEvent: (CalEvent) -> Unit,
    onToggleTodo: (TodoItem) -> Unit,
) {
    val c = PcTheme.colors
    val mon = selectedDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    val days = (0..6).map { mon.plusDays(it.toLong()) }
    val wds = if (zh) listOf("一", "二", "三", "四", "五", "六", "日") else listOf("M", "T", "W", "T", "F", "S", "S")

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            days.forEachIndexed { idx, d ->
                val isToday = d == today
                val isSel = d == selectedDate
                val count = eventsOn(d).size + todosOn(d).size
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(OrganicCardShape)
                        .background(
                            when {
                                isSel -> c.c3.copy(alpha = if (c.dark) 0.25f else 0.42f)
                                isToday -> c.c3.copy(alpha = 0.14f)
                                else -> Color.Transparent
                            },
                        )
                        .border(if (isSel) 1.2.dp else 0.dp, if (isSel) c.inkLine else Color.Transparent, OrganicCardShape)
                        .clickable { onSelectDate(d) }
                        .padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = wds[idx],
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (idx >= 5) c.c2 else c.muted,
                    )
                    Spacer(Modifier.height(2.dp))
                    if (isToday) {
                        PenCircleBadge(text = "${d.dayOfMonth}", fontSize = 17f, modifier = Modifier.size(28.dp))
                    } else {
                        Text(
                            text = "${d.dayOfMonth}",
                            fontFamily = InstrumentSerif,
                            fontSize = 19.sp,
                            color = c.text,
                        )
                    }
                    if (count > 0) {
                        Box(Modifier.size(5.dp).clip(CircleShape).background(c.c1))
                    }
                }
            }
        }
        DashedRule(modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp))

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 72.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            days.forEach { day ->
                val evs = eventsOn(day)
                val tds = todosOn(day)
                if (evs.isNotEmpty() || tds.isNotEmpty() || day == selectedDate) {
                    item(key = "hdr_$day") {
                        val dayLabel = if (zh) "${day.monthValue}月${day.dayOfMonth}日 · ${day.dayOfWeek.value.let { listOf("周一","周二","周三","周四","周五","周六","周日")[it-1] }}"
                        else day.format(DateTimeFormatter.ofPattern("EEE, MMM d"))
                        GroupHeader(
                            label = if (day == today) "$dayLabel · ${if (zh) "今天" else "TODAY"}" else dayLabel,
                            dashColor = if (day == today) c.c1 else c.c3,
                            textColor = if (day == today) c.accent else c.muted,
                        )
                    }
                    items(evs, key = { "w_ev_${day}_${it.id}" }) { ev ->
                        EventRow(ev, calMap[ev.calendarId], zone, zh) {
                            if (calMap[ev.calendarId]?.readonly != true) onEditEvent(ev)
                        }
                    }
                    items(tds, key = { "w_td_${day}_${it.id}" }) { td ->
                        DatedTodoRow(td, zh) { onToggleTodo(td) }
                    }
                }
            }
        }
    }
}

@Composable
private fun DayView(
    selectedDate: LocalDate,
    today: LocalDate,
    zh: Boolean,
    zone: ZoneId,
    calMap: Map<String, CalendarInfo>,
    events: List<CalEvent>,
    todos: List<TodoItem>,
    onEditEvent: (CalEvent) -> Unit,
    onToggleTodo: (TodoItem) -> Unit,
) {
    val c = PcTheme.colors
    val allDayEvents = events.filter { it.allDay }
    val timedEvents = events.filter { !it.allDay }
    val nowTime = LocalTime.now(zone)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 76.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (allDayEvents.isNotEmpty() || todos.isNotEmpty()) {
            item {
                GroupHeader(if (zh) "全天与待办" else "All-day & To-dos", dashColor = c.c4)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    allDayEvents.forEach { ev ->
                        EventRow(ev, calMap[ev.calendarId], zone, zh) {
                            if (calMap[ev.calendarId]?.readonly != true) onEditEvent(ev)
                        }
                    }
                    todos.forEach { td -> DatedTodoRow(td, zh) { onToggleTodo(td) } }
                }
                Spacer(Modifier.height(6.dp))
                DashedRule()
            }
        }
        items((7..23).toList(), key = { "hr_$it" }) { hour ->
            val slotEvents = timedEvents.filter { ev ->
                runCatching { Instant.parse(ev.start).atZone(zone).hour == hour }.getOrDefault(false)
            }
            val showNowLine = selectedDate == today && nowTime.hour == hour
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    Text(
                        text = String.format(Locale.US, "%02d:00", hour),
                        fontFamily = InstrumentSerif,
                        fontSize = 14.sp,
                        color = c.muted,
                        modifier = Modifier.width(44.dp),
                    )
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(top = 6.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Box(modifier = Modifier.fillMaxWidth().height(0.8.dp).background(c.grid))
                        if (showNowLine) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(8.dp).clip(CircleShape).background(c.c2))
                                Box(Modifier.weight(1f).height(1.6.dp).background(c.c2))
                            }
                        }
                        slotEvents.forEach { ev ->
                            EventRow(ev, calMap[ev.calendarId], zone, zh) {
                                if (calMap[ev.calendarId]?.readonly != true) onEditEvent(ev)
                            }
                        }
                        if (slotEvents.isEmpty()) Spacer(Modifier.height(22.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun AgendaView(
    startDate: LocalDate,
    zh: Boolean,
    zone: ZoneId,
    locale: Locale,
    today: LocalDate,
    calMap: Map<String, CalendarInfo>,
    eventsOn: (LocalDate) -> List<CalEvent>,
    todosOn: (LocalDate) -> List<TodoItem>,
    onEditEvent: (CalEvent) -> Unit,
    onToggleTodo: (TodoItem) -> Unit,
) {
    val c = PcTheme.colors
    val days = remember(startDate) { (0..45).map { startDate.plusDays(it.toLong()) } }
    val nonEmpty = days.filter { eventsOn(it).isNotEmpty() || todosOn(it).isNotEmpty() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 78.dp),
        verticalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        if (nonEmpty.isEmpty()) {
            item {
                OneLineArt("cup", if (zh) "未来 45 天暂无日程安排" else "No upcoming events in the next 45 days")
            }
        }
        nonEmpty.forEach { day ->
            item(key = "ag_hdr_$day") {
                val label = day.format(DateTimeFormatter.ofPattern(if (zh) "M月d日 EEEE" else "EEEE, MMM d", locale))
                Row(
                    modifier = Modifier.padding(top = 10.dp, bottom = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = label,
                        fontFamily = InstrumentSerif,
                        fontSize = 19.sp,
                        color = if (day == today) c.accent else c.text,
                    )
                    if (day == today) {
                        Spacer(Modifier.width(8.dp))
                        TodayStamp(if (zh) "今天" else "TODAY") {}
                    }
                }
            }
            items(eventsOn(day), key = { "ag_ev_${day}_${it.id}" }) { ev ->
                EventRow(ev, calMap[ev.calendarId], zone, zh) {
                    if (calMap[ev.calendarId]?.readonly != true) onEditEvent(ev)
                }
            }
            items(todosOn(day), key = { "ag_td_${day}_${it.id}" }) { td ->
                DatedTodoRow(td, zh) { onToggleTodo(td) }
            }
        }
    }
}

@Composable
private fun DayAgendaList(
    date: LocalDate,
    zh: Boolean,
    zone: ZoneId,
    locale: Locale,
    events: List<CalEvent>,
    todos: List<TodoItem>,
    calMap: Map<String, CalendarInfo>,
    onEditEvent: (CalEvent) -> Unit,
    onToggleTodo: (TodoItem) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = PcTheme.colors
    LazyColumn(
        modifier = modifier.fillMaxWidth(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 74.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Text(
                text = date.format(DateTimeFormatter.ofPattern(if (zh) "M月d日 · EEEE" else "EEEE, MMM d", locale)),
                fontFamily = InstrumentSerif,
                fontStyle = FontStyle.Italic,
                fontSize = 20.sp,
                color = c.ink,
            )
        }
        if (events.isEmpty() && todos.isEmpty()) {
            item {
                Text(
                    text = if (zh) "当天暂无日程或待办 — 点右下角 + 新建" else "Nothing scheduled — tap + to add",
                    fontSize = 12.5.sp,
                    color = c.muted,
                    modifier = Modifier.padding(vertical = 12.dp),
                )
            }
        }
        items(events, key = { "ev_${it.id}" }) { ev ->
            val cal = calMap[ev.calendarId]
            EventRow(ev, cal, zone, zh) {
                if (cal?.readonly != true) onEditEvent(ev)
            }
        }
        items(todos, key = { "td_${it.id}" }) { td ->
            DatedTodoRow(td, zh) { onToggleTodo(td) }
        }
    }
}

@Composable
private fun EventRow(
    ev: CalEvent,
    cal: CalendarInfo?,
    zone: ZoneId,
    zh: Boolean,
    onClick: () -> Unit,
) {
    val c = PcTheme.colors
    val accent = parseHexColor(ev.color ?: cal?.color, c.c1)
    RisoEventChipCard(accent = accent, onClick = onClick) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = ev.title,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.text,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = DateHelpers.formatEventTime(ev, zone, zh) +
                    (if (cal != null) " · ${cal.name}" else "") +
                    (if (ev.recurrence != null) " ↻" else ""),
                fontSize = 11.5.sp,
                color = c.muted,
            )
            if (ev.location.isNotBlank()) {
                Spacer(Modifier.height(1.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        Icons.Rounded.LocationOn,
                        contentDescription = null,
                        modifier = Modifier.size(12.dp),
                        tint = c.muted,
                    )
                    Spacer(Modifier.width(2.dp))
                    Text(
                        text = ev.location,
                        fontSize = 11.5.sp,
                        color = c.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun DatedTodoRow(td: TodoItem, zh: Boolean, onToggle: () -> Unit) {
    val c = PcTheme.colors
    val prioCol = when (td.priority) {
        3 -> c.p3
        2 -> c.p2
        1 -> c.p1
        else -> c.muted
    }
    val shape = RoundedCornerShape(topStart = 5.dp, topEnd = 9.dp, bottomEnd = 6.dp, bottomStart = 10.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(if (td.priority > 0) prioCol.copy(alpha = 0.13f) else c.field)
            .clickable { onToggle() }
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        InkTickBox(checked = td.done, borderColor = prioCol, onClick = onToggle)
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
                Text(td.notes, fontSize = 11.sp, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Text(
            text = if (zh) "待办" else "TO-DO",
            fontSize = 9.5.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 1.sp,
            color = c.c4,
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
    onSave: (title: String, start: String, end: String?, allDay: Boolean, location: String, desc: String, color: String?, clearColor: Boolean) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val c = PcTheme.colors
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
    var selectedColor by remember { mutableStateOf(existing?.color) }

    RisoDialog(
        title = if (existing == null) (if (zh) "新建日程" else "New Event") else (if (zh) "编辑日程" else "Edit Event"),
        onDismiss = onDismiss,
        footer = {
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                if (onDelete != null) {
                    IconButton(onClick = onDelete, modifier = Modifier.size(34.dp)) {
                        Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = c.danger)
                    }
                }
                Spacer(Modifier.weight(1f))
                RisoActionBtn(if (zh) "取消" else "Cancel", onClick = onDismiss)
                Spacer(Modifier.width(8.dp))
                RisoActionBtn(if (zh) "保存" else "Save", primary = true) {
                    val cleanTitle = title.trim().ifEmpty { if (zh) "（无标题）" else "(untitled)" }
                    val d = dateStr.trim().ifEmpty { initialDate.toString() }
                    val s = if (allDay) d else "${d}T${startTime.trim()}"
                    val e = if (allDay) null else "${d}T${endTime.trim()}"
                    val cleared = existing?.color != null && selectedColor == null
                    onSave(cleanTitle, s, e, allDay, location.trim(), desc.trim(), selectedColor, cleared)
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
                value = dateStr,
                onValueChange = { dateStr = it },
                label = { Text(if (zh) "日期 (YYYY-MM-DD)" else "Date (YYYY-MM-DD)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(
                    checked = allDay,
                    onCheckedChange = { allDay = it },
                    colors = CheckboxDefaults.colors(checkedColor = c.ink, checkmarkColor = c.paper),
                )
                Text(if (zh) "全天事件" else "All-day", color = c.text, fontSize = 13.sp)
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
                maxLines = 2,
                modifier = Modifier.fillMaxWidth(),
            )
            // 9-color Riso palette swatch picker
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(22.dp)
                        .clip(CircleShape)
                        .background(c.muted.copy(alpha = 0.25f))
                        .border(if (selectedColor == null) 2.dp else 0.8.dp, if (selectedColor == null) c.ink else c.lineStrong, CircleShape)
                        .clickable { selectedColor = null },
                )
                EVENT_SWATCHES.forEach { hex ->
                    val sw = parseHexColor(hex)
                    val sel = selectedColor.equals(hex, ignoreCase = true)
                    Box(
                        modifier = Modifier
                            .size(22.dp)
                            .clip(RoundedCornerShape(topStart = 9.dp, topEnd = 11.dp, bottomEnd = 8.dp, bottomStart = 12.dp))
                            .background(sw)
                            .border(if (sel) 2.dp else 0.dp, if (sel) c.ink else Color.Transparent, CircleShape)
                            .clickable { selectedColor = hex },
                    )
                }
            }
        }
    }
}
