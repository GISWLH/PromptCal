package app.promptcal.android

import app.promptcal.android.data.CalEvent
import app.promptcal.android.data.ConnConfig
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.InboxItem
import app.promptcal.android.data.PinnedTls
import app.promptcal.android.data.TextParsers
import app.promptcal.android.data.TodoItem
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class ModelsAndTlsTest {
    @Test
    fun parseConnectionBundle() {
        val raw = """{"serverUrl":"https://example.test:8790/","token":"abc123","caPem":"PEM"}"""
        val cfg = ConnConfig.fromBundleJson(raw)
        assertEquals("https://example.test:8790", cfg.serverUrl)
        assertEquals("abc123", cfg.token)
        assertEquals("PEM", cfg.caPem)
        assertTrue(cfg.isConfigured)
    }

    @Test
    fun parseInboxMarkdownAndBareUrl() {
        val titled = TextParsers.parseInboxLine("[全球地表水质监测站点数据](https://mp.weixin.qq.com/s/abc) — 1940-2026年全球水质数据汇总")
        assertEquals("全球地表水质监测站点数据", titled.title)
        assertEquals("https://mp.weixin.qq.com/s/abc", titled.url)
        assertEquals("1940-2026年全球水质数据汇总", titled.gist)
        assertTrue(titled.hasUrl)

        val bare = TextParsers.parseInboxLine("https://mp.weixin.qq.com/s/LO1uj-060GvoZ9MK-POVZw")
        assertEquals("https://mp.weixin.qq.com/s/LO1uj-060GvoZ9MK-POVZw", bare.url)
        assertNull(bare.gist)
        assertTrue(bare.hasUrl)

        val note = TextParsers.parseInboxLine("机器学习与资产定价")
        assertEquals("机器学习与资产定价", note.title)
        assertNull(note.url)
        assertFalse(note.hasUrl)
    }

    @Test
    fun parseInboxWithMeta() {
        val json = JSONObject(
            """
            {
              "id": "a1",
              "text": "[Title](https://example.com) — Gist",
              "done": false,
              "sort": 1,
              "createdAt": "2026-12-18T00:00:00Z",
              "updatedAt": "2026-12-18T00:00:00Z",
              "doneAt": null,
              "meta": {
                "digest": "done",
                "skill": "wechat",
                "points": ["P1", "P2"]
              }
            }
            """.trimIndent(),
        )
        val item = InboxItem.fromJson(json)
        assertEquals("done", item.meta?.digest)
        assertEquals(listOf("P1", "P2"), item.meta?.points)
    }

    @Test
    fun eventCoversDateAllDayAndTimed() {
        val zone = ZoneId.of("Asia/Shanghai")
        val allDay = CalEvent(
            id = "e1", calendarId = "c1", title = "Trip", description = "", location = "",
            start = "2027-01-05", end = "2027-01-08", allDay = true,
            color = null, recurrence = null, googleId = null, updatedAt = "",
        )
        assertTrue(DateHelpers.eventCoversDate(allDay, LocalDate.of(2027, 1, 5), zone))
        assertTrue(DateHelpers.eventCoversDate(allDay, LocalDate.of(2027, 1, 7), zone))
        assertFalse(DateHelpers.eventCoversDate(allDay, LocalDate.of(2027, 1, 8), zone))

        val todo = TodoItem(
            id = "t1", title = "专利", notes = "", due = "2026-12-22", dueAllDay = true,
            done = false, priority = 2, sort = 1.0, googleId = "g1", completedAt = null, updatedAt = "",
        )
        assertEquals(LocalDate.of(2026, 12, 22), DateHelpers.todoDate(todo, zone))
    }

    @Test(expected = IllegalArgumentException::class)
    fun invalidCaPemIsRejected() {
        PinnedTls.parseCertificates("not a pem")
    }
}
