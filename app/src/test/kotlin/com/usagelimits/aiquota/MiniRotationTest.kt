package com.usagelimits.aiquota

import org.junit.Assert.assertEquals
import org.junit.Test

class MiniRotationTest {
    private val minute = 60_000L

    @Test fun `steps forward once per period from the anchor`() {
        assertEquals(0, MiniRotation.index(3, 0, false, 1_000, 5 * minute, 1_000 + 4 * minute))
        assertEquals(1, MiniRotation.index(3, 0, false, 1_000, 5 * minute, 1_000 + 5 * minute))
        assertEquals(2, MiniRotation.index(3, 0, false, 1_000, 5 * minute, 1_000 + 10 * minute))
        assertEquals(0, MiniRotation.index(3, 0, false, 1_000, 5 * minute, 1_000 + 15 * minute))
    }

    @Test fun `starts from the stored service`() {
        assertEquals(2, MiniRotation.index(3, 2, false, 1_000, 5 * minute, 1_000 + 1 * minute))
        assertEquals(0, MiniRotation.index(3, 2, false, 1_000, 5 * minute, 1_000 + 5 * minute))
    }

    @Test fun `paused stays where it is however long it waits`() {
        assertEquals(1, MiniRotation.index(3, 1, true, 1_000, 5 * minute, 1_000 + 500 * minute))
    }

    @Test fun `a clock that went backwards or no anchor never moves it`() {
        assertEquals(1, MiniRotation.index(3, 1, false, 10_000, 5 * minute, 5_000))
        assertEquals(1, MiniRotation.index(3, 1, false, 0, 5 * minute, 9_999_999))
        assertEquals(0, MiniRotation.index(0, 1, false, 1_000, 5 * minute, 9_999_999))
    }
}
