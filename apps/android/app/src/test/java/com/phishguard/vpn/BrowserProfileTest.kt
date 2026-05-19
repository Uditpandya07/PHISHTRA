/**
 * Unit tests for BrowserProfile and BrowserDetector.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.1 (P8): Browser-Specific Handling
 *
 * Tests browser-specific configuration profiles and browser capability detection.
 * Covers all major browsers: Chrome, Firefox, Samsung Internet, Brave, and others.
 *
 * Quality Gates Verified:
 * - Unit test: BrowserProfile correctly identifies Chrome traffic
 * - Unit test: BrowserProfile correctly identifies Firefox traffic
 * - Unit test: Browser detection works for all major browsers
 * - Unit test: Browser-specific QUIC blocking rules
 * - Unit test: Browser-specific DoH blocking rules
 * - Unit test: Browser-specific DoT blocking rules
 * - Unit test: Browser capability detection (preconnect, HTTPS-only, shield, Samsung DNS)
 * - Unit test: Browser profile version info
 * - Unit test: Browser profile engine detection (Chromium-based, Gecko-based)
 * - Unit test: Combined DoH provider IPs from installed browsers
 * - Unit test: Browser profile ALL_PROFILES and PROFILE_MAP consistency
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.mockito.junit.MockitoJUnitRunner
import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager

/**
 * Unit tests for BrowserProfile data class and its companion object.
 *
 * Tests the browser-specific configuration profiles for all major browsers,
 * including Chrome, Firefox, Samsung Internet, Brave, and others.
 * Verifies that each profile has the correct blocking rules and capabilities.
 */
@RunWith(MockitoJUnitRunner::class)
class BrowserProfileTest {

    // ── Chrome Profile Tests ──────────────────────────────────────────────────

    @Test
    fun `chrome profile correctly identifies Chrome traffic`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME

        assertEquals("com.android.chrome", profile.packageName)
        assertEquals("Chrome", profile.displayName)
        assertTrue("Chrome should block QUIC", profile.blockQuic)
        assertTrue("Chrome should block DoH", profile.blockDoh)
        assertTrue("Chrome should block DoT", profile.blockDot)
        assertTrue("Chrome should handle speculative preconnect", profile.handleSpeculativePreconnect)
        assertFalse("Chrome should not handle HTTPS-only mode", profile.handleHttpsOnlyMode)
        assertFalse("Chrome should not handle shield compatibility", profile.handleShieldCompatibility)
        assertFalse("Chrome should not handle Samsung DNS", profile.samsungDnsHandling)
        assertTrue("Chrome should be Chromium-based", profile.isChromiumBased)
        assertFalse("Chrome should not be Gecko-based", profile.isGeckoBased)
        assertFalse("Chrome should not be Samsung browser", profile.isSamsungBrowser)
    }

    @Test
    fun `chrome profile has correct DoH provider IPs`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME

        val dohIps = profile.getAllDohProviderIps()
        assertTrue("Should block Cloudflare 1.1.1.1", dohIps.contains("1.1.1.1"))
        assertTrue("Should block Cloudflare 1.0.0.1", dohIps.contains("1.0.0.1"))
        assertTrue("Should block Google 8.8.8.8", dohIps.contains("8.8.8.8"))
        assertTrue("Should block Google 8.8.4.4", dohIps.contains("8.8.4.4"))
        assertTrue("Should block Quad9 9.9.9.9", dohIps.contains("9.9.9.9"))
        assertTrue("Should block OpenDNS 208.67.222.222", dohIps.contains("208.67.222.222"))
        assertTrue("Should block OpenDNS 208.67.220.220", dohIps.contains("208.67.220.220"))
    }

    @Test
    fun `chrome beta profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME_BETA

        assertEquals("com.chrome.beta", profile.packageName)
        assertEquals("Chrome Beta", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleSpeculativePreconnect)
    }

    @Test
    fun `chrome dev profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME_DEV

        assertEquals("com.chrome.dev", profile.packageName)
        assertEquals("Chrome Dev", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleSpeculativePreconnect)
    }

    @Test
    fun `chromium profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROMIUM

        assertEquals("org.chromium.chrome", profile.packageName)
        assertEquals("Chromium", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleSpeculativePreconnect)
        assertTrue(profile.isChromiumBased)
    }

    // ── Firefox Profile Tests ─────────────────────────────────────────────────

    @Test
    fun `firefox profile correctly identifies Firefox traffic`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.FIREFOX

        assertEquals("org.mozilla.firefox", profile.packageName)
        assertEquals("Firefox", profile.displayName)
        assertFalse("Firefox should not block QUIC by default", profile.blockQuic)
        assertTrue("Firefox should block DoH", profile.blockDoh)
        assertTrue("Firefox should block DoT", profile.blockDot)
        assertTrue("Firefox should handle HTTPS-only mode", profile.handleHttpsOnlyMode)
        assertFalse("Firefox should not handle speculative preconnect", profile.handleSpeculativePreconnect)
        assertFalse("Firefox should not handle shield compatibility", profile.handleShieldCompatibility)
        assertFalse("Firefox should not be Chromium-based", profile.isChromiumBased)
        assertTrue("Firefox should be Gecko-based", profile.isGeckoBased)
    }

    @Test
    fun `firefox profile has correct DoH provider IPs`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.FIREFOX

        val dohIps = profile.getAllDohProviderIps()
        assertTrue("Should block Cloudflare 1.1.1.1", dohIps.contains("1.1.1.1"))
        assertTrue("Should block Cloudflare 1.0.0.1", dohIps.contains("1.0.0.1"))
        // Firefox only uses Cloudflare by default, but standard DoH IPs include Google
        assertTrue("Should block Google 8.8.8.8 (standard)", dohIps.contains("8.8.8.8"))
    }

    @Test
    fun `firefox beta profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.FIREFOX_BETA

        assertEquals("org.mozilla.firefox_beta", profile.packageName)
        assertEquals("Firefox Beta", profile.displayName)
        assertFalse(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleHttpsOnlyMode)
    }

    @Test
    fun `firefox focus profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.FIREFOX_FOCUS

        assertEquals("org.mozilla.focus", profile.packageName)
        assertEquals("Firefox Focus", profile.displayName)
        assertFalse(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleHttpsOnlyMode)
        assertTrue(profile.isGeckoBased)
    }

    @Test
    fun `firefox klar profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.FIREFOX_KLAR

        assertEquals("org.mozilla.klar", profile.packageName)
        assertEquals("Firefox Klar", profile.displayName)
        assertFalse(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleHttpsOnlyMode)
        assertTrue(profile.isGeckoBased)
    }

    // ── Samsung Internet Profile Tests ────────────────────────────────────────

    @Test
    fun `samsung internet profile correctly identifies Samsung traffic`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.SAMSUNG_INTERNET

        assertEquals("com.samsung.android.browser", profile.packageName)
        assertEquals("Samsung Internet", profile.displayName)
        assertTrue("Samsung Internet should block QUIC", profile.blockQuic)
        assertTrue("Samsung Internet should block DoH", profile.blockDoh)
        assertTrue("Samsung Internet should block DoT", profile.blockDot)
        assertTrue("Samsung Internet should handle Samsung DNS", profile.samsungDnsHandling)
        assertTrue("Samsung Internet should handle Samsung QUIC", profile.samsungQuicHandling)
        assertTrue("Samsung Internet should be Samsung browser", profile.isSamsungBrowser)
        assertFalse("Samsung Internet should not be Chromium-based", profile.isChromiumBased)
        assertFalse("Samsung Internet should not be Gecko-based", profile.isGeckoBased)
    }

    @Test
    fun `samsung internet legacy profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.SAMSUNG_INTERNET_LEGACY

        assertEquals("com.sec.android.app.sbrowser", profile.packageName)
        assertEquals("Samsung Internet (Legacy)", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.samsungDnsHandling)
        assertTrue(profile.samsungQuicHandling)
        assertTrue(profile.isSamsungBrowser)
    }

    // ── Brave Profile Tests ───────────────────────────────────────────────────

    @Test
    fun `brave profile correctly identifies Brave traffic`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.BRAVE

        assertEquals("com.brave.browser", profile.packageName)
        assertEquals("Brave", profile.displayName)
        assertTrue("Brave should block QUIC", profile.blockQuic)
        assertTrue("Brave should block DoH", profile.blockDoh)
        assertTrue("Brave should block DoT", profile.blockDot)
        assertTrue("Brave should handle shield compatibility", profile.handleShieldCompatibility)
        assertTrue("Brave should handle HTTPS upgrading", profile.handleHttpsUpgrading)
        assertTrue("Brave should be Chromium-based", profile.isChromiumBased)
    }

    @Test
    fun `brave beta profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.BRAVE_BETA

        assertEquals("com.brave.browser_beta", profile.packageName)
        assertEquals("Brave Beta", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleShieldCompatibility)
        assertTrue(profile.handleHttpsUpgrading)
        assertTrue(profile.isChromiumBased)
    }

    // ── Other Browser Profile Tests ───────────────────────────────────────────

    @Test
    fun `edge profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.EDGE

        assertEquals("com.microsoft.emmx", profile.packageName)
        assertEquals("Edge", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleSpeculativePreconnect)
        assertTrue(profile.isChromiumBased)
    }

    @Test
    fun `opera profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.OPERA

        assertEquals("com.opera.browser", profile.packageName)
        assertEquals("Opera", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.isChromiumBased)
    }

    @Test
    fun `opera mini profile does not block QUIC`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.OPERA_MINI

        assertEquals("com.opera.mini.native", profile.packageName)
        assertEquals("Opera Mini", profile.displayName)
        assertFalse("Opera Mini should not block QUIC (uses proxy)", profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.isChromiumBased)
    }

    @Test
    fun `duckduckgo profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.DUCKDUCKGO

        assertEquals("com.duckduckgo.mobile.android", profile.packageName)
        assertEquals("DuckDuckGo", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
    }

    @Test
    fun `vivaldi profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.VIVALDI

        assertEquals("com.vivaldi.browser", profile.packageName)
        assertEquals("Vivaldi", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.isChromiumBased)
    }

    @Test
    fun `kiwi profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.KIWI

        assertEquals("com.kiwibrowser.browser", profile.packageName)
        assertEquals("Kiwi", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.handleSpeculativePreconnect)
        assertTrue(profile.isChromiumBased)
    }

    @Test
    fun `yandex profile has Yandex-specific DoH IPs`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.YANDEX

        assertEquals("com.yandex.browser", profile.packageName)
        assertEquals("Yandex", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)

        val dohIps = profile.getAllDohProviderIps()
        assertTrue("Should block Yandex DNS 77.88.8.8", dohIps.contains("77.88.8.8"))
        assertTrue("Should block Yandex DNS 77.88.8.1", dohIps.contains("77.88.8.1"))
    }

    @Test
    fun `ecosia profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.ECOSIA

        assertEquals("com.ecosia.android", profile.packageName)
        assertEquals("Ecosia", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
        assertTrue(profile.isChromiumBased)
    }

    @Test
    fun `default browser profile has correct configuration`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.DEFAULT_BROWSER

        assertEquals("com.android.browser", profile.packageName)
        assertEquals("Default Browser", profile.displayName)
        assertTrue(profile.blockQuic)
        assertTrue(profile.blockDoh)
    }

    // ── Profile Map and ALL_PROFILES Tests ────────────────────────────────────

    @Test
    fun `ALL_PROFILES contains all browser profiles`() = kotlinx.coroutines.runBlocking {
        val allProfiles = BrowserProfile.ALL_PROFILES

        assertTrue("Should contain Chrome", allProfiles.any { it.packageName == "com.android.chrome" })
        assertTrue("Should contain Chrome Beta", allProfiles.any { it.packageName == "com.chrome.beta" })
        assertTrue("Should contain Chrome Dev", allProfiles.any { it.packageName == "com.chrome.dev" })
        assertTrue("Should contain Chromium", allProfiles.any { it.packageName == "org.chromium.chrome" })
        assertTrue("Should contain Firefox", allProfiles.any { it.packageName == "org.mozilla.firefox" })
        assertTrue("Should contain Firefox Beta", allProfiles.any { it.packageName == "org.mozilla.firefox_beta" })
        assertTrue("Should contain Firefox Nightly", allProfiles.any { it.packageName == "org.mozilla.fenix" })
        assertTrue("Should contain Firefox Focus", allProfiles.any { it.packageName == "org.mozilla.focus" })
        assertTrue("Should contain Firefox Klar", allProfiles.any { it.packageName == "org.mozilla.klar" })
        assertTrue("Should contain Samsung Internet", allProfiles.any { it.packageName == "com.samsung.android.browser" })
        assertTrue("Should contain Samsung Internet Legacy", allProfiles.any { it.packageName == "com.sec.android.app.sbrowser" })
        assertTrue("Should contain Brave", allProfiles.any { it.packageName == "com.brave.browser" })
        assertTrue("Should contain Brave Beta", allProfiles.any { it.packageName == "com.brave.browser_beta" })
        assertTrue("Should contain Edge", allProfiles.any { it.packageName == "com.microsoft.emmx" })
        assertTrue("Should contain Edge Beta", allProfiles.any { it.packageName == "com.microsoft.emmx.beta" })
        assertTrue("Should contain Opera", allProfiles.any { it.packageName == "com.opera.browser" })
        assertTrue("Should contain Opera Mini", allProfiles.any { it.packageName == "com.opera.mini.native" })
        assertTrue("Should contain DuckDuckGo", allProfiles.any { it.packageName == "com.duckduckgo.mobile.android" })
        assertTrue("Should contain Vivaldi", allProfiles.any { it.packageName == "com.vivaldi.browser" })
        assertTrue("Should contain Kiwi", allProfiles.any { it.packageName == "com.kiwibrowser.browser" })
        assertTrue("Should contain Yandex", allProfiles.any { it.packageName == "com.yandex.browser" })
        assertTrue("Should contain Ecosia", allProfiles.any { it.packageName == "com.ecosia.android" })
        assertTrue("Should contain Google Search App", allProfiles.any { it.packageName == "com.google.android.apps.giant" })
        assertTrue("Should contain Default Browser", allProfiles.any { it.packageName == "com.android.browser" })
    }

    @Test
    fun `PROFILE_MAP contains all profiles from ALL_PROFILES`() = kotlinx.coroutines.runBlocking {
        val profileMap = BrowserProfile.PROFILE_MAP

        for (profile in BrowserProfile.ALL_PROFILES) {
            assertTrue(
                "PROFILE_MAP should contain ${profile.packageName}",
                profileMap.containsKey(profile.packageName)
            )
            assertEquals(
                "PROFILE_MAP[${profile.packageName}] should match profile",
                profile,
                profileMap[profile.packageName]
            )
        }
    }

    @Test
    fun `PROFILE_MAP has same size as ALL_PROFILES`() = kotlinx.coroutines.runBlocking {
        assertEquals(
            "PROFILE_MAP should have same size as ALL_PROFILES",
            BrowserProfile.ALL_PROFILES.size,
            BrowserProfile.PROFILE_MAP.size
        )
    }

    @Test
    fun `ALL_PROFILES has no duplicate package names`() = kotlinx.coroutines.runBlocking {
        val packageNames = BrowserProfile.ALL_PROFILES.map { it.packageName }
        val uniquePackageNames = packageNames.toSet()
        assertEquals(
            "ALL_PROFILES should not have duplicate package names",
            packageNames.size,
            uniquePackageNames.size
        )
    }

    // ── Browser Engine Detection Tests ────────────────────────────────────────

    @Test
    fun `chromium-based browsers are correctly identified`() = kotlinx.coroutines.runBlocking {
        val chromiumBrowsers = listOf(
            BrowserProfile.CHROME,
            BrowserProfile.CHROME_BETA,
            BrowserProfile.CHROME_DEV,
            BrowserProfile.CHROMIUM,
            BrowserProfile.EDGE,
            BrowserProfile.EDGE_BETA,
            BrowserProfile.BRAVE,
            BrowserProfile.BRAVE_BETA,
            BrowserProfile.VIVALDI,
            BrowserProfile.KIWI,
            BrowserProfile.OPERA,
            BrowserProfile.OPERA_MINI,
            BrowserProfile.ECOSIA
        )

        for (browser in chromiumBrowsers) {
            assertTrue(
                "${browser.displayName} should be Chromium-based",
                browser.isChromiumBased
            )
        }
    }

    @Test
    fun `gecko-based browsers are correctly identified`() = kotlinx.coroutines.runBlocking {
        val geckoBrowsers = listOf(
            BrowserProfile.FIREFOX,
            BrowserProfile.FIREFOX_BETA,
            BrowserProfile.FIREFOX_FENIX,
            BrowserProfile.FIREFOX_FOCUS,
            BrowserProfile.FIREFOX_KLAR
        )

        for (browser in geckoBrowsers) {
            assertTrue(
                "${browser.displayName} should be Gecko-based",
                browser.isGeckoBased
            )
        }
    }

    @Test
    fun `samsung browsers are correctly identified`() = kotlinx.coroutines.runBlocking {
        val samsungBrowsers = listOf(
            BrowserProfile.SAMSUNG_INTERNET,
            BrowserProfile.SAMSUNG_INTERNET_LEGACY
        )

        for (browser in samsungBrowsers) {
            assertTrue(
                "${browser.displayName} should be Samsung browser",
                browser.isSamsungBrowser
            )
        }
    }

    @Test
    fun `non-chromium browsers are not identified as chromium`() = kotlinx.coroutines.runBlocking {
        val nonChromiumBrowsers = listOf(
            BrowserProfile.FIREFOX,
            BrowserProfile.SAMSUNG_INTERNET,
            BrowserProfile.DUCKDUCKGO,
            BrowserProfile.DEFAULT_BROWSER
        )

        for (browser in nonChromiumBrowsers) {
            assertFalse(
                "${browser.displayName} should not be Chromium-based",
                browser.isChromiumBased
            )
        }
    }

    // ── Browser Capability Tests ──────────────────────────────────────────────

    @Test
    fun `chrome has speculative preconnect capability`() = kotlinx.coroutines.runBlocking {
        val browsersWithPreconnect = listOf(
            BrowserProfile.CHROME,
            BrowserProfile.CHROME_BETA,
            BrowserProfile.CHROME_DEV,
            BrowserProfile.CHROMIUM,
            BrowserProfile.EDGE,
            BrowserProfile.EDGE_BETA,
            BrowserProfile.KIWI,
            BrowserProfile.GOOGLE_SEARCH_APP
        )

        for (browser in browsersWithPreconnect) {
            assertTrue(
                "${browser.displayName} should handle speculative preconnect",
                browser.handleSpeculativePreconnect
            )
        }
    }

    @Test
    fun `firefox has HTTPS-only mode capability`() = kotlinx.coroutines.runBlocking {
        val browsersWithHttpsOnly = listOf(
            BrowserProfile.FIREFOX,
            BrowserProfile.FIREFOX_BETA,
            BrowserProfile.FIREFOX_FENIX,
            BrowserProfile.FIREFOX_FOCUS,
            BrowserProfile.FIREFOX_KLAR
        )

        for (browser in browsersWithHttpsOnly) {
            assertTrue(
                "${browser.displayName} should handle HTTPS-only mode",
                browser.handleHttpsOnlyMode
            )
        }
    }

    @Test
    fun `brave has shield compatibility capability`() = kotlinx.coroutines.runBlocking {
        val browsersWithShield = listOf(
            BrowserProfile.BRAVE,
            BrowserProfile.BRAVE_BETA
        )

        for (browser in browsersWithShield) {
            assertTrue(
                "${browser.displayName} should handle shield compatibility",
                browser.handleShieldCompatibility
            )
            assertTrue(
                "${browser.displayName} should handle HTTPS upgrading",
                browser.handleHttpsUpgrading
            )
        }
    }

    @Test
    fun `samsung internet has Samsung DNS capability`() = kotlinx.coroutines.runBlocking {
        val browsersWithSamsungDns = listOf(
            BrowserProfile.SAMSUNG_INTERNET,
            BrowserProfile.SAMSUNG_INTERNET_LEGACY
        )

        for (browser in browsersWithSamsungDns) {
            assertTrue(
                "${browser.displayName} should handle Samsung DNS",
                browser.samsungDnsHandling
            )
            assertTrue(
                "${browser.displayName} should handle Samsung QUIC",
                browser.samsungQuicHandling
            )
        }
    }

    // ── Browser Profile Version Info Tests ────────────────────────────────────

    @Test
    fun `browser profile version info defaults to zero and null`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME

        assertEquals("Default versionCode should be 0", 0, profile.versionCode)
        assertNull("Default versionName should be null", profile.versionName)
    }

    @Test
    fun `browser profile copy with version info works correctly`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME.copy(
            versionCode = 120,
            versionName = "120.0.6099.144"
        )

        assertEquals(120, profile.versionCode)
        assertEquals("120.0.6099.144", profile.versionName)
        assertTrue(profile.blockQuic) // Original properties preserved
        assertTrue(profile.blockDoh)
    }

    // ── Combined DoH Provider IP Tests ────────────────────────────────────────

    @Test
    fun `getAllDohProviderIps includes standard DoH IPs`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME

        val dohIps = profile.getAllDohProviderIps()
        assertTrue(dohIps.contains("1.1.1.1"))
        assertTrue(dohIps.contains("1.0.0.1"))
        assertTrue(dohIps.contains("8.8.8.8"))
        assertTrue(dohIps.contains("8.8.4.4"))
        assertTrue(dohIps.contains("9.9.9.9"))
        assertTrue(dohIps.contains("208.67.222.222"))
        assertTrue(dohIps.contains("208.67.220.220"))
    }

    @Test
    fun `getAllDohProviderIps includes browser-specific DoH IPs`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.YANDEX

        val dohIps = profile.getAllDohProviderIps()
        assertTrue("Should include Yandex-specific IP", dohIps.contains("77.88.8.8"))
        assertTrue("Should include Yandex-specific IP", dohIps.contains("77.88.8.1"))
    }

    @Test
    fun `getAllDohProviderIps does not have duplicates`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME

        val dohIps = profile.getAllDohProviderIps()
        assertEquals(
            "Should not have duplicate IPs",
            dohIps.size,
            dohIps.toSet().size
        )
    }

    // ── Browser Profile toString Tests ────────────────────────────────────────

    @Test
    fun `browser profile toString includes key information`() = kotlinx.coroutines.runBlocking {
        val profile = BrowserProfile.CHROME.copy(
            versionCode = 120,
            versionName = "120.0.6099.144"
        )

        val str = profile.toString()
        assertTrue("toString should include packageName", str.contains("com.android.chrome"))
        assertTrue("toString should include displayName", str.contains("Chrome"))
        assertTrue("toString should include blockQuic", str.contains("blockQuic=true"))
        assertTrue("toString should include blockDoh", str.contains("blockDoh=true"))
        assertTrue("toString should include version", str.contains("120.0.6099.144"))
    }

    // ── Browser Profile isInstalled Tests (requires mock Context) ─────────────

    @Test
    fun `isInstalled returns true when package is found`() = kotlinx.coroutines.runBlocking {
        val mockContext = mock(Context::class.java)
        val mockPackageManager = mock(PackageManager::class.java)
        val mockPackageInfo = PackageInfo()

        `when`(mockContext.packageManager).thenReturn(mockPackageManager)
        `when`(mockPackageManager.getPackageInfo("com.android.chrome", 0)).thenReturn(mockPackageInfo)

        val profile = BrowserProfile.CHROME
        assertTrue(profile.isInstalled(mockContext))
    }

    @Test
    fun `isInstalled returns false when package is not found`() = kotlinx.coroutines.runBlocking {
        val mockContext = mock(Context::class.java)
        val mockPackageManager = mock(PackageManager::class.java)

        `when`(mockContext.packageManager).thenReturn(mockPackageManager)
        `when`(mockPackageManager.getPackageInfo("com.android.chrome", 0))
            .thenThrow(PackageManager.NameNotFoundException())

        val profile = BrowserProfile.CHROME
        assertFalse(profile.isInstalled(mockContext))
    }

    @Test
    fun `getVersionInfo returns null when package is not found`() = kotlinx.coroutines.runBlocking {
        val mockContext = mock(Context::class.java)
        val mockPackageManager = mock(PackageManager::class.java)

        `when`(mockContext.packageManager).thenReturn(mockPackageManager)
        `when`(mockPackageManager.getPackageInfo("com.android.chrome", 0))
            .thenThrow(PackageManager.NameNotFoundException())

        val profile = BrowserProfile.CHROME
        assertNull(profile.getVersionInfo(mockContext))
    }

    @Test
    fun `getVersionInfo returns version info when package is found`() = kotlinx.coroutines.runBlocking {
        val mockContext = mock(Context::class.java)
        val mockPackageManager = mock(PackageManager::class.java)
        val mockPackageInfo = PackageInfo().apply {
            versionCode = 120
            versionName = "120.0.6099.144"
        }

        `when`(mockContext.packageManager).thenReturn(mockPackageManager)
        `when`(mockPackageManager.getPackageInfo("com.android.chrome", 0)).thenReturn(mockPackageInfo)

        val profile = BrowserProfile.CHROME
        val versionInfo = profile.getVersionInfo(mockContext)
        assertNotNull(versionInfo)
        assertEquals(120, versionInfo?.first)
        assertEquals("120.0.6099.144", versionInfo?.second)
    }
}
