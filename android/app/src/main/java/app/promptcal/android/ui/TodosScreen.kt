package app.promptcal.android.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckBox
import androidx.compose.material.icons.rounded.CheckBoxOutlineBlank
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.TodoItem
import java.time.LocalDate

@Composable
fun TodosScreen(state: AppState) {
    val zh = state.isZh
    val zone = remember(state.settings.timezone) { DateHelpers.zoneOrDefault(state.settings.timezone) }
    val today = remember(zone) { LocalDate.now(zone) }

    var draft by remember { mutableStateOf("") }
    var quickDueMode by remember { mutableIntStateOf(0) } // 0 = today, 1 = tomorrow, 2 = none
    var editingTodo by remember { mutableStateOf<TodoItem?>(null) }

    val openTodos = remember(state.todos) { state.todos.filter { !it.done } }
    val doneTodos = remember(state.todos) { state.todos.filter { it.done } }

    fun submitQuick() {
        if (draft.isBlank()) return
        val due = when (quickDueMode) {
            0 -> today.toString()
            1 -> today.plusDays(1).toString()
            else -> null
        }
        state.createTodo(draft, due)
        draft = ""
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text(if (zh) "添加待办（带日期自动同步 Google 日历）" else "Add to-do (dated syncs to Google)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { submitQuick() }),
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(8.dp))
                IconButton(onClick = { submitQuick() }) {
                    Icon(Icons.Rounded.Add, contentDescription = "Add", tint = MaterialTheme.colorScheme.primary)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = quickDueMode == 0,
                    onClick = { quickDueMode = 0 },
                    label = { Text(if (zh) "今天" else "Today") },
                )
                FilterChip(
                    selected = quickDueMode == 1,
                    onClick = { quickDueMode = 1 },
                    label = { Text(if (zh) "明天" else "Tomorrow") },
                )
                FilterChip(
                    selected = quickDueMode == 2,
                    onClick = { quickDueMode = 2 },
                    label = { Text(if (zh) "无日期" else "No date") },
                )
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (openTodos.isEmpty() && doneTodos.isEmpty()) {
                item {
                    Text(
                        text = if (zh) "全部完成，喘口气吧。" else "All clear.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
            items(openTodos, key = { it.id }) { td ->
                TodoRowCard(
                    td = td,
                    dueLabel = DateHelpers.formatTodoTime(td, zone, zh),
                    onToggle = { state.toggleTodo(td) },
                    onClick = { editingTodo = td },
                )
            }
            if (doneTodos.isNotEmpty()) {
                item {
                    Text(
                        text = if (zh) "近期已完成 (${doneTodos.size})" else "Completed (${doneTodos.size})",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 12.dp, bottom = 2.dp),
                    )
                }
                items(doneTodos, key = { it.id }) { td ->
                    TodoRowCard(
                        td = td,
                        dueLabel = DateHelpers.formatTodoTime(td, zone, zh),
                        onToggle = { state.toggleTodo(td) },
                        onClick = { editingTodo = td },
                    )
                }
            }
        }
    }

    editingTodo?.let { td ->
        var title by remember { mutableStateOf(td.title) }
        var due by remember { mutableStateOf(td.due?.take(10) ?: "") }
        var notes by remember { mutableStateOf(td.notes) }
        var priority by remember { mutableIntStateOf(td.priority) }

        AlertDialog(
            onDismissRequest = { editingTodo = null },
            title = {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                    Text(if (zh) "编辑待办" else "Edit To-do", modifier = Modifier.weight(1f))
                    IconButton(onClick = {
                        state.deleteTodo(td.id)
                        editingTodo = null
                    }) {
                        Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error)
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
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(0 to (if (zh) "无" else "None"), 1 to "P1", 2 to "P2", 3 to "P3").forEach { (p, lbl) ->
                            FilterChip(
                                selected = priority == p,
                                onClick = { priority = p },
                                label = { Text(lbl) },
                            )
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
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
                }) {
                    Text(if (zh) "保存" else "Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { editingTodo = null }) {
                    Text(if (zh) "取消" else "Cancel")
                }
            },
        )
    }
}

@Composable
private fun TodoRowCard(
    td: TodoItem,
    dueLabel: String,
    onToggle: () -> Unit,
    onClick: () -> Unit,
) {
    val prioColor = when (td.priority) {
        3 -> RisoDanger
        2 -> androidx.compose.ui.graphics.Color(0xFFF59F00)
        1 -> RisoBlue
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f), RoundedCornerShape(12.dp))
            .clickable { onClick() },
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onToggle, modifier = Modifier.size(28.dp)) {
                Icon(
                    imageVector = if (td.done) Icons.Rounded.CheckBox else Icons.Rounded.CheckBoxOutlineBlank,
                    contentDescription = "Toggle",
                    tint = if (td.done) RisoTeal else prioColor,
                )
            }
            Spacer(Modifier.width(8.dp))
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
            Spacer(Modifier.width(8.dp))
            Text(
                text = dueLabel,
                style = MaterialTheme.typography.labelSmall,
                color = if (td.due != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
