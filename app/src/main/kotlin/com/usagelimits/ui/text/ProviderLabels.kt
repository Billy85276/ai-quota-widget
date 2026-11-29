package com.usagelimits.ui.text

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration

/**
 * Display only: the words a provider reports for a quota pool or window ("Gemini Models", "5h limit")
 * shown in Traditional Chinese. The stored data is never changed; other languages see the original.
 *
 * Known names are matched whole. An unknown name is handled conservatively: only the words
 * "models" and "and" are replaced, everything else (brand and model names) stays as reported.
 */
fun translateProviderLabel(label: String, chinese: Boolean): String {
    if (!chinese || label.isBlank()) return label
    KNOWN[label.trim().lowercase()]?.let { return it }
    val words = label.split(' ')
    if (words.none { it.lowercase() in WORDS }) return label
    return words.joinToString(" ") { WORDS[it.lowercase()] ?: it }
}

/** True when [language] (an ISO code such as "zh") is Chinese. */
fun isChineseLanguage(language: String?): Boolean = language.equals("zh", ignoreCase = true)

@Composable
fun providerLabel(label: String): String {
    val language = LocalConfiguration.current.locales.get(0)?.language
    return translateProviderLabel(label, isChineseLanguage(language))
}

private val KNOWN = mapOf(
    "gemini models" to "Gemini 模型",
    "claude and gpt models" to "Claude 與 GPT 模型",
    "5h limit" to "5 小時額度",
    "weekly" to "每週",
)

private val WORDS = mapOf("models" to "模型", "and" to "與")
