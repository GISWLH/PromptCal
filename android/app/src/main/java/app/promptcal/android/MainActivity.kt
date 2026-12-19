package app.promptcal.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.lifecycleScope
import app.promptcal.android.data.AndroidReleaseInfo
import app.promptcal.android.data.AppState
import app.promptcal.android.data.PrefsStore
import app.promptcal.android.ui.CalendarScreen
import app.promptcal.android.ui.ChatScreen
import app.promptcal.android.ui.InboxScreen
import app.promptcal.android.ui.PaperStage
import app.promptcal.android.ui.PcTheme
import app.promptcal.android.ui.PromptCalTheme
import app.promptcal.android.ui.RisoActionBtn
import app.promptcal.android.ui.RisoBottomNav
import app.promptcal.android.ui.RisoToastBanner
import app.promptcal.android.ui.SettingsScreen
import app.promptcal.android.ui.TodosScreen
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {
    private lateinit var appState: AppState

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        appState = AppState(PrefsStore(applicationContext), lifecycleScope)
        appState.startPolling()

        val initialTab = intent?.getIntExtra("tab", -1) ?: -1
        if (initialTab in 0..4) appState.selectedTab = initialTab

        setContent {
            PromptCalTheme(themeMode = appState.themeMode, palette = appState.palette) {
                PromptCalRoot(state = appState)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (::appState.isInitialized) appState.onForeground()
    }
}

@Composable
private fun PromptCalRoot(state: AppState) {
    val ctx = LocalContext.current
    val openInboxCount = remember(state.inbox) { state.inbox.count { !it.done } }
    val openTodoCount = remember(state.todos) { state.todos.count { !it.done } }
    val pendingRel = state.availableUpdate?.takeIf { state.dismissedUpdateCode != it.versionCode }

    LaunchedEffect(state.snackbarMessage) {
        if (state.snackbarMessage != null) {
            delay(3200)
            state.clearMessage()
        }
    }

    PaperStage(
        artSeed = state.artSeed,
        contoursEnabled = state.contours,
        motion = state.motion,
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 6.dp, vertical = 4.dp),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                pendingRel?.let { rel ->
                    OtaUpdateBanner(
                        rel = rel,
                        zh = state.isZh,
                        downloading = state.otaDownloading,
                        progress = state.otaProgress,
                        readyToInstall = state.readyApkCode == rel.versionCode && state.readyApkFile?.exists() == true,
                        onAction = { state.triggerOtaInstall(ctx) },
                        onDismiss = { state.dismissUpdateBanner() },
                    )
                }
                Box(modifier = Modifier.weight(1f)) {
                    when (state.selectedTab) {
                        0 -> CalendarScreen(state)
                        1 -> InboxScreen(state)
                        2 -> TodosScreen(state)
                        3 -> ChatScreen(state)
                        else -> SettingsScreen(state)
                    }
                }
                RisoBottomNav(
                    selectedTab = state.selectedTab,
                    zh = state.isZh,
                    inboxCount = openInboxCount,
                    todoCount = openTodoCount,
                    onSelect = { state.selectedTab = it },
                )
            }

            state.snackbarMessage?.let { msg ->
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 80.dp, start = 20.dp, end = 20.dp),
                ) {
                    RisoToastBanner(message = msg) { state.clearMessage() }
                }
            }
        }
    }
}

@Composable
private fun OtaUpdateBanner(
    rel: AndroidReleaseInfo,
    zh: Boolean,
    downloading: Boolean,
    progress: Float,
    readyToInstall: Boolean,
    onAction: () -> Unit,
    onDismiss: () -> Unit,
) {
    val c = PcTheme.colors
    val shape = RoundedCornerShape(topStart = 12.dp, topEnd = 15.dp, bottomEnd = 11.dp, bottomStart = 16.dp)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 4.dp),
    ) {
        Box(
            modifier = Modifier
                .matchParentSize()
                .offset(x = 2.5.dp, y = 2.5.dp)
                .clip(shape)
                .background(c.c2.copy(alpha = 0.65f)),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(c.c3.copy(alpha = if (c.dark) 0.28f else 0.36f))
                .background(c.panelSolid.copy(alpha = 0.72f))
                .border(1.2.dp, c.inkLine, shape)
                .padding(start = 12.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (zh) "✦ 发现新版本 v${rel.versionName}" else "✦ Update v${rel.versionName} available",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = c.ink,
                    maxLines = 1,
                )
                if (downloading) {
                    Spacer(Modifier.height(4.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(c.lineStrong),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(progress.coerceIn(0.03f, 1f))
                                .height(4.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(c.accent),
                        )
                    }
                } else if (rel.notes.isNotBlank()) {
                    Text(
                        text = rel.notes,
                        fontSize = 11.sp,
                        color = c.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Spacer(Modifier.width(8.dp))
            RisoActionBtn(
                label = when {
                    downloading -> "${(progress * 100).toInt()}%"
                    readyToInstall -> if (zh) "立即安装" else "Install"
                    else -> if (zh) "一键更新" else "Update"
                },
                primary = true,
                enabled = !downloading,
                onClick = onAction,
            )
            Spacer(Modifier.width(4.dp))
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clickable(enabled = !downloading) { onDismiss() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "Dismiss", tint = c.muted, modifier = Modifier.size(16.dp))
            }
        }
    }
}
