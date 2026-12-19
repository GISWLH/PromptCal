package app.promptcal.android

import app.promptcal.android.data.AgentAction
import app.promptcal.android.data.AgentJobStatus
import app.promptcal.android.data.CalEvent
import app.promptcal.android.data.ChatMessage
import app.promptcal.android.data.ConnConfig
import app.promptcal.android.data.DateHelpers
import app.promptcal.android.data.InboxItem
import app.promptcal.android.data.PinnedTls
import app.promptcal.android.data.TextParsers
import app.promptcal.android.data.TodoItem
import app.promptcal.android.data.VersionResponse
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

    @Test
    fun parseAgentJobWithStateAndStructuredActions() {
        val json = JSONObject(
            """
            {
              "status": "done",
              "steps": [
                {"tool": "think", "detail": "", "state": "ok"},
                {"tool": "create_event", "detail": "Talk", "state": "run"},
                {"tool": "delete_event", "detail": "Old", "state": "fail"}
              ],
              "reply": "Done",
              "actions": [
                {"tool": "create_event", "summary": "Created “Talk”", "ok": true},
                "Legacy summary"
              ]
            }
            """.trimIndent(),
        )
        val st = AgentJobStatus.fromJson(json)
        assertEquals("done", st.status)
        assertTrue(st.steps[0].done)
        assertFalse(st.steps[1].done)
        assertTrue(st.steps[2].failed)
        assertEquals(2, st.actions.size)
        assertEquals("Created “Talk”", st.actions[0].summary)
        assertTrue(st.actions[0].ok)
        assertEquals("Legacy summary", st.actions[1].summary)
    }

    @Test
    fun parseInboxImageLineAndChatThumbsRoundTrip() {
        val img = TextParsers.parseInboxLine("🖼 学术讲座海报 — 周五下午三点地理科学报告")
        assertEquals("🖼 学术讲座海报", img.title)
        assertEquals("周五下午三点地理科学报告", img.gist)
        assertNull(img.url)
        assertFalse(img.hasUrl)

        val msg = ChatMessage(
            role = "user",
            content = "Add this",
            actions = listOf(AgentAction("Added", true)),
            thumbs = listOf("data:image/jpeg;base64,AAAA"),
        )
        val decoded = ChatMessage.fromJson(msg.toJson())
        assertEquals("Add this", decoded.content)
        assertEquals(listOf("data:image/jpeg;base64,AAAA"), decoded.thumbs)
        assertEquals("Added", decoded.actions[0].summary)
    }

    @Test
    fun parseVersionResponseWithAndWithoutAndroidOta() {
        val withOta = VersionResponse.fromJson(
            JSONObject(
                """
                {
                  "version": 12345,
                  "google": {"connected": true, "syncing": false},
                  "android": {
                    "versionCode": 9,
                    "versionName": "0.7.2",
                    "size": 11500000,
                    "sha256": "ABCDEF",
                    "notes": "Bug fixes"
                  }
                }
                """.trimIndent(),
            ),
        )
        assertEquals(12345L, withOta.version)
        assertEquals(9, withOta.android?.versionCode)
        assertEquals("0.7.2", withOta.android?.versionName)
        assertEquals("abcdef", withOta.android?.sha256)

        val withoutOta = VersionResponse.fromJson(
            JSONObject("""{"version": 12346, "google": {"connected": false}, "android": null}"""),
        )
        assertNull(withoutOta.android)
    }
}
