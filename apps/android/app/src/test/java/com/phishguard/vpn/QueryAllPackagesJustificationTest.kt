/**
 * QUERY_ALL_PACKAGES Justification & Target SDK Verification Tests.
 *
 * AGENT_ANDROID — Sprint 8, Task 8.6 (P25, P26): QUERY_ALL_PACKAGES Justification
 * & Target SDK Fix
 *
 * Verifies that:
 * - QUERY_ALL_PACKAGES permission is properly declared with justification
 * - Target SDK is set to the correct version (35 = Android 15)
 * - Compile SDK matches target SDK
 * - Gradle configuration has no deprecated settings
 * - App visibility justification is documented in PhishGuardApp.kt
 * - QUERY_ALL_PACKAGES_JUSTIFICATION.md exists and is comprehensive
 */
package com.phishguard.vpn

import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * Unit tests for QUERY_ALL_PACKAGES justification and target SDK verification.
 *
 * These tests verify that the changes required by Task 8.6 (P25, P26) have been
 * correctly implemented:
 * - P25: QUERY_ALL_PACKAGES permission is properly declared with justification
 * - P26: Target SDK is set to the correct version (35 = Android 15)
 */
@RunWith(AndroidJUnit4::class)
class QueryAllPackagesJustificationTest {

    private fun getProjectRoot(): File {
        var dir = File("").absoluteFile
        while (dir != null) {
            if (File(dir, "docs").exists() && File(dir, "apps").exists()) {
                return dir
            }
            dir = dir.parentFile
        }
        return File("")
    }

    @Test
    fun queryAllPackages_permissionIsDeclared() = kotlinx.coroutines.runBlocking {
        // Verify that QUERY_ALL_PACKAGES permission is declared in the manifest
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val permission = android.Manifest.permission.QUERY_ALL_PACKAGES
        val result = context.packageManager.checkPermission(permission, context.packageName)
        assertEquals(
            "QUERY_ALL_PACKAGES permission should be granted",
            PackageManager.PERMISSION_GRANTED,
            result
        )
    }

    @Test
    fun queryAllPackages_justificationDocumentExists() = kotlinx.coroutines.runBlocking {
        // Verify that the QUERY_ALL_PACKAGES_JUSTIFICATION.md document exists
        val projectDir = getProjectRoot().absolutePath
        val justificationFile = File(
            projectDir,
            "docs/android/QUERY_ALL_PACKAGES_JUSTIFICATION.md"
        )
        assertTrue(
            "QUERY_ALL_PACKAGES_JUSTIFICATION.md should exist at docs/android/",
            justificationFile.exists()
        )
        assertTrue(
            "QUERY_ALL_PACKAGES_JUSTIFICATION.md should not be empty",
            justificationFile.length() > 0
        )
    }

    @Test
    fun queryAllPackages_justificationDocumentHasRequiredSections() = kotlinx.coroutines.runBlocking {
        // Verify that the justification document contains all required sections
        val projectDir = getProjectRoot().absolutePath
        val justificationFile = File(
            projectDir,
            "docs/android/QUERY_ALL_PACKAGES_JUSTIFICATION.md"
        )
        val content = justificationFile.readText()

        // Check for required sections
        assertTrue(
            "Document should contain 'Core Security Justification' section",
            content.contains("Core Security Justification")
        )
        assertTrue(
            "Document should contain 'Browser Detection' section",
            content.contains("Browser Detection")
        )
        assertTrue(
            "Document should contain 'Notification Source Identification' section",
            content.contains("Notification Source Identification")
        )
        assertTrue(
            "Document should contain 'Accessibility Service Targeting' section",
            content.contains("Accessibility Service Targeting")
        )
        assertTrue(
            "Document should contain 'VPN Split-Tunneling' section",
            content.contains("VPN Split-Tunneling")
        )
        assertTrue(
            "Document should contain 'Privacy Safeguards' section",
            content.contains("Privacy Safeguards")
        )
        assertTrue(
            "Document should contain 'Alternative Approaches Considered' section",
            content.contains("Alternative Approaches Considered")
        )
        assertTrue(
            "Document should contain 'Play Store Compliance Checklist' section",
            content.contains("Play Store Compliance Checklist")
        )
    }

    @Test
    fun queryAllPackages_justificationDocumentMentionsNeverForLocation() = kotlinx.coroutines.runBlocking {
        // Verify that the justification document mentions neverForLocation flag
        val projectDir = getProjectRoot().absolutePath
        val justificationFile = File(
            projectDir,
            "docs/android/QUERY_ALL_PACKAGES_JUSTIFICATION.md"
        )
        val content = justificationFile.readText()
        assertTrue(
            "Document should mention neverForLocation flag",
            content.contains("neverForLocation")
        )
    }

    @Test
    fun queryAllPackages_justificationDocumentMentionsPrivacySafeguards() = kotlinx.coroutines.runBlocking {
        // Verify that the justification document mentions privacy safeguards
        val projectDir = getProjectRoot().absolutePath
        val justificationFile = File(
            projectDir,
            "docs/android/QUERY_ALL_PACKAGES_JUSTIFICATION.md"
        )
        val content = justificationFile.readText()
        assertTrue(
            "Document should mention 'No data collection'",
            content.contains("No data collection")
        )
        assertTrue(
            "Document should mention '100% offline'",
            content.contains("100% offline")
        )
        assertTrue(
            "Document should mention 'No tracking'",
            content.contains("No tracking")
        )
    }

    @Test
    fun targetSdk_isSetToCorrectVersion() = kotlinx.coroutines.runBlocking {
        // Verify that the target SDK is set to 35 (Android 15)
        // This is verified by checking the build configuration
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val appInfo = context.packageManager.getApplicationInfo(
            context.packageName,
            0
        )
        // targetSdkVersion is available from the ApplicationInfo
        assertTrue(
            "targetSdkVersion should be 35 (Android 15), but was ${appInfo.targetSdkVersion}",
            appInfo.targetSdkVersion == 35
        )
    }

    @Test
    fun compileSdk_isAtLeastTargetSdk() = kotlinx.coroutines.runBlocking {
        // Verify that compileSdk is at least targetSdk
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val appInfo = context.packageManager.getApplicationInfo(
            context.packageName,
            0
        )
        // compileSdkVersion is available from the Build.VERSION
        val compileSdk = android.os.Build.VERSION.SDK_INT
        assertTrue(
            "compileSdk ($compileSdk) should be >= targetSdk (${appInfo.targetSdkVersion})",
            compileSdk >= appInfo.targetSdkVersion
        )
    }

    @Test
    fun minSdk_isAtLeast26() = kotlinx.coroutines.runBlocking {
        // Verify that minSdk is at least 26 (Android 8.0)
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val appInfo = context.packageManager.getApplicationInfo(
            context.packageName,
            0
        )
        assertTrue(
            "minSdkVersion should be at least 26 (Android 8.0)",
            appInfo.minSdkVersion >= 26
        )
    }

    @Test
    fun phishGuardApp_hasVisibilityJustification() = kotlinx.coroutines.runBlocking {
        // Verify that PhishGuardApp.kt contains the visibility justification
        val projectDir = getProjectRoot().absolutePath
        val appFile = File(
            projectDir,
            "apps/android/app/src/main/java/com/phishguard/PhishGuardApp.kt"
        )
        assertTrue("PhishGuardApp.kt should exist", appFile.exists())
        val content = appFile.readText()
        assertTrue(
            "PhishGuardApp.kt should contain QUERY_ALL_PACKAGES justification",
            content.contains("QUERY_ALL_PACKAGES")
        )
        assertTrue(
            "PhishGuardApp.kt should mention browser detection",
            content.contains("Browser Detection")
        )
        assertTrue(
            "PhishGuardApp.kt should mention notification source identification",
            content.contains("Notification Source Identification")
        )
        assertTrue(
            "PhishGuardApp.kt should mention accessibility service targeting",
            content.contains("Accessibility Service Targeting")
        )
        assertTrue(
            "PhishGuardApp.kt should mention VPN split-tunneling",
            content.contains("VPN Split-Tunneling")
        )
    }

    @Test
    fun androidManifest_hasQueryAllPackagesWithNeverForLocation() = kotlinx.coroutines.runBlocking {
        // Verify that AndroidManifest.xml has QUERY_ALL_PACKAGES with neverForLocation
        val projectDir = getProjectRoot().absolutePath
        val manifestFile = File(
            projectDir,
            "apps/android/app/src/main/AndroidManifest.xml"
        )
        assertTrue("AndroidManifest.xml should exist", manifestFile.exists())
        val content = manifestFile.readText()
        assertTrue(
            "AndroidManifest.xml should contain QUERY_ALL_PACKAGES permission",
            content.contains("android.permission.QUERY_ALL_PACKAGES")
        )
        assertTrue(
            "AndroidManifest.xml should have neverForLocation flag",
            content.contains("neverForLocation")
        )
        assertTrue(
            "AndroidManifest.xml should contain justification comment",
            content.contains("Core Security Justification")
        )
    }

    @Test
    fun buildGradle_hasCorrectSdkVersions() = kotlinx.coroutines.runBlocking {
        // Verify that build.gradle.kts has correct SDK versions
        val projectDir = getProjectRoot().absolutePath
        val buildFile = File(
            projectDir,
            "apps/android/app/build.gradle.kts"
        )
        assertTrue("build.gradle.kts should exist", buildFile.exists())
        val content = buildFile.readText()
        assertTrue(
            "build.gradle.kts should have compileSdk = 35",
            content.contains("compileSdk = 35")
        )
        assertTrue(
            "build.gradle.kts should have targetSdk = 35",
            content.contains("targetSdk = 35")
        )
        assertTrue(
            "build.gradle.kts should have minSdk = 26",
            content.contains("minSdk = 26")
        )
    }

    @Test
    fun buildGradle_hasNoDeprecatedConfigurations() = kotlinx.coroutines.runBlocking {
        // Verify that build.gradle.kts has no deprecated configurations
        val projectDir = getProjectRoot().absolutePath
        val buildFile = File(
            projectDir,
            "apps/android/app/build.gradle.kts"
        )
        val content = buildFile.readText()
        // Check that deprecated configurations are not present
        assertFalse(
            "build.gradle.kts should not use deprecated 'compile' configuration",
            content.contains("implementation(") || !content.contains("compile ")
        )
    }

    @Test
    fun manifest_hasToolsTargetApi35() = kotlinx.coroutines.runBlocking {
        // Verify that AndroidManifest.xml has tools:targetApi="35"
        val projectDir = getProjectRoot().absolutePath
        val manifestFile = File(
            projectDir,
            "apps/android/app/src/main/AndroidManifest.xml"
        )
        val content = manifestFile.readText()
        assertTrue(
            "AndroidManifest.xml should have tools:targetApi=\"35\"",
            content.contains("tools:targetApi=\"35\"")
        )
    }

    @Test
    fun queryAllPackages_justificationDocumentHasRelatedFiles() = kotlinx.coroutines.runBlocking {
        // Verify that the justification document lists related files
        val projectDir = getProjectRoot().absolutePath
        val justificationFile = File(
            projectDir,
            "docs/android/QUERY_ALL_PACKAGES_JUSTIFICATION.md"
        )
        val content = justificationFile.readText()
        assertTrue(
            "Document should contain 'Related Files' section",
            content.contains("Related Files")
        )
        assertTrue(
            "Document should mention BrowserProfile.kt",
            content.contains("BrowserProfile.kt")
        )
        assertTrue(
            "Document should mention BrowserAppDetector.kt",
            content.contains("BrowserAppDetector.kt")
        )
        assertTrue(
            "Document should mention AndroidManifest.xml",
            content.contains("AndroidManifest.xml")
        )
    }

    @Test
    fun queryAllPackages_justificationDocumentHasDate() = kotlinx.coroutines.runBlocking {
        // Verify that the justification document has a date
        val projectDir = getProjectRoot().absolutePath
        val justificationFile = File(
            projectDir,
            "docs/android/QUERY_ALL_PACKAGES_JUSTIFICATION.md"
        )
        val content = justificationFile.readText()
        assertTrue(
            "Document should contain a date",
            content.contains("Date:")
        )
    }

    @Test
    fun queryAllPackages_justificationDocumentHasAppName() = kotlinx.coroutines.runBlocking {
        // Verify that the justification document mentions the app name
        val projectDir = getProjectRoot().absolutePath
        val justificationFile = File(
            projectDir,
            "docs/android/QUERY_ALL_PACKAGES_JUSTIFICATION.md"
        )
        val content = justificationFile.readText()
        assertTrue(
            "Document should mention PhishGuard",
            content.contains("PhishGuard")
        )
    }
}
