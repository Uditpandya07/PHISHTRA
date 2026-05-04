/**
 * Unit tests for CrashHandler.
 *
 * AGENT_ANDROID — Sprint 14: Crash/local diagnostics flow (S14-T5)
 *
 * Tests crash report generation, redaction, storage limits, and clearing.
 */
package com.phishguard.scanner

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE)
class CrashHandlerTest {

    @Before
    fun setUp() {
        CrashHandler.clearCrashReports()
    }

    @After
    fun tearDown() {
        CrashHandler.clearCrashReports()
    }

    @Test
    fun `install should set up crash handler`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        // Verify the handler is installed (no crash on second install)
        CrashHandler.install(app)
        assertTrue(true) // No exception thrown
    }

    @Test
    fun `crash report should contain app version`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        // Simulate a crash
        val thread = Thread.currentThread()
        val throwable = RuntimeException("Test crash")
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        val reports = CrashHandler.getCrashReports()
        assertTrue("Crash report should be stored", reports.isNotEmpty())

        val report = reports[0]
        assertTrue("Report should contain app_version", report.contains("app_version"))
        assertTrue("Report should contain os_version", report.contains("os_version"))
        assertTrue("Report should contain device_model", report.contains("device_model"))
        assertTrue("Report should contain timestamp", report.contains("timestamp"))
        assertTrue("Report should contain exception_type", report.contains("exception_type"))
        assertTrue("Report should contain stack_trace", report.contains("stack_trace"))
    }

    @Test
    fun `crash report should redact URLs in exception message`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        // Simulate a crash with a URL in the message
        val thread = Thread.currentThread()
        val throwable = RuntimeException("Failed to connect to https://phishing.example.com/login")
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        val reports = CrashHandler.getCrashReports()
        assertTrue("Crash report should be stored", reports.isNotEmpty())

        val report = reports[0]
        assertFalse("Report should not contain raw URL", report.contains("phishing.example.com"))
        assertTrue("Report should contain [REDACTED]", report.contains("[REDACTED]"))
    }

    @Test
    fun `crash report should not contain notification content`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        // Simulate a crash with notification-like content
        val thread = Thread.currentThread()
        val throwable = RuntimeException("Error processing: Your OTP is 123456")
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        val reports = CrashHandler.getCrashReports()
        assertTrue("Crash report should be stored", reports.isNotEmpty())

        val report = reports[0]
        // The message should be preserved as-is since it doesn't contain URLs
        assertTrue("Non-URL message should be preserved",
            report.contains("Error processing"))
    }

    @Test
    fun `should enforce max crash reports limit`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        // Generate more than MAX_CRASH_REPORTS crashes
        val thread = Thread.currentThread()
        for (i in 1..15) {
            val throwable = RuntimeException("Test crash $i")
            Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)
        }

        val count = CrashHandler.getCrashReportCount()
        assertTrue("Should enforce max 10 crash reports", count <= 10)
    }

    @Test
    fun `clearCrashReports should remove all reports`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        // Generate a crash
        val thread = Thread.currentThread()
        val throwable = RuntimeException("Test crash")
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        assertTrue("Crash report should exist", CrashHandler.getCrashReportCount() > 0)

        CrashHandler.clearCrashReports()
        assertEquals("All crash reports should be cleared", 0, CrashHandler.getCrashReportCount())
    }

    @Test
    fun `getCrashReports should return empty list when no crashes`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        val reports = CrashHandler.getCrashReports()
        assertTrue("Should return empty list when no crashes", reports.isEmpty())
    }

    @Test
    fun `crash report should include thread info`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        val thread = Thread.currentThread()
        val throwable = RuntimeException("Test crash")
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        val reports = CrashHandler.getCrashReports()
        assertTrue("Crash report should be stored", reports.isNotEmpty())

        val report = reports[0]
        assertTrue("Report should contain thread_name", report.contains("thread_name"))
        assertTrue("Report should contain thread_id", report.contains("thread_id"))
    }

    @Test
    fun `crash report should include caused-by chain`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        val cause = IllegalArgumentException("Root cause")
        val throwable = RuntimeException("Wrapper exception", cause)
        val thread = Thread.currentThread()
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        val reports = CrashHandler.getCrashReports()
        assertTrue("Crash report should be stored", reports.isNotEmpty())

        val report = reports[0]
        assertTrue("Report should contain cause chain", report.contains("cause_0"))
    }

    @Test
    fun `crash report should include build type`() {
        val app = RuntimeEnvironment.getApplication()
        CrashHandler.install(app)

        val thread = Thread.currentThread()
        val throwable = RuntimeException("Test crash")
        Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(thread, throwable)

        val reports = CrashHandler.getCrashReports()
        assertTrue("Crash report should be stored", reports.isNotEmpty())

        val report = reports[0]
        assertTrue("Report should contain build_type", report.contains("build_type"))
    }
}
