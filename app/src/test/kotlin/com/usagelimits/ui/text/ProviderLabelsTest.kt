package com.usagelimits.ui.text

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProviderLabelsTest {
    @Test
    fun `known provider names read in Chinese`() {
        assertEquals("Gemini 模型", translateProviderLabel("Gemini Models", chinese = true))
        assertEquals("Claude 與 GPT 模型", translateProviderLabel("Claude and GPT models", chinese = true))
        assertEquals("5 小時額度", translateProviderLabel("5h limit", chinese = true))
        assertEquals("每週", translateProviderLabel("Weekly", chinese = true))
    }

    @Test
    fun `matching ignores case and surrounding spaces`() {
        assertEquals("Gemini 模型", translateProviderLabel("  gemini models ", chinese = true))
        assertEquals("每週", translateProviderLabel("WEEKLY", chinese = true))
    }

    @Test
    fun `an unknown name only has its models and and words replaced`() {
        assertEquals("Llama 與 Mistral 模型", translateProviderLabel("Llama and Mistral models", chinese = true))
        assertEquals("Gemini 3 Pro", translateProviderLabel("Gemini 3 Pro", chinese = true))
        assertEquals("OpenAI Codex", translateProviderLabel("OpenAI Codex", chinese = true))
        // Not a word of its own, so it stays.
        assertEquals("Android", translateProviderLabel("Android", chinese = true))
    }

    @Test
    fun `other languages and blank labels are left alone`() {
        assertEquals("Gemini Models", translateProviderLabel("Gemini Models", chinese = false))
        assertEquals("", translateProviderLabel("", chinese = true))
        assertEquals(" ", translateProviderLabel(" ", chinese = true))
    }

    @Test
    fun `only Chinese counts as Chinese`() {
        assertTrue(isChineseLanguage("zh"))
        assertTrue(isChineseLanguage("ZH"))
        assertFalse(isChineseLanguage("en"))
        assertFalse(isChineseLanguage("de"))
        assertFalse(isChineseLanguage(null))
    }
}
