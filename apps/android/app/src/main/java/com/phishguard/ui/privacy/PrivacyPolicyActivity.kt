/**
 * Privacy Policy Activity for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 8, Task 8.5.1 (P24): Play Store Policy Compliance
 *
 * Displays a comprehensive privacy policy that covers:
 * - What data is collected (and what is NOT collected)
 * - Why each sensitive permission is needed
 * - How data is processed (100% offline)
 * - Data retention policy
 * - User rights and control
 *
 * This activity is accessible from:
 * - Settings > Privacy Policy
 * - First-launch onboarding flow
 * - Play Store compliance requirements
 *
 * # Privacy
 * - No data is collected by this activity
 * - The privacy policy is displayed from local resources (no network calls)
 * - No analytics or tracking is embedded
 */
package com.phishguard.ui.privacy

import android.os.Bundle
import android.text.method.LinkMovementMethod
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.text.HtmlCompat
import com.phishguard.R

import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.view.View
import android.view.ViewGroup

/**
 * Activity that displays the PhishGuard privacy policy.
 *
 * The privacy policy is rendered from a local HTML string resource to ensure
 * it is always available offline and does not require any network access.
 * All text is hardcoded to prevent any data leakage.
 */
class PrivacyPolicyActivity : AppCompatActivity() {

    lateinit var webView: WebView
    private lateinit var acceptButton: Button
    private var showAcceptButton: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        showAcceptButton = intent.getBooleanExtra(EXTRA_SHOW_ACCEPT_BUTTON, false)

        val rootLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            webViewClient = WebViewClient()
            loadDataWithBaseURL("file:///android_asset/", PRIVACY_POLICY_HTML, "text/html", "UTF-8", null)
        }

        acceptButton = Button(this).apply {
            text = "Accept and Continue"
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                setMargins(48, 24, 48, 24)
            }
            visibility = if (showAcceptButton) View.VISIBLE else View.GONE
            setOnClickListener { onAcceptClicked() }
        }

        rootLayout.addView(webView)
        rootLayout.addView(acceptButton)
        setContentView(rootLayout)

        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        supportActionBar?.title = "Privacy Policy"
    }

    override fun onSupportNavigateUp(): Boolean {
        onBackPressedDispatcher.onBackPressed()
        return true
    }

    fun isAcceptButtonVisible(): Boolean = showAcceptButton

    fun onAcceptClicked() {
        // Here we could save the acceptance state to SharedPreferences
        setResult(RESULT_OK)
        finish()
    }

    companion object {
        const val EXTRA_SHOW_ACCEPT_BUTTON = "extra_show_accept_button"
        /**
         * Complete privacy policy HTML content.
         *
         * This is stored as a local string constant to ensure:
         * 1. No network access is required to display the policy
         * 2. The policy is always available offline
         * 3. No data is sent to any server when viewing the policy
         * 4. The policy cannot be tampered with by network intermediaries
         */
        private val PRIVACY_POLICY_HTML = """
            <h1>Privacy Policy</h1>
            <p><em>Last updated: May 2026</em></p>
            
            <h2>Introduction</h2>
            <p>PhishGuard is committed to protecting your privacy. This privacy policy 
            explains how PhishGuard handles your data when you use our Android application. 
            <strong>PhishGuard is designed with a privacy-first approach: all scanning and 
            detection is performed 100% locally on your device. No data is sent to external 
            servers for processing.</strong></p>
            
            <h2>Data Collection</h2>
            <h3>What We Collect</h3>
            <p><strong>PhishGuard does NOT collect, store, or transmit any personal data, 
            browsing history, notification content, screen content, or any other user data 
            to external servers.</strong> The application operates entirely offline for all 
            security scanning functions.</p>
            
            <p>The only data stored locally on your device includes:</p>
            <ul>
            <li><strong>Scan History</strong> — Records of URLs you have manually scanned, 
            including the risk level, domain, and timestamp. This data is stored locally 
            in your device's database and is never transmitted. You can clear this history 
            at any time from Settings.</li>
            <li><strong>Blocklist/Allowlist</strong> — Domains you have explicitly blocked 
            or allowed. This list is stored locally and used by the VPN service to filter 
            network traffic.</li>
            <li><strong>App Preferences</strong> — Your settings and configuration choices 
            (e.g., which features are enabled, which apps to monitor).</li>
            </ul>
            
            <h3>What We Do NOT Collect</h3>
            <ul>
            <li><strong>No personal information</strong> — We do not collect your name, 
            email address, phone number, or any other personally identifiable information.</li>
            <li><strong>No browsing history</strong> — We do not track or record your 
            browsing activity. The VPN service only inspects DNS queries and TLS SNI 
            handshakes to detect phishing domains — it does not log or store the websites 
            you visit.</li>
            <li><strong>No notification content</strong> — When scanning notifications 
            for phishing URLs, only URL patterns are extracted. The surrounding message 
            content is immediately discarded from memory and never stored.</li>
            <li><strong>No screen content</strong> — The Accessibility Service only 
            extracts URL patterns from screen text. All non-URL text is immediately 
            discarded. No screen content is stored, logged, or transmitted.</li>
            <li><strong>No keystrokes or passwords</strong> — We do not capture or 
            record keystrokes, passwords, or any user input.</li>
            <li><strong>No analytics or telemetry</strong> — PhishGuard contains no 
            analytics SDK, crash reporting SDK, or telemetry of any kind.</li>
            <li><strong>No advertising identifiers</strong> — We do not collect or use 
            any advertising ID, device ID, or similar identifiers.</li>
            </ul>
            
            <h2>Permissions and Their Use</h2>
            
            <h3>Accessibility Service</h3>
            <p><strong>Purpose:</strong> PhishGuard uses the Accessibility Service solely 
            to detect and warn about phishing URLs displayed on your screen. When you open 
            a messaging app, social media app, or browser, PhishGuard scans the visible 
            text for URL patterns.</p>
            <p><strong>Scope:</strong></p>
            <ul>
            <li>Only URL patterns are extracted from screen text</li>
            <li>Non-URL text (messages, passwords, personal information) is immediately 
            discarded from memory</li>
            <li>No screen content is stored, logged, or transmitted</li>
            <li>Sensitive apps (banking, password managers) are automatically excluded</li>
            <li>Monitoring pauses in incognito/private browser tabs</li>
            <li>The app's own UI is never monitored (infinite loop prevention)</li>
            </ul>
            <p><strong>Prohibited Uses:</strong> The Accessibility Service is NOT used for:</p>
            <ul>
            <li>Ad blocking or ad fraud detection</li>
            <li>UI automation or macro recording</li>
            <li>Keylogging or credential harvesting</li>
            <li>Data collection for analytics or advertising</li>
            <li>Screen recording or screenshot capture</li>
            <li>Unauthorized modification of device settings</li>
            </ul>
            
            <h3>Notification Listener Service</h3>
            <p><strong>Purpose:</strong> PhishGuard uses the Notification Listener Service 
            to detect phishing URLs in notifications from messaging and social media apps. 
            When a notification containing a URL is received, PhishGuard extracts the URL 
            and scans it locally for phishing indicators.</p>
            <p><strong>Scope:</strong></p>
            <ul>
            <li>Only URL patterns are extracted from notifications</li>
            <li>Notification content (message text, sender name) is immediately discarded 
            after URL extraction</li>
            <li>No notification content is stored in local history</li>
            <li>Only the scan decision metadata (risk level, reason codes, timestamp) 
            may be stored, never raw notification text</li>
            <li>You can disable notification scanning for any app at any time</li>
            </ul>
            
            <h3>VPN Service</h3>
            <p><strong>Purpose:</strong> PhishGuard uses a local VPN (VpnService) to 
            intercept DNS queries and TLS handshakes to detect and block phishing URLs 
            before they load in any browser. The VPN runs entirely on your device and 
            does not route traffic through any external server.</p>
            <p><strong>Scope:</strong></p>
            <ul>
            <li>Only DNS query domains and TLS SNI hostnames are inspected</li>
            <li>No packet contents, browsing data, or user activity is logged</li>
            <li>All blocking decisions are made locally on your device</li>
            <li>The VPN does not modify or inspect encrypted content</li>
            <li>You can exclude specific apps from VPN filtering</li>
            </ul>
            
            <h3>Overlay (SYSTEM_ALERT_WINDOW)</h3>
            <p><strong>Purpose:</strong> PhishGuard uses the overlay permission to display 
            color-coded threat badges (shield icons) next to detected phishing URLs on 
            your screen. These badges provide real-time visual warnings.</p>
            <p><strong>Scope:</strong></p>
            <ul>
            <li>Badges only display the risk level and domain name</li>
            <li>The overlay is touch-transparent and does not interfere with app usage</li>
            <li>No screen content is captured or transmitted by the overlay</li>
            <li>You can disable overlay badges at any time</li>
            </ul>
            
            <h3>Camera</h3>
            <p><strong>Purpose:</strong> PhishGuard uses the camera exclusively for QR 
            code scanning. When you activate the QR scanner, the camera is used to 
            decode QR codes that may contain URLs.</p>
            <p><strong>Scope:</strong></p>
            <ul>
            <li>The camera is only active when you explicitly open the QR scanner</li>
            <li>No images or video are captured, stored, or transmitted</li>
            <li>QR code content is scanned locally — no image or URL is uploaded</li>
            <li>The camera permission is optional; the app functions without it</li>
            </ul>
            
            <h2>Data Processing and Storage</h2>
            <h3>Local Processing</h3>
            <p>All URL scanning and threat detection is performed 100% locally on your 
            device using PhishGuard's on-device detection engine. No data is sent to 
            external servers for processing. This means:</p>
            <ul>
            <li>Your URLs are never uploaded to the cloud</li>
            <li>Your browsing activity is never tracked by external services</li>
            <li>Your notification content never leaves your device</li>
            <li>Your screen content is never transmitted</li>
            <li>PhishGuard works even without an internet connection</li>
            </ul>
            
            <h3>Local Storage</h3>
            <p>The following data is stored locally on your device:</p>
            <ul>
            <li><strong>Scan History:</strong> Stored in a local Room database. Includes 
            the scanned domain, risk level, and timestamp. You can view and clear this 
            history from the app's Settings.</li>
            <li><strong>Blocklist/Allowlist:</strong> Domains you have explicitly blocked 
            or allowed are stored locally for VPN filtering.</li>
            <li><strong>Settings:</strong> Your app preferences and configuration.</li>
            </ul>
            <p><strong>Data Retention:</strong> Scan history is automatically deleted 
            based on your configured retention period (default: 30 days). You can also 
            manually clear all history at any time from Settings.</p>
            
            <h2>Third-Party Services</h2>
            <p>PhishGuard does not integrate any third-party analytics, advertising, 
            crash reporting, or telemetry SDKs. The app does not use any third-party 
            services that process user data.</p>
            <p>The only third-party code included is:</p>
            <ul>
            <li><strong>Android Jetpack libraries</strong> — Standard Android development 
            libraries (Room, Compose, Navigation, etc.) that operate entirely locally.</li>
            <li><strong>ML Kit Barcode Scanning</strong> — Used for offline QR code 
            scanning. The ML Kit model runs entirely on-device and does not send data 
            to Google servers.</li>
            <li><strong>CameraX</strong> — Used for camera access during QR scanning. 
            No images or data are transmitted.</li>
            <li><strong>LeakCanary</strong> — Memory leak detection tool, included only 
            in debug builds. Not present in production builds.</li>
            </ul>
            
            <h2>Data Security</h2>
            <p>Since all data processing is performed locally on your device, there is 
            no data in transit to secure. The local database is protected by Android's 
            application sandbox, which prevents other apps from accessing PhishGuard's 
            data. We follow Android security best practices for local data storage.</p>
            
            <h2>Children's Privacy</h2>
            <p>PhishGuard does not knowingly collect any personal information from 
            children. The app is designed for general audiences and does not target 
            children under the age of 13. Since no data is collected, there is no risk 
            of inadvertent data collection from children.</p>
            
            <h2>Your Rights and Control</h2>
            <p>You have full control over your data:</p>
            <ul>
            <li><strong>View Your Data:</strong> You can view your scan history and 
            blocklist/allowlist from the app's Settings.</li>
            <li><strong>Delete Your Data:</strong> You can clear your scan history and 
            reset your blocklist/allowlist at any time from Settings.</li>
            <li><strong>Disable Features:</strong> You can enable or disable any feature 
            (notification scanning, screen monitoring, VPN, overlay badges) at any time 
            from Settings.</li>
            <li><strong>Permission Control:</strong> You can revoke any permission 
            (Accessibility Service, Notification Listener, Camera, Overlay) at any time 
            from your device's system Settings.</li>
            <li><strong>Uninstall:</strong> Uninstalling PhishGuard removes all locally 
            stored data from your device.</li>
            </ul>
            
            <h2>Changes to This Privacy Policy</h2>
            <p>We may update this privacy policy from time to time. Any changes will be 
            reflected in the in-app privacy policy. We encourage you to review this 
            policy periodically. Material changes will be communicated through the app.</p>
            
            <h2>Contact Us</h2>
            <p>If you have any questions about this privacy policy or PhishGuard's 
            privacy practices, please contact us at:</p>
            <p>Email: privacy@phishguard.com</p>
            
            <hr/>
            <p><em>This privacy policy is designed to be transparent and comprehensive. 
            PhishGuard is committed to protecting your privacy and ensuring that all 
            security scanning is performed locally on your device with no data collection 
            or transmission.</em></p>
        """.trimIndent()
    }
}
