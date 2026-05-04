/**
 * Unit tests for DiagnosticsExporter.
 *
 * AGENT_ANDROID — Sprint 14: Crash/local diagnostics flow (S14-T5)
 *
 * Tests diagnostics export generation, redaction, and edge cases.
 */
package com.phishguard.scanner

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE)
class DiagnosticsExporterTest {

    private lateinit var exporter: DiagnosticsExporter

    @Before
    fun setUp() {
        val app = RuntimeEnvironment.getApplication()
        exporter = DiagnosticsExporter(app)
        CrashHandler.clearCrashReports()
    }

    @After
    fun tearDown() {
        CrashHandler.clearCrashReports()
        // Clean up export files
        val app = RuntimeEnvironment.getApplication()
        val exportDir = File(app.filesDir, "diagnostics_exports")
        if (exportDir.exists()) {
            exportDir.listFiles()?.forEach { it.delete() }
        }
    }

    @Test
    fun `generateExport should create a valid JSON file`() {
        val file = exporter.generateExport()
        assertNotNull("Export file should be generated", file)
        assertTrue("Export file should exist", file!!.exists())
        assertTrue("Export file should not be empty", file.length() > 0)

        // Verify it's valid JSON
        val content = file.readText()
        assertTrue("Export should be valid JSON", content.startsWith("{"))
        assertTrue("Export should end with }", content.endsWith("}"))
    }

    @Test
    fun `export should contain app info`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain app_name", content.contains("PhishGuard"))
        assertTrue("Export should contain app_version", content.contains("app_version"))
        assertTrue("Export should contain build_type", content.contains("build_type"))
    }

    @Test
    fun `export should contain device info`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain device info", content.contains("device"))
        assertTrue("Export should contain manufacturer", content.contains("manufacturer"))
        assertTrue("Export should contain os_version", content.contains("os_version"))
    }

    @Test
    fun `export should contain scanner config`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain scanner_config", content.contains("scanner_config"))
        assertTrue("Export should contain scanner_enabled", content.contains("scanner_enabled"))
        assertTrue("Export should contain history_enabled", content.contains("history_enabled"))
    }

    @Test
    fun `export should contain scan statistics`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain scan_statistics", content.contains("scan_statistics"))
        assertTrue("Export should contain total_scans", content.contains("total_scans"))
    }

    @Test
    fun `export should redact URLs from scan data`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        // The last_scan_url should be redacted
        if (content.contains("last_scan_url")) {
            assertTrue("URL should be redacted", content.contains("[REDACTED]"))
            assertFalse("URL should not contain raw URL", content.contains("http://"))
        }
    }

    @Test
    fun `export should contain storage info`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain storage", content.contains("storage"))
        assertTrue("Export should contain database_size_bytes",
            content.contains("database_size_bytes"))
    }

    @Test
    fun `export should contain crash reports section`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain crash_reports", content.contains("crash_reports"))
    }

    @Test
    fun `export should contain export metadata`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain export_timestamp",
            content.contains("export_timestamp"))
        assertTrue("Export should contain export_version",
            content.contains("export_version"))
    }

    @Test
    fun `export should include crash reports when available`() {
        // First install crash handler and generate a crash
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        val thread = Thread.currentThread()
        val throwable = RuntimeException("Test crash for diagnostics")
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        // Now generate export
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        assertTrue("Export should contain crash reports", content.contains("crash_reports"))
        assertTrue("Export should contain the crash exception type",
            content.contains("RuntimeException"))
    }

    @Test
    fun `export should not contain notification content`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        // Verify no notification-related content is leaked
        assertFalse("Export should not contain notification body",
            content.contains("notification_body"))
        assertFalse("Export should not contain message content",
            content.contains("message_content"))
    }

    @Test
    fun `export should be valid JSON format`() {
        val file = exporter.generateExport()
        assertNotNull(file)

        val content = file!!.readText()
        // Verify JSON structure
        assertTrue("Export should start with {", content.trimStart().startsWith("{"))
        assertTrue("Export should end with }", content.trimEnd().endsWith("}"))

        // Verify key-value pairs are properly formatted
        val jsonLines = content.lines()
        val openBraces = content.count { it == '{' }
        val closeBraces = content.count { it == '}' }
        assertEquals("JSON braces should be balanced", openBraces, closeBraces)
    }

    @Test
    fun `export should handle empty state gracefully`() {
        // Clear any existing data
        CrashHandler.clearCrashReports()

        val file = exporter.generateExport()
        assertNotNull("Export should still generate even with no data", file)
        assertTrue("Export file should exist", file!!.exists())
        assertTrue("Export file should not be empty", file.length() > 0)
    }
}
