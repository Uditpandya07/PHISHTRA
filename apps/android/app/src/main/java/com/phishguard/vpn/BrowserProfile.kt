/**
 * Browser-specific configuration profiles for Phishtra VPN service.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.1 (P8): Browser-Specific Handling
 *
 * Provides browser-specific configuration profiles that tailor VPN packet
 * interception rules for each major browser. Each profile defines:
 * - Which protocols to block (QUIC, DoH, DoT)
 * - Which IP addresses to block (DoH providers)
 * - Browser-specific behaviors (speculative preconnect, HTTPS-only mode, etc.)
 * - Browser-specific quirks and workarounds
 *
 * Supported browsers:
 * - Chrome (and Chromium variants): QUIC block, DoH block, speculative preconnect
 * - Firefox: DoH block, HTTPS-only mode
 * - Samsung Internet: Samsung DNS, Samsung QUIC
 * - Brave: Shield compatibility, HTTPS upgrading
 * - WebView: App-level interception
 *
 * Privacy: No browser content is inspected. Only protocol-level characteristics
 * (QUIC, DoH, DoT) are used to identify browser traffic. No browsing history
 * or user data is collected.
 */
package com.phishguard.vpn

import android.content.Context
import android.content.pm.PackageManager
import android.util.Log

/**
 * Browser-specific configuration profile.
 *
 * Each profile defines the interception rules and behaviors needed to
 * properly handle traffic from a specific browser. The VPN packet forwarder
 * uses these profiles to apply browser-specific blocking rules.
 *
 * @property packageName The Android package name of the browser.
 * @property displayName Human-readable browser name for logging and UI.
 * @property blockQuic Whether to block QUIC (UDP 443) for this browser.
 * @property blockDoh Whether to block DNS-over-HTTPS for this browser.
 * @property blockDot Whether to block DNS-over-TLS for this browser.
 * @property dohProviderIps Additional DoH provider IPs specific to this browser.
 * @property handleSpeculativePreconnect Whether to handle Chrome's speculative preconnect.
 * @property handleHttpsOnlyMode Whether to handle Firefox's HTTPS-only mode.
 * @property handleShieldCompatibility Whether to handle Brave's shield compatibility.
 * @property handleHttpsUpgrading Whether to handle HTTPS upgrading.
 * @property samsungDnsHandling Whether Samsung-specific DNS handling is needed.
 * @property samsungQuicHandling Whether Samsung-specific QUIC handling is needed.
 * @property webViewInterception Whether WebView app-level interception is needed.
 * @property versionCode The version code of the installed browser (0 if not installed).
 * @property versionName The version name of the installed browser (null if not installed).
 */
data class BrowserProfile(
    val packageName: String,
    val displayName: String,
    val blockQuic: Boolean = false,
    val blockDoh: Boolean = false,
    val blockDot: Boolean = false,
    val dohProviderIps: Set<String> = emptySet(),
    val handleSpeculativePreconnect: Boolean = false,
    val handleHttpsOnlyMode: Boolean = false,
    val handleShieldCompatibility: Boolean = false,
    val handleHttpsUpgrading: Boolean = false,
    val samsungDnsHandling: Boolean = false,
    val samsungQuicHandling: Boolean = false,
    val webViewInterception: Boolean = false,
    val handleCustomTabsInterception: Boolean = false,
    val enableEnhancedQuicMitigation: Boolean = false,
    val handleIsolatedRenderers: Boolean = false,
    val versionCode: Int = 0,
    val versionName: String? = null
) {
    companion object {
        private const val TAG = "BrowserProfile"

        // ── Chrome / Chromium Profiles ──────────────────────────────────────────

        /** Chrome stable profile. */
        val CHROME = BrowserProfile(
            packageName = "com.android.chrome",
            displayName = "Chrome",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",  // Cloudflare (Chrome default DoH)
                "8.8.8.8", "8.8.4.4"   // Google (alternative DoH)
            ),
            handleSpeculativePreconnect = true,
            handleCustomTabsInterception = true,
            enableEnhancedQuicMitigation = true,
            handleIsolatedRenderers = true
        )

        /** Chrome Beta profile. */
        val CHROME_BETA = BrowserProfile(
            packageName = "com.chrome.beta",
            displayName = "Chrome Beta",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleSpeculativePreconnect = true
        )

        /** Chrome Dev profile. */
        val CHROME_DEV = BrowserProfile(
            packageName = "com.chrome.dev",
            displayName = "Chrome Dev",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleSpeculativePreconnect = true
        )

        /** Chromium open-source profile. */
        val CHROMIUM = BrowserProfile(
            packageName = "org.chromium.chrome",
            displayName = "Chromium",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleSpeculativePreconnect = true
        )

        // ── Firefox Profiles ────────────────────────────────────────────────────

        /** Firefox stable profile. */
        val FIREFOX = BrowserProfile(
            packageName = "org.mozilla.firefox",
            displayName = "Firefox",
            blockQuic = false,  // Firefox doesn't use QUIC by default
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1"  // Cloudflare (Firefox default DoH)
            ),
            handleHttpsOnlyMode = true
        )

        /** Firefox Beta profile. */
        val FIREFOX_BETA = BrowserProfile(
            packageName = "org.mozilla.firefox_beta",
            displayName = "Firefox Beta",
            blockQuic = false,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1"
            ),
            handleHttpsOnlyMode = true
        )

        /** Firefox Fenix (Nightly) profile. */
        val FIREFOX_FENIX = BrowserProfile(
            packageName = "org.mozilla.fenix",
            displayName = "Firefox Nightly",
            blockQuic = false,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1"
            ),
            handleHttpsOnlyMode = true
        )

        /** Firefox Focus profile. */
        val FIREFOX_FOCUS = BrowserProfile(
            packageName = "org.mozilla.focus",
            displayName = "Firefox Focus",
            blockQuic = false,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1"
            ),
            handleHttpsOnlyMode = true
        )

        /** Firefox Klar profile. */
        val FIREFOX_KLAR = BrowserProfile(
            packageName = "org.mozilla.klar",
            displayName = "Firefox Klar",
            blockQuic = false,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1"
            ),
            handleHttpsOnlyMode = true
        )

        // ── Samsung Internet Profile ────────────────────────────────────────────

        /** Samsung Internet profile. */
        val SAMSUNG_INTERNET = BrowserProfile(
            packageName = "com.samsung.android.browser",
            displayName = "Samsung Internet",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",  // Cloudflare
                "8.8.8.8", "8.8.4.4"   // Google
            ),
            samsungDnsHandling = true,
            samsungQuicHandling = true
        )

        /** Samsung Internet (legacy) profile. */
        val SAMSUNG_INTERNET_LEGACY = BrowserProfile(
            packageName = "com.sec.android.app.sbrowser",
            displayName = "Samsung Internet (Legacy)",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            samsungDnsHandling = true,
            samsungQuicHandling = true
        )

        // ── Brave Profile ───────────────────────────────────────────────────────

        /** Brave browser profile. */
        val BRAVE = BrowserProfile(
            packageName = "com.brave.browser",
            displayName = "Brave",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",  // Cloudflare
                "8.8.8.8", "8.8.4.4"   // Google
            ),
            handleShieldCompatibility = true,
            handleHttpsUpgrading = true
        )

        /** Brave Beta profile. */
        val BRAVE_BETA = BrowserProfile(
            packageName = "com.brave.browser_beta",
            displayName = "Brave Beta",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleShieldCompatibility = true,
            handleHttpsUpgrading = true
        )

        // ── Other Browser Profiles ──────────────────────────────────────────────

        /** Microsoft Edge profile. */
        val EDGE = BrowserProfile(
            packageName = "com.microsoft.emmx",
            displayName = "Edge",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleSpeculativePreconnect = true
        )

        /** Microsoft Edge Beta profile. */
        val EDGE_BETA = BrowserProfile(
            packageName = "com.microsoft.emmx.beta",
            displayName = "Edge Beta",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleSpeculativePreconnect = true
        )

        /** Opera browser profile. */
        val OPERA = BrowserProfile(
            packageName = "com.opera.browser",
            displayName = "Opera",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            )
        )

        /** Opera Mini profile. */
        val OPERA_MINI = BrowserProfile(
            packageName = "com.opera.mini.native",
            displayName = "Opera Mini",
            blockQuic = false,  // Opera Mini uses proxy servers
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            )
        )

        /** DuckDuckGo browser profile. */
        val DUCKDUCKGO = BrowserProfile(
            packageName = "com.duckduckgo.mobile.android",
            displayName = "DuckDuckGo",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1"
            )
        )

        /** Vivaldi browser profile. */
        val VIVALDI = BrowserProfile(
            packageName = "com.vivaldi.browser",
            displayName = "Vivaldi",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            )
        )

        /** Kiwi browser profile. */
        val KIWI = BrowserProfile(
            packageName = "com.kiwibrowser.browser",
            displayName = "Kiwi",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleSpeculativePreconnect = true
        )

        /** Yandex browser profile. */
        val YANDEX = BrowserProfile(
            packageName = "com.yandex.browser",
            displayName = "Yandex",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4",
                "77.88.8.8", "77.88.8.1"  // Yandex DNS
            )
        )

        /** Ecosia browser profile. */
        val ECOSIA = BrowserProfile(
            packageName = "com.ecosia.android",
            displayName = "Ecosia",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            )
        )

        /** Google Search App (Android System WebView fallback) profile. */
        val GOOGLE_SEARCH_APP = BrowserProfile(
            packageName = "com.google.android.apps.giant",
            displayName = "Google Search App",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            ),
            handleSpeculativePreconnect = true
        )

        /** Default browser (AOSP) profile. */
        val DEFAULT_BROWSER = BrowserProfile(
            packageName = "com.android.browser",
            displayName = "Default Browser",
            blockQuic = true,
            blockDoh = true,
            blockDot = true,
            dohProviderIps = setOf(
                "1.1.1.1", "1.0.0.1",
                "8.8.8.8", "8.8.4.4"
            )
        )

        /**
         * All known browser profiles.
         *
         * This list is used for browser detection and capability analysis.
         * Profiles are ordered by priority (most common browsers first).
         */
        val ALL_PROFILES: List<BrowserProfile> = listOf(
            CHROME, CHROME_BETA, CHROME_DEV, CHROMIUM,
            FIREFOX, FIREFOX_BETA, FIREFOX_FENIX, FIREFOX_FOCUS, FIREFOX_KLAR,
            SAMSUNG_INTERNET, SAMSUNG_INTERNET_LEGACY,
            BRAVE, BRAVE_BETA,
            EDGE, EDGE_BETA,
            OPERA, OPERA_MINI,
            DUCKDUCKGO,
            VIVALDI,
            KIWI,
            YANDEX,
            ECOSIA,
            GOOGLE_SEARCH_APP,
            DEFAULT_BROWSER
        )

        /**
         * Map of package name to browser profile for fast lookup.
         */
        val PROFILE_MAP: Map<String, BrowserProfile> = ALL_PROFILES.associateBy { it.packageName }
    }

    /**
     * Check if this browser is installed on the device.
     *
     * @param context The application context.
     * @return true if the browser is installed.
     */
    fun isInstalled(context: Context): Boolean {
        return try {
            val packageInfo = context.packageManager.getPackageInfo(packageName, 0)
            packageInfo != null
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
    }

    /**
     * Get the version info for this browser if installed.
     *
     * @param context The application context.
     * @return A pair of (versionCode, versionName), or null if not installed.
     */
    fun getVersionInfo(context: Context): Pair<Int, String>? {
        return try {
            val packageInfo = context.packageManager.getPackageInfo(packageName, 0)
            Pair(packageInfo.versionCode, packageInfo.versionName ?: "unknown")
        } catch (e: PackageManager.NameNotFoundException) {
            null
        }
    }

    /**
     * Check if this browser is a Chromium-based browser.
     *
     * Chromium-based browsers typically use QUIC and have similar
     * DoH provider configurations.
     */
    val isChromiumBased: Boolean
        get() = packageName.contains("chrome", ignoreCase = true) ||
                packageName.contains("chromium", ignoreCase = true) ||
                packageName.contains("edg", ignoreCase = true) ||
                packageName.contains("emmx", ignoreCase = true) ||
                displayName.contains("edge", ignoreCase = true) ||
                packageName.contains("brave", ignoreCase = true) ||
                packageName.contains("vivaldi", ignoreCase = true) ||
                packageName.contains("kiwi", ignoreCase = true) ||
                packageName.contains("opera", ignoreCase = true) ||
                packageName.contains("ecosia", ignoreCase = true)

    /**
     * Check if this browser is a Gecko-based browser (Firefox family).
     */
    val isGeckoBased: Boolean
        get() = packageName.contains("mozilla", ignoreCase = true) ||
                packageName.contains("firefox", ignoreCase = true) ||
                packageName.contains("fenix", ignoreCase = true) ||
                packageName.contains("focus", ignoreCase = true) ||
                packageName.contains("klar", ignoreCase = true)

    /**
     * Check if this browser is a Samsung browser.
     */
    val isSamsungBrowser: Boolean
        get() = packageName.contains("samsung", ignoreCase = true) ||
                packageName.contains("sec.android", ignoreCase = true)

    /**
     * Get the set of DoH provider IPs that should be blocked for this browser.
     *
     * This combines the browser-specific DoH provider IPs with the standard
     * set of known DoH provider IPs.
     */
    fun getAllDohProviderIps(): Set<String> {
        val standardDohIps = setOf(
            "1.1.1.1", "1.0.0.1",    // Cloudflare
            "8.8.8.8", "8.8.4.4",    // Google
            "9.9.9.9",               // Quad9
            "208.67.222.222", "208.67.220.220"  // OpenDNS
        )
        return standardDohIps + dohProviderIps
    }

    override fun toString(): String {
        return "BrowserProfile(packageName='$packageName', displayName='$displayName', " +
                "blockQuic=$blockQuic, blockDoh=$blockDoh, blockDot=$blockDot, " +
                "chromiumBased=$isChromiumBased, geckoBased=$isGeckoBased, " +
                "samsung=$isSamsungBrowser, version=$versionName($versionCode))"
    }
}

/**
 * Browser capability detector and profile manager.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.1.4 (P8): Browser Capability Detection
 *
 * Detects installed browsers on the device and provides their configuration
 * profiles. This allows the VPN to apply browser-specific interception rules
 * only for browsers that are actually present on the device.
 *
 * The detector:
 * 1. Scans all known browser package names against installed packages
 * 2. Creates BrowserProfile instances with version info for installed browsers
 * 3. Provides methods to query browser capabilities and profiles
 * 4. Logs detection results for diagnostics
 *
 * Usage:
 * ```
 * val detector = BrowserDetector(context)
 * val installedBrowsers = detector.getInstalledBrowserProfiles()
 * val chromeProfile = detector.getProfile("com.android.chrome")
 * val hasChrome = detector.isBrowserInstalled("com.android.chrome")
 * ```
 */
class BrowserDetector(private val context: Context) {

    private val TAG = "BrowserDetector"

    /** Cached list of installed browser profiles. */
    private var cachedProfiles: List<BrowserProfile>? = null

    /** Timestamp of the last detection. */
    private var lastDetectionTime: Long = 0

    /** Cache TTL in milliseconds (30 seconds). */
    private val CACHE_TTL_MS = 30_000L

    /**
     * Detect all installed browsers on the device.
     *
     * Results are cached for [CACHE_TTL_MS] to avoid repeated package manager queries.
     *
     * @param forceRefresh If true, bypass the cache and re-detect.
     * @return List of BrowserProfile instances for installed browsers.
     */
    fun detectInstalledBrowsers(forceRefresh: Boolean = false): List<BrowserProfile> {
        val now = System.currentTimeMillis()
        if (!forceRefresh && cachedProfiles != null && (now - lastDetectionTime) < CACHE_TTL_MS) {
            return cachedProfiles!!
        }

        val installedProfiles = mutableListOf<BrowserProfile>()

        for (profile in BrowserProfile.ALL_PROFILES) {
            try {
                val packageInfo = context.packageManager.getPackageInfo(profile.packageName, 0)
                val versionInfo = profile.getVersionInfo(context)
                if (versionInfo != null) {
                    val installedProfile = profile.copy(
                        versionCode = versionInfo.first,
                        versionName = versionInfo.second
                    )
                    installedProfiles.add(installedProfile)
                    Log.i(TAG, "Detected browser: ${installedProfile.displayName} " +
                            "(v${installedProfile.versionName}, code=${installedProfile.versionCode})")
                }
            } catch (e: PackageManager.NameNotFoundException) {
                // Browser not installed — skip
            }
        }

        cachedProfiles = installedProfiles
        lastDetectionTime = now

        Log.i(TAG, "Browser detection complete: ${installedProfiles.size} browsers found")
        if (installedProfiles.isNotEmpty()) {
            Log.i(TAG, "Installed browsers: ${installedProfiles.joinToString { it.displayName }}")
        }

        return installedProfiles
    }

    /**
     * Get the browser profile for a specific package name.
     *
     * @param packageName The Android package name of the browser.
     * @return The BrowserProfile if found, or null if unknown.
     */
    fun getProfile(packageName: String): BrowserProfile? {
        return BrowserProfile.PROFILE_MAP[packageName]
    }

    /**
     * Check if a specific browser is installed.
     *
     * @param packageName The Android package name of the browser.
     * @return true if the browser is installed.
     */
    fun isBrowserInstalled(packageName: String): Boolean {
        return detectInstalledBrowsers().any { it.packageName == packageName }
    }

    /**
     * Get the list of installed browser profiles.
     *
     * @return List of BrowserProfile instances for installed browsers.
     */
    fun getInstalledBrowserProfiles(): List<BrowserProfile> {
        return detectInstalledBrowsers()
    }

    /**
     * Get the list of installed browser package names.
     *
     * @return Set of package names for installed browsers.
     */
    fun getInstalledBrowserPackages(): Set<String> {
        return detectInstalledBrowsers().map { it.packageName }.toSet()
    }

    /**
     * Get the combined set of DoH provider IPs that should be blocked
     * based on all installed browsers.
     *
     * @return Set of IP address strings to block for DoH.
     */
    fun getCombinedDohBlockIps(): Set<String> {
        val ips = mutableSetOf<String>()
        for (profile in detectInstalledBrowsers()) {
            if (profile.blockDoh) {
                ips.addAll(profile.getAllDohProviderIps())
            }
        }
        return ips
    }

    /**
     * Check if QUIC blocking should be enabled based on installed browsers.
     *
     * QUIC blocking should be enabled if any installed browser uses QUIC.
     *
     * @return true if QUIC blocking should be enabled.
     */
    fun shouldEnableQuicBlocking(): Boolean {
        return detectInstalledBrowsers().any { it.blockQuic }
    }

    /**
     * Check if DoH blocking should be enabled based on installed browsers.
     *
     * DoH blocking should be enabled if any installed browser uses DoH.
     *
     * @return true if DoH blocking should be enabled.
     */
    fun shouldEnableDohBlocking(): Boolean {
        return detectInstalledBrowsers().any { it.blockDoh }
    }

    /**
     * Check if DoT blocking should be enabled based on installed browsers.
     *
     * DoT blocking should be enabled if any installed browser uses DoT.
     *
     * @return true if DoT blocking should be enabled.
     */
    fun shouldEnableDotBlocking(): Boolean {
        return detectInstalledBrowsers().any { it.blockDot }
    }

    /**
     * Get the primary browser (the one most likely to be used for web browsing).
     *
     * This uses a priority-based heuristic:
     * 1. Chrome (most common)
     * 2. Samsung Internet (on Samsung devices)
     * 3. Firefox
     * 4. Brave
     * 5. Any other installed browser
     *
     * @return The primary BrowserProfile, or null if no browsers are installed.
     */
    fun getPrimaryBrowser(): BrowserProfile? {
        val installed = detectInstalledBrowsers()
        if (installed.isEmpty()) return null

        // Priority order for primary browser detection
        val priorityOrder = listOf(
            "com.android.chrome",
            "com.chrome.beta",
            "com.samsung.android.browser",
            "org.mozilla.firefox",
            "com.brave.browser",
            "com.microsoft.emmx"
        )

        for (pkg in priorityOrder) {
            val profile = installed.find { it.packageName == pkg }
            if (profile != null) return profile
        }

        // Fall back to the first installed browser
        return installed.first()
    }

    /**
     * Get the list of browsers that require speculative preconnect handling.
     *
     * Speculative preconnect is a Chrome feature where the browser opens
     * TCP connections to predicted destinations before the user clicks a link.
     * This can cause false positives if not handled correctly.
     *
     * @return List of BrowserProfile instances that need preconnect handling.
     */
    fun getBrowsersWithPreconnect(): List<BrowserProfile> {
        return detectInstalledBrowsers().filter { it.handleSpeculativePreconnect }
    }

    /**
     * Get the list of browsers that require HTTPS-only mode handling.
     *
     * Firefox's HTTPS-only mode upgrades all HTTP connections to HTTPS.
     * This can affect how the VPN handles port 80 traffic.
     *
     * @return List of BrowserProfile instances that need HTTPS-only handling.
     */
    fun getBrowsersWithHttpsOnlyMode(): List<BrowserProfile> {
        return detectInstalledBrowsers().filter { it.handleHttpsOnlyMode }
    }

    /**
     * Get the list of browsers that require shield compatibility handling.
     *
     * Brave's shields can interfere with VPN packet inspection if not
     * handled correctly.
     *
     * @return List of BrowserProfile instances that need shield compatibility.
     */
    fun getBrowsersWithShieldCompatibility(): List<BrowserProfile> {
        return detectInstalledBrowsers().filter { it.handleShieldCompatibility }
    }

    /**
     * Get the list of browsers that require Samsung-specific DNS handling.
     *
     * Samsung Internet uses Samsung DNS servers by default, which may need
     * special handling to ensure DNS queries go through the local proxy.
     *
     * @return List of BrowserProfile instances that need Samsung DNS handling.
     */
    fun getBrowsersWithSamsungDns(): List<BrowserProfile> {
        return detectInstalledBrowsers().filter { it.samsungDnsHandling }
    }

    /**
     * Clear the detection cache.
     *
     * This forces the next call to detectInstalledBrowsers() to re-query
     * the package manager.
     */
    fun clearCache() {
        cachedProfiles = null
        lastDetectionTime = 0
        Log.i(TAG, "Browser detection cache cleared")
    }

    /**
     * Get a summary of browser detection results for logging.
     *
     * @return A human-readable summary string.
     */
    fun getDetectionSummary(): String {
        val installed = detectInstalledBrowsers()
        if (installed.isEmpty()) {
            return "No known browsers detected"
        }

        val sb = StringBuilder()
        sb.appendLine("Browser Detection Summary:")
        sb.appendLine("  Total browsers found: ${installed.size}")
        for (profile in installed) {
            sb.appendLine("  - ${profile.displayName} (${profile.packageName}) v${profile.versionName}")
            sb.appendLine("    Chromium-based: ${profile.isChromiumBased}")
            sb.appendLine("    Gecko-based: ${profile.isGeckoBased}")
            sb.appendLine("    Block QUIC: ${profile.blockQuic}")
            sb.appendLine("    Block DoH: ${profile.blockDoh}")
            sb.appendLine("    Block DoT: ${profile.blockDot}")
            if (profile.handleSpeculativePreconnect) {
                sb.appendLine("    Speculative preconnect: yes")
            }
            if (profile.handleHttpsOnlyMode) {
                sb.appendLine("    HTTPS-only mode: yes")
            }
            if (profile.handleShieldCompatibility) {
                sb.appendLine("    Shield compatibility: yes")
            }
            if (profile.samsungDnsHandling) {
                sb.appendLine("    Samsung DNS handling: yes")
            }
        }
        return sb.toString()
    }
}
