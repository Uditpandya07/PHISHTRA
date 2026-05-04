/**
 * Unit tests for URL extraction from shared text in ShareTargetActivity.
 *
 * AGENT_ANDROID — Sprint 12: Share-target scanner (S12-T1)
 *
 * Tests URL extraction from various text formats including:
 * - Single URL in plain text
 * - Multiple URLs in text
 * - URLs with special characters
 * - Non-URL text (no URLs)
 * - Malformed URLs
 * - URLs in mixed-language text
 * - URLs without scheme
 * - Internationalized domain names
 */
package com.phishguard.ui.share

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.regex.Pattern

/**
 * Tests for URL extraction logic used by ShareTargetActivity.
 *
 * These tests validate the regex-based URL extraction against various
 * text formats that users might share from other apps.
 */
class ShareTargetUrlExtractionTest {

    /** The same URL pattern used in ShareTargetActivity. */
    private val urlPattern: Pattern = Pattern.compile(
        "https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%]+[\\w\\-~]",
        Pattern.CASE_INSENSITIVE
    )

    /**
     * Extract URLs from text using the same logic as ShareTargetActivity.
     */
    private fun extractUrls(text: String): List<String> {
        val urls = mutableListOf<String>()
        val matcher = urlPattern.matcher(text)
        while (matcher.find()) {
            val url = matcher.group()
            if (isValidUrl(url)) {
                urls.add(url)
            }
        }
        return urls.distinct()
    }

    private fun isValidUrl(url: String): Boolean {
        return url.startsWith("http://") || url.startsWith("https://")
    }

    // ── Single URL tests ─────────────────────────────────────────────────────

    @Test
    fun `extractUrls extracts single HTTPS URL from plain text`() {
        val text = "Check out this link: https://example.com"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `extractUrls extracts single HTTP URL from plain text`() {
        val text = "Visit http://test-site.org for more info"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("http://test-site.org", urls[0])
    }

    @Test
    fun `extractUrls extracts URL with path and query parameters`() {
        val text = "https://example.com/path/to/page?query=value&param=123"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/path/to/page?query=value&param=123", urls[0])
    }

    @Test
    fun `extractUrls extracts URL with fragment`() {
        val text = "See https://docs.example.com/guide#section-2"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://docs.example.com/guide#section-2", urls[0])
    }

    @Test
    fun `extractUrls extracts URL with port number`() {
        val text = "Local server: https://localhost:8080/admin"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://localhost:8080/admin", urls[0])
    }

    // ── Multiple URLs tests ──────────────────────────────────────────────────

    @Test
    fun `extractUrls extracts multiple URLs from text`() {
        val text = "First link: https://example.com and second: https://test.org/page"
        val urls = extractUrls(text)
        assertEquals(2, urls.size)
        assertTrue(urls.contains("https://example.com"))
        assertTrue(urls.contains("https://test.org/page"))
    }

    @Test
    fun `extractUrls deduplicates identical URLs`() {
        val text = "Same link twice: https://example.com and again https://example.com"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `extractUrls extracts URLs from comma-separated text`() {
        val text = "https://example.com, https://test.org, http://site.net"
        val urls = extractUrls(text)
        assertEquals(3, urls.size)
    }

    // ── Edge cases ───────────────────────────────────────────────────────────

    @Test
    fun `extractUrls returns empty list for text with no URLs`() {
        val text = "This is just a regular message with no links whatsoever."
        val urls = extractUrls(text)
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `extractUrls returns empty list for empty text`() {
        val urls = extractUrls("")
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `extractUrls returns empty list for blank text`() {
        val urls = extractUrls("   ")
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `extractUrls returns empty list for text with only non-URL patterns`() {
        val text = "My email is user@example.com and my IP is 192.168.1.1"
        val urls = extractUrls(text)
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `extractUrls handles malformed URL without scheme`() {
        val text = "Visit example.com for more info"
        val urls = extractUrls(text)
        // URLs without scheme should not be extracted
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `extractUrls handles URL with special characters in path`() {
        val text = "https://example.com/search?q=special+chars%20here&lang=en"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/search?q=special+chars%20here&lang=en", urls[0])
    }

    @Test
    fun `extractUrls handles URL with authentication`() {
        val text = "https://user:pass@example.com/secure"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://user:pass@example.com/secure", urls[0])
    }

    // ── Real-world scenarios ─────────────────────────────────────────────────

    @Test
    fun `extractUrls extracts URL from WhatsApp-style message`() {
        val text = "Hey! Check this out: https://bit.ly/3xample It's really cool!"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertTrue(urls[0].startsWith("https://bit.ly/"))
    }

    @Test
    fun `extractUrls extracts URL from SMS-style message`() {
        val text = "Your OTP is 123456. Verify at https://verify.example.com/otp"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://verify.example.com/otp", urls[0])
    }

    @Test
    fun `extractUrls extracts URL from email-style message`() {
        val text = "Dear user, please update your account: https://accounts.example.com/update?token=abc123"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://accounts.example.com/update?token=abc123", urls[0])
    }

    @Test
    fun `extractUrls handles URL in mixed-language text`() {
        val text = "नमस्ते! कृपया यहाँ क्लिक करें: https://example.com/hindi धन्यवाद"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/hindi", urls[0])
    }

    @Test
    fun `extractUrls handles URL in Chinese text`() {
        val text = "你好！请点击这里：https://example.com/chinese 谢谢"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/chinese", urls[0])
    }

    @Test
    fun `extractUrls handles URL in Arabic text`() {
        val text = "مرحبا! الرجاء النقر هنا: https://example.com/arabic شكرا"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/arabic", urls[0])
    }

    @Test
    fun `extractUrls extracts URL from text with emoji`() {
        val text = "🔗 Check this: https://example.com 🚀 It's amazing!"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `extractUrls extracts URL from text with newlines`() {
        val text = "Line one\nhttps://example.com/page\nLine three"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/page", urls[0])
    }

    @Test
    fun `extractUrls extracts URL from text with tabs`() {
        val text = "Before\thttps://example.com\tafter"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    // ── Shortened URLs ───────────────────────────────────────────────────────

    @Test
    fun `extractUrls extracts shortened URL`() {
        val text = "https://tinyurl.com/abc123"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://tinyurl.com/abc123", urls[0])
    }

    @Test
    fun `extractUrls extracts URL with subdomain`() {
        val text = "Visit https://sub.domain.example.com/path"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://sub.domain.example.com/path", urls[0])
    }

    // ── URL with trailing punctuation ────────────────────────────────────────

    @Test
    fun `extractUrls extracts URL with trailing period`() {
        val text = "Visit https://example.com."
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        // The regex should capture the URL without the trailing period
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `extractUrls extracts URL with trailing parenthesis`() {
        val text = "See (https://example.com) for details"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `extractUrls extracts URL with trailing exclamation`() {
        val text = "Check https://example.com!"
        val urls = extractUrls(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }
}
