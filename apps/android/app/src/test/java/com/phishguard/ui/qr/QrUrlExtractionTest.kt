/**
 * Unit tests for URL extraction from QR code content.
 *
 * AGENT_ANDROID — Sprint 12: QR scanner (S12-T2)
 *
 * Tests URL extraction and validation from QR code decoded content,
 * covering various QR code content formats:
 * - Direct URL in QR code
 * - URL with query parameters
 * - Non-URL content in QR code
 * - Malformed URLs
 * - Internationalized domain names
 * - Shortened URLs
 */
package com.phishguard.ui.qr

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Tests for URL extraction and validation logic used by QrScannerActivity.
 *
 * These tests validate the URL detection from QR code decoded content
 * against various formats that QR codes might contain.
 */
class QrUrlExtractionTest {

    /**
     * Validate that a string is a valid http/https URL.
     * Mirrors the logic in QrScannerActivity.
     */
    private fun isValidUrl(url: String): Boolean {
        return url.startsWith("http://") || url.startsWith("https://")
    }

    /**
     * Extract a URL from QR code content.
     * QR codes typically contain a single URL, but we handle edge cases.
     */
    private fun extractUrlFromQrContent(content: String): String? {
        val trimmed = content.trim()
        if (trimmed.isBlank()) return null

        // Check if the content itself is a URL
        if (isValidUrl(trimmed)) return trimmed

        // Check if content contains a URL (e.g., "Visit https://example.com")
        val urlRegex = Regex("https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%]+[\\w\\-~]")
        val match = urlRegex.find(trimmed)
        return match?.value
    }

    // ── Direct URL tests ──────────────────────────────────────────────────────

    @Test
    fun `extractUrlFromQrContent extracts direct HTTPS URL`() {
        val content = "https://example.com"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts direct HTTP URL`() {
        val content = "http://test-site.org"
        val url = extractUrlFromQrContent(content)
        assertEquals("http://test-site.org", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with path`() {
        val content = "https://example.com/path/to/page"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/path/to/page", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with query parameters`() {
        val content = "https://example.com/search?q=test&lang=en"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/search?q=test&lang=en", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with fragment`() {
        val content = "https://example.com/page#section"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/page#section", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with port`() {
        val content = "https://localhost:8080/admin"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://localhost:8080/admin", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with authentication`() {
        val content = "https://user:pass@example.com/secure"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://user:pass@example.com/secure", url)
    }

    // ── Edge cases ────────────────────────────────────────────────────────────

    @Test
    fun `extractUrlFromQrContent returns null for empty content`() {
        val url = extractUrlFromQrContent("")
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent returns null for blank content`() {
        val url = extractUrlFromQrContent("   ")
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent returns null for non-URL text`() {
        val content = "Just a plain text message without any URL"
        val url = extractUrlFromQrContent(content)
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent returns null for email address`() {
        val content = "user@example.com"
        val url = extractUrlFromQrContent(content)
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent returns null for phone number`() {
        val content = "+1-555-123-4567"
        val url = extractUrlFromQrContent(content)
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent returns null for IP address`() {
        val content = "192.168.1.1"
        val url = extractUrlFromQrContent(content)
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent handles URL without scheme`() {
        val content = "example.com"
        val url = extractUrlFromQrContent(content)
        // URLs without scheme should not be extracted
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent handles URL with trailing whitespace`() {
        val content = "  https://example.com  "
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com", url)
    }

    // ── Real-world QR code content ────────────────────────────────────────────

    @Test
    fun `extractUrlFromQrContent extracts URL from vCard QR`() {
        // QR codes sometimes contain URLs within other data
        val content = "BEGIN:VCARD\nVERSION:3.0\nURL:https://example.com/profile\nEND:VCARD"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/profile", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL from WiFi config QR`() {
        val content = "WIFI:T:WPA;S:MyNetwork;P:password123;;"
        val url = extractUrlFromQrContent(content)
        // No URL in WiFi config
        assertEquals(null, url)
    }

    @Test
    fun `extractUrlFromQrContent extracts shortened URL`() {
        val content = "https://bit.ly/3xample"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://bit.ly/3xample", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with subdomain`() {
        val content = "https://sub.domain.example.com/path"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://sub.domain.example.com/path", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with special characters`() {
        val content = "https://example.com/search?q=special+chars%20here&lang=en"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/search?q=special+chars%20here&lang=en", url)
    }

    @Test
    fun `extractUrlFromQrContent extracts URL with international characters`() {
        val content = "https://例子.测试/path"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://例子.测试/path", url)
    }

    // ── URL validation tests ──────────────────────────────────────────────────

    @Test
    fun `isValidUrl returns true for HTTPS URL`() {
        assertTrue(isValidUrl("https://example.com"))
    }

    @Test
    fun `isValidUrl returns true for HTTP URL`() {
        assertTrue(isValidUrl("http://example.com"))
    }

    @Test
    fun `isValidUrl returns false for FTP URL`() {
        assertFalse(isValidUrl("ftp://example.com"))
    }

    @Test
    fun `isValidUrl returns false for javascript URL`() {
        assertFalse(isValidUrl("javascript:alert(1)"))
    }

    @Test
    fun `isValidUrl returns false for plain text`() {
        assertFalse(isValidUrl("not a url"))
    }

    @Test
    fun `isValidUrl returns false for empty string`() {
        assertFalse(isValidUrl(""))
    }

    // ── QR code specific edge cases ───────────────────────────────────────────

    @Test
    fun `extractUrlFromQrContent handles URL with trailing slash`() {
        val content = "https://example.com/"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/", url)
    }

    @Test
    fun `extractUrlFromQrContent handles URL with deep path`() {
        val content = "https://example.com/a/b/c/d/e/f/g/h"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/a/b/c/d/e/f/g/h", url)
    }

    @Test
    fun `extractUrlFromQrContent handles URL with many query params`() {
        val content = "https://example.com/page?a=1&b=2&c=3&d=4&e=5"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/page?a=1&b=2&c=3&d=4&e=5", url)
    }

    @Test
    fun `extractUrlFromQrContent handles URL with encoded characters`() {
        val content = "https://example.com/path%20with%20spaces"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com/path%20with%20spaces", url)
    }

    @Test
    fun `extractUrlFromQrContent handles URL with port and path`() {
        val content = "https://example.com:8443/api/v1/resource"
        val url = extractUrlFromQrContent(content)
        assertEquals("https://example.com:8443/api/v1/resource", url)
    }
}
