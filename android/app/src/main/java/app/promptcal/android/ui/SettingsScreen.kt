package app.promptcal.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.promptcal.android.BuildConfig
import app.promptcal.android.data.AppState
import app.promptcal.android.data.ConnConfig
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.ReadPreview
import app.promptcal.android.data.SkillInfo
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun SettingsScreen(state: AppState) {
    val c = PcTheme.colors
    val zh = state.isZh
    val ctx = LocalContext.current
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

    Column(modifier = Modifier.fillMaxSize()) {
        EditorialTopBar(
            bigText = "Prefs",
            topCaption = if (zh) "设置" else "Settings",
            bottomCaption = if (zh) "油墨 · 连接 · 技能" else "INKS · SYNC · SKILLS",
            online = state.online,
            syncing = state.googleState.syncing || state.syncingNow,
            hasError = state.googleState.lastError != null,
            onSyncClick = { if (state.googleState.connected) state.triggerGoogleSync() },
            onRefreshClick = { scope.launch { state.refreshAll() } },
        )

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 1. Art Direction & Display (matching Desktop Appearance)
            item {
                RisoSectionCard(title = if (zh) "艺术风格" else "Art direction") {
                    Text(
                        text = (if (zh) "配色" else "Palette").uppercase(),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.4.sp,
                        color = c.muted,
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PALETTE_ORDER.forEach { pid ->
                            val spec = paletteSpec(pid, c.dark)
                            val sel = state.palette == pid
                            val pShape = RoundedCornerShape(topStart = 12.dp, topEnd = 15.dp, bottomEnd = 11.dp, bottomStart = 16.dp)
                            Box(modifier = Modifier.padding(end = 2.dp, bottom = 2.dp)) {
                                if (sel) {
                                    Box(
                                        modifier = Modifier
                                            .matchParentSize()
                                            .offset(x = 3.dp, y = 3.dp)
                                            .clip(pShape)
                                            .background(c.inkLine),
                                    )
                                }
                                Column(
                                    modifier = Modifier
                                        .width(88.dp)
                                        .clip(pShape)
                                        .background(c.paper)
                                        .border(if (sel) 1.5.dp else 1.1.dp, if (sel) c.ink else c.lineStrong, pShape)
                                        .clickable { state.updatePalette(pid) }
                                        .padding(10.dp),
                                ) {
                                    Row {
                                        listOf(spec.c1, spec.c2, spec.c3, spec.c4).forEachIndexed { idx, sw ->
                                            Box(
                                                modifier = Modifier
                                                    .offset(x = (-idx * 5).dp)
                                                    .size(18.dp)
                                                    .clip(CircleShape)
                                                    .background(sw),
                                            )
                                        }
                                    }
                                    Spacer(Modifier.height(6.dp))
                                    Text(
                                        text = if (zh) spec.labelZh else spec.labelEn,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = c.text,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = (if (zh) "主题" else "Theme").uppercase(),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.4.sp,
                        color = c.muted,
                    )
                    Spacer(Modifier.height(5.dp))
                    RisoSegmentedBar(
                        options = listOf(
                            "auto" to (if (zh) "跟随系统" else "Auto"),
                            "light" to (if (zh) "浅色" else "Light"),
                            "dark" to (if (zh) "深色" else "Dark"),
                        ),
                        selected = state.themeMode,
                        onSelect = { state.setTheme(it) },
                    )

                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = (if (zh) "动效" else "Motion").uppercase(),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.4.sp,
                        color = c.muted,
                    )
                    Spacer(Modifier.height(5.dp))
                    RisoSegmentedBar(
                        options = listOf(
                            "full" to (if (zh) "完整" else "Full"),
                            "calm" to (if (zh) "舒缓" else "Calm"),
                            "off" to (if (zh) "关闭" else "Off"),
                        ),
                        selected = state.motion,
                        onSelect = { state.updateMotion(it) },
                    )

                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(if (zh) "流动等高线" else "Topographic contours", fontSize = 13.sp, color = c.text, modifier = Modifier.weight(1f))
                        Switch(
                            checked = state.contours,
                            onCheckedChange = { state.updateContours(it) },
                            colors = SwitchDefaults.colors(checkedThumbColor = c.paper, checkedTrackColor = c.ink),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RisoSegmentedBar(
                            options = listOf("zh" to "中文", "en" to "English"),
                            selected = state.lang,
                            onSelect = { state.setLanguage(it) },
                        )
                        Spacer(Modifier.weight(1f))
                        RisoActionBtn(
                            label = if (zh) "重新构图" else "Reshuffle",
                            icon = Icons.Rounded.Shuffle,
                        ) { state.reshuffleArt() }
                    }
                }
            }

            // 2. Server Connection
            item {
                RisoSectionCard(title = if (zh) "服务器连接" else "Server") {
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
                        maxLines = 3,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        RisoActionBtn(if (zh) "保存并连接" else "Save", primary = true) {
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
                        }
                        RisoActionBtn(if (zh) "测试" else "Test") {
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
                        }
                    }
                    connStatus?.let {
                        Spacer(Modifier.height(6.dp))
                        Text(it, fontSize = 12.sp, color = if (it.startsWith("✓")) c.ok else c.danger)
                    }
                }
            }

            // 3. Google Calendar Two-Way Sync
            item {
                RisoSectionCard(title = if (zh) "Google 双向同步" else "Google Sync") {
                    val g = state.settings
                    Text(
                        text = if (g.googleConnected) {
                            (if (zh) "已连接：" else "Connected: ") + (g.googleEmail ?: "Google")
                        } else {
                            if (zh) "未连接（请在桌面端设置 → 同步 完成授权）" else "Not connected (authorize on Desktop)"
                        },
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = if (g.googleConnected) c.ok else c.muted,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = (if (zh) "上次同步：" else "Last sync: ") +
                            DateHelpers.formatSyncTime(state.googleState.lastSync ?: g.googleLastSync, zone),
                        fontSize = 12.sp,
                        color = c.muted,
                    )
                    val err = state.googleState.lastError ?: g.googleLastError
                    if (!err.isNullOrBlank()) {
                        Spacer(Modifier.height(4.dp))
                        Text("⚠ $err", fontSize = 12.sp, color = c.danger)
                    }
                    if (g.googleConnected) {
                        Spacer(Modifier.height(10.dp))
                        RisoActionBtn(
                            label = if (state.syncingNow) (if (zh) "同步中…" else "Syncing…") else (if (zh) "立即同步" else "Sync Now"),
                            primary = true,
                            enabled = !state.syncingNow,
                            icon = Icons.Rounded.Sync,
                        ) { state.triggerGoogleSync() }
                    }
                }
            }

            // 4. App Version & OTA Update
            item {
                RisoSectionCard(title = if (zh) "应用版本与更新" else "App Update") {
                    Text(
                        text = "PromptCal Android v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = c.text,
                    )
                    val rel = state.availableUpdate
                    if (rel != null) {
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = (if (zh) "发现新版本：v${rel.versionName}" else "Available: v${rel.versionName}") +
                                (if (rel.notes.isNotBlank()) " — ${rel.notes}" else ""),
                            fontSize = 12.sp,
                            color = c.ok,
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        RisoActionBtn(if (zh) "检查更新" else "Check") { state.checkAndroidUpdateNow() }
                        if (rel != null) {
                            RisoActionBtn(
                                label = when {
                                    state.otaDownloading -> "${(state.otaProgress * 100).toInt()}%"
                                    state.readyApkCode == rel.versionCode && state.readyApkFile?.exists() == true ->
                                        if (zh) "立即安装" else "Install"
                                    else -> if (zh) "一键更新" else "Update"
                                },
                                primary = true,
                                enabled = !state.otaDownloading,
                            ) { state.triggerOtaInstall(ctx) }
                        }
                    }
                }
            }

            // 5. Skills (Link Reading)
            item {
                RisoSectionCard(title = if (zh) "技能 · 链接阅读" else "Skills") {
                    val sk = state.skillsState
                    if (sk == null) {
                        RisoActionBtn(if (zh) "加载技能配置" else "Load Skills") { state.loadSkills() }
                    } else {
                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(if (zh) "自动总结加入 Inbox 的链接" else "Auto-summarize Inbox links", fontWeight = FontWeight.Medium, fontSize = 13.sp, color = c.text)
                                Text(if (zh) "裸链接自动生成标题、摘要与要点" else "Bare URLs become titled summaries", fontSize = 11.5.sp, color = c.muted)
                            }
                            Switch(
                                checked = sk.autoSummarize,
                                onCheckedChange = { on -> state.updateSkills(JSONObject().put("autoSummarize", on)) },
                                colors = SwitchDefaults.colors(checkedThumbColor = c.paper, checkedTrackColor = c.ink),
                            )
                        }
                        Spacer(Modifier.height(6.dp))
                        DashedRule()
                        Spacer(Modifier.height(8.dp))
                        sk.skills.forEach { skill ->
                            SkillItemCard(
                                skill = skill,
                                zh = zh,
                                onToggle = { enabled ->
                                    state.updateSkills(JSONObject().put("skills", JSONObject().put(skill.id, JSONObject().put("enabled", enabled))))
                                },
                                onSaveCookie = { cookie ->
                                    state.updateSkills(JSONObject().put("skills", JSONObject().put(skill.id, JSONObject().put("cookie", cookie))))
                                },
                            )
                            Spacer(Modifier.height(8.dp))
                        }

                        DashedRule()
                        Spacer(Modifier.height(8.dp))
                        Text(if (zh) "试读链接" else "Try a link", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = c.muted)
                        Spacer(Modifier.height(4.dp))
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = tryUrl,
                                onValueChange = { tryUrl = it },
                                placeholder = { Text("https://mp.weixin.qq.com/s/...") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                            if (tryBusy) {
                                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = c.accent)
                            } else {
                                RisoActionBtn(if (zh) "读取" else "Read", enabled = tryUrl.isNotBlank()) {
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
                                }
                            }
                        }
                        tryError?.let {
                            Spacer(Modifier.height(4.dp))
                            Text("✗ $it", fontSize = 12.sp, color = c.danger)
                        }
                        tryResult?.let { r ->
                            Spacer(Modifier.height(6.dp))
                            Text(r.title.ifBlank { "—" }, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp, color = c.text)
                            Text(listOfNotNull(r.site, r.author, "${r.chars} chars").joinToString(" · "), fontSize = 11.sp, color = c.muted)
                            Spacer(Modifier.height(2.dp))
                            Text(r.excerpt.take(240), fontSize = 12.sp, color = c.text)
                        }
                    }
                }
            }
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
    val c = PcTheme.colors
    var cookieInput by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(OrganicCardShape)
            .border(1.dp, c.lineStrong, OrganicCardShape)
            .background(if (skill.enabled) Color.Transparent else c.field)
            .padding(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(skill.name(zh), fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = c.text)
                Text(skill.desc(zh), fontSize = 11.5.sp, color = c.muted)
            }
            Switch(
                checked = skill.enabled,
                onCheckedChange = onToggle,
                colors = SwitchDefaults.colors(checkedThumbColor = c.paper, checkedTrackColor = c.ink),
            )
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
                            else (if (zh) "粘贴登录 Cookie" else "Paste Cookie"),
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
                }) { Text(if (zh) "保存" else "Save", color = c.accent) }
                if (skill.hasCookie) {
                    TextButton(onClick = { onSaveCookie("") }) { Text(if (zh) "清除" else "Clear", color = c.danger) }
                }
            }
            skill.cookieHelp(zh)?.let { help ->
                Text(help, fontSize = 10.5.sp, color = c.muted)
            }
        }
    }
}
