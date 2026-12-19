package app.promptcal.android.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class PrefsStore(context: Context) {
    private val prefs = context.getSharedPreferences("promptcal_prefs", Context.MODE_PRIVATE)

    fun loadConnection(): ConnConfig = ConnConfig(
        serverUrl = prefs.getString("server_url", "") ?: "",
        token = prefs.getString("token", "") ?: "",
        caPem = prefs.getString("ca_pem", "") ?: "",
    )

    fun saveConnection(cfg: ConnConfig) {
        prefs.edit()
            .putString("server_url", cfg.serverUrl.trim().trimEnd('/'))
            .putString("token", cfg.token.trim())
            .putString("ca_pem", cfg.caPem.trim())
            .apply()
    }

    fun loadTheme(): String = prefs.getString("theme", "auto") ?: "auto"
    fun saveTheme(theme: String) = prefs.edit().putString("theme", theme).apply()

    fun loadLang(): String = prefs.getString("lang", "zh") ?: "zh"
    fun saveLang(lang: String) = prefs.edit().putString("lang", lang).apply()

    fun loadTimezone(): String = prefs.getString("timezone", "Asia/Shanghai") ?: "Asia/Shanghai"
    fun saveTimezone(tz: String) = prefs.edit().putString("timezone", tz).apply()

    fun saveCache(key: String, rawJson: String) {
        prefs.edit().putString("cache_$key", rawJson).apply()
    }

    fun loadCacheArray(key: String): JSONArray? {
        val raw = prefs.getString("cache_$key", null) ?: return null
        return try { JSONArray(raw) } catch (_: Exception) { null }
    }

    fun loadCacheObject(key: String): JSONObject? {
        val raw = prefs.getString("cache_$key", null) ?: return null
        return try { JSONObject(raw) } catch (_: Exception) { null }
    }

    fun loadChat(): List<ChatMessage> {
        val arr = loadCacheArray("chat") ?: return emptyList()
        return (0 until arr.length()).mapNotNull {
            try { ChatMessage.fromJson(arr.getJSONObject(it)) } catch (_: Exception) { null }
        }
    }

    fun saveChat(msgs: List<ChatMessage>) {
        val arr = JSONArray()
        msgs.takeLast(40).forEach { arr.put(it.toJson()) }
        saveCache("chat", arr.toString())
    }
}
