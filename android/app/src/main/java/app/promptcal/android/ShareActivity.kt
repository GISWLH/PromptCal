package app.promptcal.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.promptcal.android.data.PrefsStore
import app.promptcal.android.data.PromptCalClient
import app.promptcal.android.ui.PromptCalTheme
import app.promptcal.android.ui.RisoTeal
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Receives system ACTION_SEND (text/plain) shares from WeChat, Zhihu, Xiaohongshu, X, Chrome, etc.
 * Posts directly to POST /api/inbox so the server reads and summarizes the link in the background.
 */
class ShareActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val sharedText = extractSharedText(intent)
        val prefs = PrefsStore(applicationContext)
        val conn = prefs.loadConnection()
        val lang = prefs.loadLang()
        val zh = lang == "zh"

        setContent {
            PromptCalTheme(themeMode = prefs.loadTheme()) {
                val scope = rememberCoroutineScope()
                var text by remember { mutableStateOf(sharedText) }
                var sending by remember { mutableStateOf(false) }
                var doneMsg by remember { mutableStateOf<String?>(null) }
                var errMsg by remember { mutableStateOf<String?>(null) }

                fun submit() {
                    val clean = text.trim()
                    if (clean.isEmpty() || sending) return
                    if (!conn.isConfigured) {
                        errMsg = if (zh) "请先打开 PromptCal 配置服务器连接" else "Configure server connection in PromptCal first"
                        return
                    }
                    sending = true
                    errMsg = null
                    scope.launch {
                        try {
                            val client = PromptCalClient(conn)
                            val item = client.createInbox(clean, lang)
                            doneMsg = if (item.meta?.digest == "pending") {
                                if (zh) "✓ 已存到 Inbox，AI 正在后台阅读总结…" else "✓ Saved to Inbox; summarizing in background…"
                            } else {
                                if (zh) "✓ 已存到 PromptCal Inbox" else "✓ Saved to PromptCal Inbox"
                            }
                            delay(900)
                            finish()
                        } catch (e: Exception) {
                            errMsg = e.message ?: "发送失败"
                            sending = false
                        }
                    }
                }

                // Auto-send immediately if a URL was shared and connection is already configured.
                LaunchedEffect(Unit) {
                    if (conn.isConfigured && sharedText.contains("http://") || (conn.isConfigured && sharedText.contains("https://"))) {
                        submit()
                    }
                }

                Box(
                    modifier = Modifier.fillMaxSize().padding(20.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surface,
                        tonalElevation = 6.dp,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(18.dp)) {
                            Text(
                                text = if (zh) "存到 PromptCal Inbox" else "Save to PromptCal Inbox",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Spacer(Modifier.height(10.dp))
                            OutlinedTextField(
                                value = text,
                                onValueChange = { text = it },
                                maxLines = 5,
                                enabled = !sending && doneMsg == null,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            if (doneMsg != null) {
                                Spacer(Modifier.height(10.dp))
                                Text(doneMsg!!, color = RisoTeal, style = MaterialTheme.typography.bodyMedium)
                            }
                            if (errMsg != null) {
                                Spacer(Modifier.height(10.dp))
                                Text("⚠ $errMsg", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                            }
                            Spacer(Modifier.height(12.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                TextButton(onClick = { finish() }) {
                                    Text(if (zh) "关闭" else "Close")
                                }
                                Spacer(Modifier.width(8.dp))
                                Button(enabled = !sending && doneMsg == null && text.isNotBlank(), onClick = { submit() }) {
                                    if (sending) {
                                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                                        Spacer(Modifier.width(6.dp))
                                    }
                                    Text(if (zh) "保存到 Inbox" else "Save")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private fun extractSharedText(intent: Intent?): String {
        if (intent?.action != Intent.ACTION_SEND) return ""
        val subj = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
        val body = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        return when {
            body.isEmpty() -> subj
            subj.isEmpty() || body.contains(subj) -> body
            else -> "$subj $body"
        }
    }
}
