package app.promptcal.android.ui

import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import app.promptcal.android.data.AppState
import app.promptcal.android.data.ConnConfig
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.ReadPreview
import app.promptcal.android.data.SkillInfo
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun SettingsScreen(state: AppState) {
    val zh = state.isZh
    val scope = rememberCoroutineScope()
    val zone = remember(state.settings.timezone) { DateHelpers.zoneOrDefault(state.settings.timezone) }

    var bundleJson by remember { mutableStateOf("") }
    var serverUrl by remember(state.conn.serverUrl) { mutableStateOf(state.conn.serverUrl) }
    var token by remember { mutableStateOf("") }
    var caPem by remember { mutableStateOf("") }
    var connStatus by remember { mutableStateOf<String?>(null) }

    var tryUrl by remember { mutableStateOf("") }
    var tryBusy by remember { mutableStateOf(false) }
    var tryResult by remember { mutableStateOf<ReadPreview?>(null) }
    var tryError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(state.online) {
        if (state.online && state.skillsState == null) state.loadSkills()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // 1. Server Connection
        item {
            SectionCard(title = if (zh) "服务器连接" else "Server Connection") {
                OutlinedTextField(
                    value = bundleJson,
                    onValueChange = { bundleJson = it },
                    label = { Text(if (zh) "粘贴 connection.json 一键导入" else "Paste connection.json bundle") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text(if (zh) "服务器地址" else "Server URL") },
                    placeholder = { Text("https://your-server:8790") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(
                    value = token,
                    onValueChange = { token = it },
                    label = { Text(if (zh) "访问令牌 (Token)" else "Access Token") },
                    placeholder = { Text(if (state.conn.token.isNotBlank()) "•••••••• (已保存)" else "Bearer token") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(
                    value = caPem,
                    onValueChange = { caPem = it },
                    label = { Text(if (zh) "私有 CA 证书 PEM（可选）" else "Private CA PEM (optional)") },
                    placeholder = { Text(if (state.conn.caPem.isNotBlank()) "(已保存 — 粘贴覆盖)" else "-----BEGIN CERTIFICATE-----") },
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Button(onClick = {
                        scope.launch {
                            try {
                                val next = if (bundleJson.isNotBlank()) {
                                    ConnConfig.fromBundleJson(bundleJson).also { bundleJson = "" }
                                } else {
                                    ConnConfig(
                                        serverUrl = serverUrl.trim(),
                                        token = token.trim().ifBlank { state.conn.token },
                                        caPem = caPem.trim().ifBlank { state.conn.caPem },
                                    )
                                }
                                state.saveConnection(next)
                                serverUrl = next.serverUrl
                                token = ""
                                caPem = ""
                                connStatus = if (zh) "正在测试…" else "Testing…"
                                val v = state.client.getVersion(poke = true)
                                state.online = true
                                state.googleState = v.google
                                state.refreshAll()
                                state.loadSkills()
                                connStatus = if (zh) "✓ 已连接" else "✓ Connected"
                            } catch (e: Exception) {
                                connStatus = "✗ ${e.message}"
                            }
                        }
                    }) {
                        Text(if (zh) "保存并连接" else "Save & Connect")
                    }
                    OutlinedButton(onClick = {
                        scope.launch {
                            connStatus = if (zh) "测试中…" else "Testing…"
                            try {
                                val v = state.client.getVersion(poke = true)
                                state.online = true
                                state.googleState = v.google
                                connStatus = if (zh) "✓ 连接正常" else "✓ OK"
                            } catch (e: Exception) {
                                connStatus = "✗ ${e.message}"
                            }
                        }
                    }) {
                        Text(if (zh) "测试" else "Test")
                    }
                }
                connStatus?.let {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (it.startsWith("✓")) RisoTeal else MaterialTheme.colorScheme.error,
                    )
                }
            }
        }

        // 2. Google Calendar Two-Way Sync
        item {
            SectionCard(title = if (zh) "Google 日历双向同步" else "Google Calendar Sync") {
                val g = state.settings
                Text(
                    text = if (g.googleConnected) {
                        (if (zh) "已连接：" else "Connected: ") + (g.googleEmail ?: "Google")
                    } else {
                        if (zh) "未连接（请在桌面端设置 → Google 完成 OAuth 授权）" else "Not connected (authorize on Desktop Settings → Google)"
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (g.googleConnected) RisoTeal else MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = (if (zh) "上次同步：" else "Last sync: ") +
                        DateHelpers.formatSyncTime(state.googleState.lastSync ?: g.googleLastSync, zone),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                val err = state.googleState.lastError ?: g.googleLastError
                if (!err.isNullOrBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Text(text = "⚠ $err", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
                if (g.googleConnected) {
                    Spacer(Modifier.height(8.dp))
                    Button(
                        enabled = !state.syncingNow,
                        onClick = { state.triggerGoogleSync() },
                    ) {
                        Icon(Icons.Rounded.Sync, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (state.syncingNow) (if (zh) "同步中…" else "Syncing…") else (if (zh) "立即双向同步" else "Sync Now"))
                    }
                }
            }
        }

        // 3. Skills (Link Reading)
        item {
            SectionCard(title = if (zh) "技能 · 链接阅读与总结" else "Skills · Link Reading") {
                val sk = state.skillsState
                if (sk == null) {
                    TextButton(onClick = { state.loadSkills() }) {
                        Text(if (zh) "加载技能配置" else "Load Skills")
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(if (zh) "自动总结加入 Inbox 的链接" else "Auto-summarize Inbox links", fontWeight = FontWeight.Medium)
                            Text(
                                text = if (zh) "裸链接会自动生成标题、摘要与要点" else "Bare URLs become titled summaries",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Switch(
                            checked = sk.autoSummarize,
                            onCheckedChange = { on ->
                                state.updateSkills(JSONObject().put("autoSummarize", on))
                            },
                        )
                    }
                    HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
                    sk.skills.forEach { skill ->
                        SkillItemCard(
                            skill = skill,
                            zh = zh,
                            onToggle = { enabled ->
                                state.updateSkills(
                                    JSONObject().put("skills", JSONObject().put(skill.id, JSONObject().put("enabled", enabled))),
                                )
                            },
                            onSaveCookie = { cookie ->
                                state.updateSkills(
                                    JSONObject().put("skills", JSONObject().put(skill.id, JSONObject().put("cookie", cookie))),
                                )
                            },
                        )
                        Spacer(Modifier.height(8.dp))
                    }

                    HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp))
                    Text(if (zh) "试读链接" else "Try a link", style = MaterialTheme.typography.labelLarge)
                    Spacer(Modifier.height(4.dp))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = tryUrl,
                            onValueChange = { tryUrl = it },
                            placeholder = { Text("https://mp.weixin.qq.com/s/...") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        Button(
                            enabled = tryUrl.isNotBlank() && !tryBusy,
                            onClick = {
                                scope.launch {
                                    tryBusy = true
                                    tryResult = null
                                    tryError = null
                                    try {
                                        tryResult = state.client.readSkillUrl(tryUrl.trim())
                                    } catch (e: Exception) {
                                        tryError = e.message ?: "读取失败"
                                    } finally {
                                        tryBusy = false
                                    }
                                }
                            },
                        ) {
                            if (tryBusy) CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                            else Text(if (zh) "读取" else "Read")
                        }
                    }
                    tryError?.let {
                        Spacer(Modifier.height(4.dp))
                        Text("✗ $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                    }
                    tryResult?.let { r ->
                        Spacer(Modifier.height(6.dp))
                        Text(r.title.ifBlank { "—" }, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                        Text(
                            text = listOfNotNull(r.site, r.author, "${r.chars} chars").joinToString(" · "),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(r.excerpt.take(260), style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }

        // 4. Appearance & Language
        item {
            SectionCard(title = if (zh) "外观与语言" else "Appearance & Language") {
                Text(if (zh) "主题" else "Theme", style = MaterialTheme.typography.labelMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("auto" to (if (zh) "跟随系统" else "Auto"), "light" to (if (zh) "浅色" else "Light"), "dark" to (if (zh) "深色" else "Dark")).forEach { (k, l) ->
                        FilterChip(selected = state.themeMode == k, onClick = { state.setTheme(k) }, label = { Text(l) })
                    }
                }
                Spacer(Modifier.height(6.dp))
                Text(if (zh) "语言" else "Language", style = MaterialTheme.typography.labelMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = state.lang == "zh", onClick = { state.setLanguage("zh") }, label = { Text("中文") })
                    FilterChip(selected = state.lang == "en", onClick = { state.setLanguage("en") }, label = { Text("English") })
                }
            }
        }
    }
}

@Composable
private fun SectionCard(title: String, content: @Composable () -> Unit) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface,
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f), RoundedCornerShape(14.dp)),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(10.dp))
            content()
        }
    }
}

@Composable
private fun SkillItemCard(
    skill: SkillInfo,
    zh: Boolean,
    onToggle: (Boolean) -> Unit,
    onSaveCookie: (String) -> Unit,
) {
    var cookieInput by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(10.dp))
            .padding(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(skill.name(zh), fontWeight = FontWeight.Medium, style = MaterialTheme.typography.bodyMedium)
                Text(skill.desc(zh), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Switch(checked = skill.enabled, onCheckedChange = onToggle)
        }
        if (skill.login != "none") {
            Spacer(Modifier.height(6.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    value = cookieInput,
                    onValueChange = { cookieInput = it },
                    placeholder = {
                        Text(
                            if (skill.hasCookie) (if (zh) "已保存 (${skill.cookieHint})" else "Saved (${skill.cookieHint})")
                            else (if (zh) "粘贴登录 Cookie" else "Paste Cookie header"),
                        )
                    },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = {
                    if (cookieInput.isNotBlank()) {
                        onSaveCookie(cookieInput)
                        cookieInput = ""
                    }
                }) {
                    Text(if (zh) "保存" else "Save")
                }
                if (skill.hasCookie) {
                    TextButton(onClick = { onSaveCookie("") }) {
                        Text(if (zh) "清除" else "Clear", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
            skill.cookieHelp(zh)?.let { help ->
                Text(help, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
