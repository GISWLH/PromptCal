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

    fun loadPalette(): String = prefs.getString("palette", "riso") ?: "riso"
    fun savePalette(palette: String) = prefs.edit().putString("palette", palette).apply()

    fun loadMotion(): String = prefs.getString("motion", "full") ?: "full"
    fun saveMotion(motion: String) = prefs.edit().putString("motion", motion).apply()

    fun loadContours(): Boolean = prefs.getBoolean("contours", true)
    fun saveContours(on: Boolean) = prefs.edit().putBoolean("contours", on).apply()

    fun loadArtSeed(): Int = prefs.getInt("art_seed", 7)
    fun saveArtSeed(seed: Int) = prefs.edit().putInt("art_seed", seed).apply()

    fun loadCalView(): String = prefs.getString("cal_view", "month") ?: "month"
    fun saveCalView(view: String) = prefs.edit().putString("cal_view", view).apply()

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
        val recent = msgs.takeLast(40)
        val thumbIndices = recent.indices.filter { recent[it].thumbs.isNotEmpty() }.takeLast(12).toSet()
        val arr = JSONArray()
        recent.forEachIndexed { idx, msg -> arr.put(msg.toJson(includeThumbs = idx in thumbIndices)) }
        saveCache("chat", arr.toString())
    }
}
