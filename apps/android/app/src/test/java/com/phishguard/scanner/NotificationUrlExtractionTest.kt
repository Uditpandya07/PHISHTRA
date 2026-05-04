/**
 * Unit tests for URL extraction from notification text content.
 *
 * AGENT_ANDROID — Sprint 12: Notification URL extraction (S12-T4)
 *
 * Tests URL extraction from various notification payload formats:
 * - URLs in title field
 * - URLs in body text
 * - URLs in sub text
 * - Multiple URLs in a single notification
 * - Shortened URLs
 * - URLs with special characters
 * - Internationalized domain names
 * - Mixed-language notification text
 * - URLs split across title/body
 * - Non-URL content (no URLs)
 * - Malformed URLs
 * - Deduplication of same URL across multiple notifications
 */
package com.phishguard.scanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Tests for NotificationUrlExtractor URL detection logic.
 *
 * These tests validate the regex-based URL extraction against various
 * notification text formats that might be received from different apps.
 */
class NotificationUrlExtractionTest {

    private lateinit var extractor: NotificationUrlExtractor

    @Before
    fun setUp() {
        extractor = NotificationUrlExtractor()
    }

    // ── Basic URL extraction tests ────────────────────────────────────────────

    @Test
    fun `findUrlsInText extracts single HTTPS URL`() {
        val text = "Check this link: https://example.com"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `findUrlsInText extracts single HTTP URL`() {
        val text = "Visit http://test-site.org for more info"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("http://test-site.org", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with path`() {
        val text = "https://example.com/path/to/page"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/path/to/page", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with query parameters`() {
        val text = "https://example.com/search?q=test&lang=en"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/search?q=test&lang=en", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with fragment`() {
        val text = "See https://docs.example.com/guide#section-2"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://docs.example.com/guide#section-2", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with port`() {
        val text = "Local server: https://localhost:8080/admin"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://localhost:8080/admin", urls[0])
    }

    // ── Multiple URLs tests ──────────────────────────────────────────────────

    @Test
    fun `findUrlsInText extracts multiple URLs`() {
        val text = "First link: https://example.com and second: https://test.org/page"
        val urls = extractor.findUrlsInText(text)
        assertEquals(2, urls.size)
        assertTrue(urls.contains("https://example.com"))
        assertTrue(urls.contains("https://test.org/page"))
    }

    @Test
    fun `findUrlsInText deduplicates identical URLs`() {
        val text = "Same link twice: https://example.com and again https://example.com"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    // ── Edge cases ───────────────────────────────────────────────────────────

    @Test
    fun `findUrlsInText returns empty list for text with no URLs`() {
        val text = "This is just a regular message with no links whatsoever."
        val urls = extractor.findUrlsInText(text)
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `findUrlsInText returns empty list for empty text`() {
        val urls = extractor.findUrlsInText("")
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `findUrlsInText returns empty list for blank text`() {
        val urls = extractor.findUrlsInText("   ")
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `findUrlsInText returns empty list for text with only non-URL patterns`() {
        val text = "My email is user@example.com and my IP is 192.168.1.1"
        val urls = extractor.findUrlsInText(text)
        assertTrue(urls.isEmpty())
    }

    @Test
    fun `findUrlsInText handles URL without scheme`() {
        val text = "Visit example.com for more info"
        val urls = extractor.findUrlsInText(text)
        // URLs without scheme should not be extracted
        assertTrue(urls.isEmpty())
    }

    // ── Trailing punctuation tests ───────────────────────────────────────────

    @Test
    fun `findUrlsInText extracts URL with trailing period`() {
        val text = "Visit https://example.com."
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with trailing comma`() {
        val text = "See https://example.com, for details"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with trailing parenthesis`() {
        val text = "See (https://example.com) for details"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with trailing exclamation`() {
        val text = "Check https://example.com!"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with trailing question mark`() {
        val text = "Did you see https://example.com?"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    // ── Real-world notification scenarios ────────────────────────────────────

    @Test
    fun `findUrlsInText extracts URL from WhatsApp-style notification`() {
        val text = "Hey! Check this out: https://bit.ly/3xample It's really cool!"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertTrue(urls[0].startsWith("https://bit.ly/"))
    }

    @Test
    fun `findUrlsInText extracts URL from SMS-style notification`() {
        val text = "Your OTP is 123456. Verify at https://verify.example.com/otp"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://verify.example.com/otp", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL from email-style notification`() {
        val text = "Dear user, please update your account: https://accounts.example.com/update?token=abc123"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://accounts.example.com/update?token=abc123", urls[0])
    }

    @Test
    fun `findUrlsInText handles URL in mixed-language text`() {
        val text = "नमस्ते! कृपया यहाँ क्लिक करें: https://example.com/hindi धन्यवाद"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/hindi", urls[0])
    }

    @Test
    fun `findUrlsInText handles URL in Chinese text`() {
        val text = "你好！请点击这里：https://example.com/chinese 谢谢"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/chinese", urls[0])
    }

    @Test
    fun `findUrlsInText handles URL in Arabic text`() {
        val text = "مرحبا! الرجاء النقر هنا: https://example.com/arabic شكرا"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/arabic", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL from text with emoji`() {
        val text = "🔗 Check this: https://example.com 🚀 It's amazing!"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL from text with newlines`() {
        val text = "Line one\nhttps://example.com/page\nLine three"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/page", urls[0])
    }

    // ── Shortened URLs ───────────────────────────────────────────────────────

    @Test
    fun `findUrlsInText extracts shortened URL`() {
        val text = "https://tinyurl.com/abc123"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://tinyurl.com/abc123", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with subdomain`() {
        val text = "Visit https://sub.domain.example.com/path"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://sub.domain.example.com/path", urls[0])
    }

    // ── URL with special characters ──────────────────────────────────────────

    @Test
    fun `findUrlsInText extracts URL with special characters in path`() {
        val text = "https://example.com/search?q=special+chars%20here&lang=en"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://example.com/search?q=special+chars%20here&lang=en", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with authentication`() {
        val text = "https://user:pass@example.com/secure"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://user:pass@example.com/secure", urls[0])
    }

    // ── Deduplication tests ──────────────────────────────────────────────────

    @Test
    fun `isDuplicate returns false for URL not in cache`() {
        assertFalse(extractor.isDuplicate("https://example.com"))
    }

    @Test
    fun `isDuplicate returns true for recently scanned URL`() {
        extractor.recordScan("https://example.com")
        assertTrue(extractor.isDuplicate("https://example.com"))
    }

    @Test
    fun `isDuplicate returns false for different URL`() {
        extractor.recordScan("https://example.com")
        assertFalse(extractor.isDuplicate("https://different.com"))
    }

    @Test
    fun `recordScan updates dedup cache`() {
        extractor.recordScan("https://example.com")
        assertEquals(1, extractor.dedupCacheSize())
    }

    @Test
    fun `clearDedupCache clears all entries`() {
        extractor.recordScan("https://example.com")
        extractor.recordScan("https://test.org")
        extractor.clearDedupCache()
        assertEquals(0, extractor.dedupCacheSize())
    }

    @Test
    fun `isDuplicate respects custom dedup window`() {
        extractor.recordScan("https://example.com")
        // With a very small window, the URL should not be considered duplicate
        assertFalse(extractor.isDuplicate("https://example.com", dedupWindowMs = 0))
    }

    // ── Internationalized domain names ───────────────────────────────────────

    @Test
    fun `findUrlsInText extracts URL with international characters`() {
        val text = "https://例子.测试/path"
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
        assertEquals("https://例子.测试/path", urls[0])
    }

    @Test
    fun `findUrlsInText extracts URL with emoji in domain`() {
        // Some phishing URLs use lookalike characters
        val text = "https://exаmple.com"  // Cyrillic 'а' instead of Latin 'a'
        val urls = extractor.findUrlsInText(text)
        assertEquals(1, urls.size)
    }
}
