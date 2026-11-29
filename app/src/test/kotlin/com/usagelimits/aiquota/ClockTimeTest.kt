package com.usagelimits.aiquota

import java.util.Calendar
import org.junit.Assert.assertEquals
import org.junit.Test

class ClockTimeTest {
    private fun at(month: Int, day: Int, hour: Int, minute: Int): Long =
        Calendar.getInstance().apply { clear(); set(2026, month - 1, day, hour, minute) }.timeInMillis

    private val now = at(11, 29, 12, 0)

    @Test fun `24-hour clock is the default`() {
        assertEquals("14:50", clockTime(at(11, 29, 14, 50), now))
        assertEquals("11/30 20:00", clockTime(at(11, 30, 20, 0), now))
    }

    @Test fun `12-hour clock in Chinese reads like the app`() {
        val saved = java.util.Locale.getDefault()
        try {
            java.util.Locale.setDefault(java.util.Locale.TAIWAN)
            assertEquals("下午2:50", clockTime(at(11, 29, 14, 50), now, use24h = false))
            assertEquals("上午12:05", clockTime(at(11, 29, 0, 5), now, use24h = false))
            // 24-hour is the same everywhere.
            assertEquals("14:50", clockTime(at(11, 29, 14, 50), now))
        } finally {
            java.util.Locale.setDefault(saved)
        }
    }

    @Test fun `12-hour clock uses am and pm`() {
        assertEquals("2:50pm", clockTime(at(11, 29, 14, 50), now, use24h = false))
        assertEquals("11/30 8:00pm", clockTime(at(11, 30, 20, 0), now, use24h = false))
        assertEquals("12:05am", clockTime(at(11, 29, 0, 5), now, use24h = false))
        assertEquals("12:30pm", clockTime(at(11, 29, 12, 30), now, use24h = false))
    }
}
