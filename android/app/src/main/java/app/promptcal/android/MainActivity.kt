package app.promptcal.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import app.promptcal.android.data.AppState
import app.promptcal.android.data.PrefsStore
import app.promptcal.android.ui.CalendarScreen
import app.promptcal.android.ui.ChatScreen
import app.promptcal.android.ui.InboxScreen
import app.promptcal.android.ui.PromptCalTheme
import app.promptcal.android.ui.RisoBlue
import app.promptcal.android.ui.RisoDanger
import app.promptcal.android.ui.RisoTeal
import app.promptcal.android.ui.SettingsScreen
import app.promptcal.android.ui.TodosScreen
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private lateinit var appState: AppState

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        appState = AppState(PrefsStore(applicationContext), lifecycleScope)
        appState.startPolling()

        setContent {
            PromptCalTheme(themeMode = appState.themeMode) {
                PromptCalRoot(state = appState)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (::appState.isInitialized) appState.onForeground()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PromptCalRoot(state: AppState) {
    val zh = state.isZh
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }
    var tab by remember { mutableIntStateOf(if (state.conn.isConfigured) 0 else 4) }

    LaunchedEffect(state.snackbarMessage) {
        state.snackbarMessage?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            state.clearMessage()
        }
    }

    val tabs = listOf(
        Triple(if (zh) "日历" else "Calendar", Icons.Rounded.CalendarMonth, 0),
        Triple("Inbox", Icons.Rounded.Inbox, 1),
        Triple(if (zh) "待办" else "To-dos", Icons.Rounded.CheckCircle, 2),
        Triple("AI", Icons.Rounded.AutoAwesome, 3),
        Triple(if (zh) "设置" else "Settings", Icons.Rounded.Settings, 4),
    )

    val dotColor = when {
        !state.online -> RisoDanger
        state.googleState.lastError != null -> Color(0xFFF59F00)
        state.googleState.syncing || state.syncingNow -> RisoBlue
        else -> RisoTeal
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                ),
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "PromptCal",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.width(8.dp))
                        Box(
                            modifier = Modifier
                                .size(9.dp)
                                .clip(CircleShape)
                                .background(dotColor)
                                .clickable {
                                    if (!state.online || !state.googleState.connected || state.googleState.lastError != null) {
                                        tab = 4
                                    } else {
                                        state.triggerGoogleSync()
                                    }
                                },
                        )
                    }
                },
                actions = {
                    IconButton(onClick = { scope.launch { state.refreshAll() } }) {
                        Icon(Icons.Rounded.Refresh, contentDescription = if (zh) "刷新" else "Refresh")
                    }
                },
            )
        },
        bottomBar = {
            NavigationBar {
                tabs.forEach { (label, icon, idx) ->
                    NavigationBarItem(
                        selected = tab == idx,
                        onClick = { tab = idx },
                        icon = { Icon(icon, contentDescription = label) },
                        label = { Text(label) },
                    )
                }
            }
        },
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when (tab) {
                0 -> CalendarScreen(state)
                1 -> InboxScreen(state)
                2 -> TodosScreen(state)
                3 -> ChatScreen(state)
                else -> SettingsScreen(state)
            }
        }
    }
}
