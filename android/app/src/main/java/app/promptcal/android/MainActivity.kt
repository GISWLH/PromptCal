package app.promptcal.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import app.promptcal.android.data.AppState
import app.promptcal.android.data.PrefsStore
import app.promptcal.android.ui.CalendarScreen
import app.promptcal.android.ui.ChatScreen
import app.promptcal.android.ui.InboxScreen
import app.promptcal.android.ui.PaperStage
import app.promptcal.android.ui.PromptCalTheme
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
    val openInboxCount = remember(state.inbox) { state.inbox.count { !it.done } }
    val openTodoCount = remember(state.todos) { state.todos.count { !it.done } }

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
