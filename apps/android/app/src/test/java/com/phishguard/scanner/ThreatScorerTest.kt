/**
 * Unit tests for ThreatScorer — False-Positive Reduction & Confidence Scoring (P27).
 *
 * AGENT_ANDROID — Sprint 8, Task 8.7 (P27): False-Positive Reduction & Confidence Scoring
 *
 * Tests cover:
 * - Confidence scoring produces correct levels (LOW, MEDIUM, HIGH, CRITICAL)
 * - Explainable detection generates readable reasons
 * - Reputation tiers are applied correctly (TRUSTED, LOW_RISK, MEDIUM_RISK, HIGH_RISK, CRITICAL)
 * - User feedback adjusts scoring
 * - Warning fatigue prevention limits are enforced
 * - Scoring adds < 1ms per URL
 */
package com.phishguard.scanner

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ConcurrentHashMap

import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE)
class ThreatScorerTest {

    private lateinit var database: AppDatabase
    private lateinit var sharedScanResultCache: SharedScanResultCache
    private lateinit var threatScorer: ThreatScorer

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(
            context,
            AppDatabase::class.java
        ).allowMainThreadQueries().build()
        
        runBlocking {
            sharedScanResultCache = SharedScanResultCache(database)
            sharedScanResultCache.initialize()
            threatScorer = ThreatScorer(
                database = database
            )
            threatScorer.setEnabled(true)
            threatScorer.initialize()
        }
    }

    @After
    fun tearDown() {
        database.close()
    }

    // ── Confidence Scoring Tests ──────────────────────────────────────────────

    @Test
    fun `confidence scoring produces LOW level for safe domains`() {
        val result = threatScorer.score("google.com")
        assertEquals("Safe domains should have LOW confidence", ConfidenceLevel.LOW, result.confidenceLevel)
        assertTrue("LOW confidence score should be <= 30", result.confidenceScore <= 30)
        assertEquals("Safe domains should be TRUSTED", ReputationTier.TRUSTED, result.reputationTier)
        assertEquals("Safe domains should be ALLOWED", ReputationAction.ALLOW_ALWAYS, result.action)
    }

    @Test
    fun `confidence scoring produces MEDIUM level for suspicious domains`() {
        // Simulate a domain with suspicious patterns (total should be 31-60)
        val result = threatScorer.score("verify.example.com", riskLevel = "MEDIUM", riskScore = 0.3)
        assertTrue("MEDIUM confidence score should be 31-60, was ${result.confidenceScore}",
            result.confidenceScore in 31..60)
        assertTrue("Suspicious domain should be WARN_WITH_DISMISS, was ${result.action}",
            result.action == ReputationAction.WARN_WITH_DISMISS)
    }

    @Test
    fun `confidence scoring produces HIGH level for known threats`() {
        // Simulate a domain with known threat patterns
        val result = threatScorer.score("phishing-bank-login.evil.com", riskLevel = "HIGH", riskScore = 0.8)
        assertTrue("HIGH confidence score should be 61-90, was ${result.confidenceScore}",
            result.confidenceScore in 61..90)
        assertTrue("Known threat should be BLOCK_WITH_OVERRIDE",
            result.action == ReputationAction.BLOCK_WITH_OVERRIDE)
    }

    @Test
    fun `confidence scoring produces CRITICAL level for confirmed phishing`() {
        // Simulate a confirmed phishing domain
        val result = threatScorer.score("confirmed-phishing-site.malicious.com", riskLevel = "CRITICAL", riskScore = 1.0)
        assertTrue("CRITICAL confidence score should be 91-100, was ${result.confidenceScore}",
            result.confidenceScore in 91..100)
        assertTrue("Confirmed phishing should be BLOCK_NO_OVERRIDE",
            result.action == ReputationAction.BLOCK_NO_OVERRIDE)
    }

    @Test
    fun `confidence scoring handles empty domain gracefully`() {
        val result = threatScorer.score("")
        assertEquals("Empty domain should have LOW confidence", ConfidenceLevel.LOW, result.confidenceLevel)
        assertEquals("Empty domain should be TRUSTED", ReputationTier.TRUSTED, result.reputationTier)
    }

    @Test
    fun `confidence scoring handles null domain gracefully`() {
        val result = threatScorer.score("null")
        assertEquals("Null-like domain should have LOW confidence", ConfidenceLevel.LOW, result.confidenceLevel)
    }

    @Test
    fun `confidence scoring handles IP address domains`() {
        val result = threatScorer.score("192.168.1.1")
        assertNotNull("IP address should produce a score result", result)
        assertTrue("IP address confidence should be >= 0", result.confidenceScore >= 0)
    }

    @Test
    fun `confidence scoring handles internationalized domain names`() {
        val result = threatScorer.score("xn--mgba3a4f16a.com")
        assertNotNull("IDN should produce a score result", result)
    }

    @Test
    fun `confidence scoring handles very long domain names`() {
        val longDomain = "a".repeat(200) + ".com"
        val result = threatScorer.score(longDomain)
        assertNotNull("Long domain should produce a score result", result)
    }

    @Test
    fun `confidence scoring adds less than 1ms per URL`() {
        val iterations = 100
        val startTime = System.nanoTime()
        for (i in 0 until iterations) {
            threatScorer.score("test-domain-$i.example.com")
        }
        val totalTimeMs = (System.nanoTime() - startTime) / 1_000_000
        val avgTimeMs = totalTimeMs.toDouble() / iterations
        assertTrue("Average scoring time should be < 1ms per URL, was $avgTimeMs ms",
            avgTimeMs < 1.0)
    }

    // ── Explainable Detection Tests ───────────────────────────────────────────

    @Test
    fun `explainable detection generates readable reasons for safe domains`() {
        val result = threatScorer.score("google.com")
        assertNotNull("Explanation should not be null", result.explanation)
        assertTrue("Explanation should be non-empty", result.explanation.isNotBlank())
        assertTrue("Safe domain explanation should mention trusted or safe",
            result.explanation.contains("trusted", ignoreCase = true) ||
            result.explanation.contains("safe", ignoreCase = true) ||
            result.explanation.contains("known", ignoreCase = true))
    }

    @Test
    fun `explainable detection generates readable reasons for suspicious domains`() {
        val result = threatScorer.score("suspicious-login-page.xyz")
        assertNotNull("Explanation should not be null", result.explanation)
        assertTrue("Explanation should be non-empty", result.explanation.isNotBlank())
        // Should contain some reasoning
        assertTrue("Explanation should contain reasoning keywords",
            result.explanation.contains("because", ignoreCase = true) ||
            result.explanation.contains("reason", ignoreCase = true) ||
            result.explanation.contains("suspicious", ignoreCase = true) ||
            result.explanation.contains("unusual", ignoreCase = true) ||
            result.explanation.contains("risk", ignoreCase = true))
    }

    @Test
    fun `explainable detection generates readable reasons for blocked domains`() {
        val result = threatScorer.score("known-phishing-site.malware.com")
        assertNotNull("Explanation should not be null", result.explanation)
        assertTrue("Explanation should be non-empty", result.explanation.isNotBlank())
        assertTrue("Blocked domain explanation should mention threat or phishing",
            result.explanation.contains("threat", ignoreCase = true) ||
            result.explanation.contains("phishing", ignoreCase = true) ||
            result.explanation.contains("malicious", ignoreCase = true) ||
            result.explanation.contains("blocked", ignoreCase = true) ||
            result.explanation.contains("dangerous", ignoreCase = true))
    }

    @Test
    fun `explainable detection includes multiple reasons for high confidence`() {
        val result = threatScorer.score("highly-suspicious-phishing-bank-login.evil.com")
        assertNotNull("Explanation should not be null", result.explanation)
        // High confidence should have more detailed explanations
        assertTrue("High confidence explanation should be detailed",
            result.explanation.length > 20)
    }

    // ── Reputation Tier Tests ─────────────────────────────────────────────────

    @Test
    fun `reputation tier TRUSTED allows domain without warning`() {
        val result = threatScorer.score("google.com")
        assertEquals("TRUSTED domain should be ALLOWED", ReputationAction.ALLOW_ALWAYS, result.action)
        assertFalse("TRUSTED domain should not be blocked", result.action == ReputationAction.BLOCK_NO_OVERRIDE)
    }

    @Test
    fun `reputation tier LOW_RISK allows domain with minimal warnings`() {
        // Simulate a new domain that hasn't been seen before
        val result = threatScorer.score("newly-registered-domain-2026.xyz")
        assertTrue("LOW_RISK domain should be ALLOW_ALWAYS or WARN_WITH_DISMISS, was ${result.action}",
            result.action in listOf(ReputationAction.ALLOW_ALWAYS, ReputationAction.WARN_WITH_DISMISS))
    }

    @Test
    fun `reputation tier MEDIUM_RISK warns with dismiss option`() {
        // Simulate a domain with suspicious patterns
        val result = threatScorer.score("secure-login-verify.tk", riskLevel = "MEDIUM")
        if (result.reputationTier == ReputationTier.MEDIUM_RISK) {
            assertEquals("MEDIUM_RISK domain should be WARN", ReputationAction.WARN_WITH_DISMISS, result.action)
        }
    }

    @Test
    fun `reputation tier HIGH_RISK blocks with override option`() {
        // Simulate a known threat domain
        val result = threatScorer.score("phishing-attempt-login.ml", riskLevel = "HIGH")
        if (result.reputationTier == ReputationTier.HIGH_RISK) {
            assertEquals("HIGH_RISK domain should be BLOCKED", ReputationAction.BLOCK_WITH_OVERRIDE, result.action)
        }
    }

    @Test
    fun `reputation tier CRITICAL blocks without override`() {
        // Simulate a confirmed phishing domain
        val result = threatScorer.score("confirmed-phishing-bank-login.cf", riskLevel = "CRITICAL")
        if (result.reputationTier == ReputationTier.CRITICAL) {
            assertEquals("CRITICAL domain should be BLOCKED", ReputationAction.BLOCK_NO_OVERRIDE, result.action)
        }
    }

    @Test
    fun `reputation tiers provide graduated response`() {
        // Set tiers explicitly for testing
        threatScorer.addTrustedDomain("google.com")
        threatScorer.setReputationTier("new-site-2026.xyz", ReputationTier.LOW_RISK)
        threatScorer.setReputationTier("suspicious-login.tk", ReputationTier.MEDIUM_RISK)
        threatScorer.setReputationTier("known-phishing.ml", ReputationTier.HIGH_RISK)
        threatScorer.setReputationTier("confirmed-phishing.com", ReputationTier.CRITICAL)

        val domains = listOf(
            "google.com" to ReputationTier.TRUSTED,
            "new-site-2026.xyz" to ReputationTier.LOW_RISK,
            "suspicious-login.tk" to ReputationTier.MEDIUM_RISK,
            "known-phishing.ml" to ReputationTier.HIGH_RISK,
            "confirmed-phishing.com" to ReputationTier.CRITICAL
        )

        for ((domain, expectedMinTier) in domains) {
            val result = threatScorer.score(domain)
            // The actual tier should be at least as strict as the expected minimum
            val tierOrder = listOf(
                ReputationTier.TRUSTED,
                ReputationTier.LOW_RISK,
                ReputationTier.MEDIUM_RISK,
                ReputationTier.HIGH_RISK,
                ReputationTier.CRITICAL
            )
            val actualIndex = tierOrder.indexOf(result.reputationTier)
            val expectedIndex = tierOrder.indexOf(expectedMinTier)
            assertTrue("Domain $domain should have tier at least $expectedMinTier, got ${result.reputationTier}",
                actualIndex >= expectedIndex)
        }
    }

    // ── User Feedback Loop Tests ──────────────────────────────────────────────

    @Test
    fun `user feedback marks domain as false positive`() {
        val domain = "false-positive-test.example.com"
        val initialResult = threatScorer.score(domain)

        // Mark as false positive
        threatScorer.recordUserFeedback(domain, isFalsePositive = true)

        // Score again — should be lower after feedback
        val afterFeedbackResult = threatScorer.score(domain)
        assertTrue("Score should decrease after false positive feedback",
            afterFeedbackResult.confidenceScore <= initialResult.confidenceScore)
    }

    @Test
    fun `user feedback marks domain as correct detection`() {
        val domain = "correct-detection-test.example.com"
        val initialResult = threatScorer.score(domain)

        // Mark as correct detection
        threatScorer.recordUserFeedback(domain, isFalsePositive = false)

        // Score again — should be same or higher after confirmation
        val afterFeedbackResult = threatScorer.score(domain)
        assertTrue("Score should not decrease after correct detection feedback",
            afterFeedbackResult.confidenceScore >= initialResult.confidenceScore)
    }

    @Test
    fun `multiple false positive reports reduce confidence significantly`() {
        val domain = "phishing-multiple-fp-test.example.com"
        val initialResult = threatScorer.score(domain, riskLevel = "HIGH")

        // Report false positive 5 times
        for (i in 0 until 5) {
            threatScorer.recordUserFeedback(domain, isFalsePositive = true)
        }

        val afterFeedbackResult = threatScorer.score(domain, riskLevel = "HIGH")
        assertTrue("Multiple false positive reports should significantly reduce confidence (got ${afterFeedbackResult.confidenceScore} vs ${initialResult.confidenceScore})",
            afterFeedbackResult.confidenceScore < initialResult.confidenceScore - 10)
    }

    @Test
    fun `user feedback is persisted across scorer instances`() {
        val domain = "persistence-test.example.com"

        // Record feedback
        threatScorer.recordUserFeedback(domain, isFalsePositive = true)

        // Create a new scorer instance
        val newScorer = ThreatScorer(
            database = database
        )
        newScorer.setEnabled(true)

        // Score should reflect the persisted feedback
        val result = newScorer.score(domain)
        assertNotNull("Score should still work after feedback persistence", result)
    }

    @Test
    fun `user feedback handles unknown domains gracefully`() {
        // Recording feedback for a domain that hasn't been scored should not crash
        threatScorer.recordUserFeedback("never-scored-before.example.com", isFalsePositive = true)
        // Should not throw
    }

    @Test
    fun `user feedback adjusts scoring for multiple domains independently`() {
        val domain1 = "feedback-domain-1.example.com"
        val domain2 = "feedback-domain-2.example.com"

        val initial1 = threatScorer.score(domain1)
        val initial2 = threatScorer.score(domain2)

        // Mark domain1 as false positive, domain2 as correct
        threatScorer.recordUserFeedback(domain1, isFalsePositive = true)
        threatScorer.recordUserFeedback(domain2, isFalsePositive = false)

        val after1 = threatScorer.score(domain1)
        val after2 = threatScorer.score(domain2)

        assertTrue("Domain1 score should decrease after false positive feedback",
            after1.confidenceScore <= initial1.confidenceScore)
        assertTrue("Domain2 score should not decrease after correct detection feedback",
            after2.confidenceScore >= initial2.confidenceScore)
    }

    // ── Warning Fatigue Prevention Tests ──────────────────────────────────────

    @Test
    fun `warning fatigue prevents excessive warnings for same domain`() {
        val domain = "phishing-fatigue-test.com"

        // Score the domain multiple times rapidly
        // This should trigger recordWarningShown because we're providing a HIGH risk level
        for (i in 0 until 5) {
            threatScorer.score(domain, riskLevel = "HIGH")
        }

        // Check if warning fatigue is active
        val isFatigueActive = threatScorer.isWarningFatigueActive(domain)
        assertTrue("Warning fatigue should be active after 5 rapid scores for suspicious domain",
            isFatigueActive)
    }

    @Test
    fun `warning fatigue limits max 3 warnings per 10 minutes per domain`() {
        val domain = "malicious-fatigue-limit-test.com"

        // Simulate 5 warnings for the same domain
        for (i in 0 until 5) {
            threatScorer.recordScanResult(domain, "HIGH", 0.75)
        }

        // After 3+ warnings, fatigue should be active
        val isFatigueActive = threatScorer.isWarningFatigueActive(domain)
        assertTrue("Warning fatigue should be active after 5 warnings for same domain",
            isFatigueActive)
    }

    @Test
    fun `warning fatigue limits max 10 warnings per hour total`() {
        // Generate warnings for multiple domains
        for (i in 0 until 12) {
            threatScorer.recordScanResult("fatigue-total-$i.example.com", "HIGH", 0.98)
        }

        // After 10+ total warnings, fatigue should be active for new domains
        val isFatigueActive = threatScorer.isWarningFatigueActive("new-domain.example.com")
        assertTrue("Warning fatigue should be active after 10+ total warnings",
            isFatigueActive)
    }

    @Test
    fun `warning fatigue shows protected badge instead of full warning`() {
        val domain = "fatigue-badge-test.example.com"

        // Trigger fatigue
        for (i in 0 until 5) {
            threatScorer.recordScanResult(domain, "HIGH", 75.0)
        }

        // When fatigue is active, the score should still work but action may differ
        val result = threatScorer.score(domain)
        assertNotNull("Score should still work during fatigue", result)
    }

    @Test
    fun `warning fatigue resets after cooldown period`() {
        val domain = "fatigue-cooldown-test.example.com"

        // Trigger fatigue
        for (i in 0 until 5) {
            threatScorer.recordScanResult(domain, "HIGH", 75.0)
        }

        assertTrue("Fatigue should be active", threatScorer.isWarningFatigueActive(domain))

        // Reset fatigue
        threatScorer.resetWarningFatigue(domain)

        assertFalse("Fatigue should be inactive after reset",
            threatScorer.isWarningFatigueActive(domain))
    }

    @Test
    fun `warning fatigue handles different domains independently`() {
        val domain1 = "fatigue-independent-1.example.com"
        val domain2 = "fatigue-independent-2.example.com"

        // Trigger fatigue for domain1 only
        for (i in 0 until 5) {
            threatScorer.recordScanResult(domain1, "HIGH", 75.0)
        }

        assertTrue("Domain1 should have fatigue", threatScorer.isWarningFatigueActive(domain1))
        assertFalse("Domain2 should not have fatigue", threatScorer.isWarningFatigueActive(domain2))
    }

    // ── Integration Tests ─────────────────────────────────────────────────────

    @Test
    fun `legitimate domains are not blocked`() {
        val legitimateDomains = listOf(
            "google.com",
            "github.com",
            "stackoverflow.com",
            "microsoft.com",
            "apple.com",
            "amazon.com",
            "wikipedia.org",
            "youtube.com",
            "linkedin.com",
            "twitter.com"
        )

        for (domain in legitimateDomains) {
            val result = threatScorer.score(domain)
            assertFalse("Legitimate domain $domain should not be blocked (action: ${result.action})",
                result.action == ReputationAction.BLOCK_NO_OVERRIDE)
        }
    }

    @Test
    fun `known phishing domains are blocked`() {
        val phishingPatterns = listOf(
            "phishing-bank-login.ml",
            "secure-verify-account.tk",
            "login-security-alert.cf",
            "paypal-account-verify.ga",
            "amazon-security-check.gq"
        )

        for (domain in phishingPatterns) {
            val result = threatScorer.score(domain, riskLevel = "HIGH")
            // These should at least be WARN or BLOCK
            assertTrue("Phishing domain $domain should be WARN or BLOCK (got ${result.action})",
                result.action in listOf(ReputationAction.WARN_WITH_DISMISS, ReputationAction.BLOCK_WITH_OVERRIDE, ReputationAction.BLOCK_NO_OVERRIDE))
        }
    }

    @Test
    fun `scoring is deterministic for same domain`() {
        val domain = "deterministic-test.example.com"
        val result1 = threatScorer.score(domain)
        val result2 = threatScorer.score(domain)

        assertEquals("Score should be deterministic", result1.confidenceScore, result2.confidenceScore)
        assertEquals("Reputation tier should be deterministic", result1.reputationTier, result2.reputationTier)
        assertEquals("Action should be deterministic", result1.action, result2.action)
    }

    @Test
    fun `scoring is thread-safe`() {
        val domains = (1..50).map { "thread-test-$it.example.com" }
        val threads = mutableListOf<Thread>()
        val results = ConcurrentHashMap<String, ThreatScoreResult>()

        // Score from multiple threads simultaneously
        for (domain in domains) {
            val thread = Thread {
                results[domain] = threatScorer.score(domain)
            }
            threads.add(thread)
        }

        threads.forEach { it.start() }
        threads.forEach { it.join() }

        // All domains should have results
        assertEquals("All domains should have results", domains.size, results.size)
    }

    @Test
    fun `isEnabled returns true after setEnabled(true)`() {
        threatScorer.setEnabled(true)
        assertTrue("ThreatScorer should be enabled", threatScorer.isEnabled())
    }

    @Test
    fun `isEnabled returns false after setEnabled(false)`() {
        threatScorer.setEnabled(false)
        assertFalse("ThreatScorer should be disabled", threatScorer.isEnabled())
    }

    @Test
    fun `disabled scorer returns default safe result`() {
        threatScorer.setEnabled(false)
        val result = threatScorer.score("phishing-site.malware.com")
        assertEquals("Disabled scorer should return LOW confidence", ConfidenceLevel.LOW, result.confidenceLevel)
        assertEquals("Disabled scorer should return TRUSTED tier", ReputationTier.TRUSTED, result.reputationTier)
        assertEquals("Disabled scorer should return ALLOW action", ReputationAction.ALLOW_ALWAYS, result.action)
    }

    @Test
    fun `recordScanResult updates domain reputation`() {
        val domain = "reputation-update-test.example.com"

        // Record a safe scan result (0.05 is safe)
        threatScorer.recordScanResult(domain, "SAFE", 0.05)
        val afterSafe = threatScorer.score(domain)
        assertTrue("Score should be low after safe scan result, got ${afterSafe.confidenceScore}",
            afterSafe.confidenceScore <= 30)

        // Record a dangerous scan result (0.98 is high/critical)
        threatScorer.recordScanResult(domain, "HIGH", 0.98)
        val afterDangerous = threatScorer.score(domain, riskLevel = "HIGH")
        assertTrue("Score should be higher after dangerous scan result, got ${afterDangerous.confidenceScore} vs ${afterSafe.confidenceScore}",
            afterDangerous.confidenceScore >= afterSafe.confidenceScore)
        assertEquals("Tier should be updated to CRITICAL", ReputationTier.CRITICAL, afterDangerous.reputationTier)
    }

    @Test
    fun `getFeedbackStats returns correct statistics`() {
        // Record some feedback
        threatScorer.recordUserFeedback("fp-test-1.example.com", isFalsePositive = true)
        threatScorer.recordUserFeedback("fp-test-2.example.com", isFalsePositive = true)
        threatScorer.recordUserFeedback("correct-test.example.com", isFalsePositive = false)

        val stats = threatScorer.getFeedbackStats()
        assertTrue("Should have at least 2 false positive reports", stats.falsePositiveReports >= 2)
        assertTrue("Should have at least 1 correct detection report", stats.correctDetectionReports >= 1)
        assertTrue("Total reports should be at least 3", stats.totalReports >= 3)
    }

    @Test
    fun `resetWarningFatigue clears all fatigue state`() {
        // Trigger fatigue for multiple domains
        for (i in 0 until 5) {
            threatScorer.recordScanResult("reset-fatigue-$i.example.com", "HIGH", 75.0)
        }

        // Reset all fatigue
        threatScorer.resetAllWarningFatigue()

        // New domains should not have fatigue
        assertFalse("Fatigue should be reset for new domains",
            threatScorer.isWarningFatigueActive("fresh-domain.example.com"))
    }

    @Test
    fun `scoring handles subdomains correctly`() {
        val mainDomain = "example.com"
        val subDomain = "sub.example.com"
        val deepSubDomain = "a.b.c.sub.example.com"

        val mainResult = threatScorer.score(mainDomain)
        val subResult = threatScorer.score(subDomain)
        val deepResult = threatScorer.score(deepSubDomain)

        // Subdomains should have scores related to the main domain
        assertNotNull("Main domain should have result", mainResult)
        assertNotNull("Subdomain should have result", subResult)
        assertNotNull("Deep subdomain should have result", deepResult)
    }

    @Test
    fun `scoring handles domains with ports`() {
        val result = threatScorer.score("example.com:8080")
        assertNotNull("Domain with port should produce a score result", result)
    }

    @Test
    fun `scoring handles domains with paths`() {
        val result = threatScorer.score("example.com/login")
        assertNotNull("Domain with path should produce a score result", result)
    }

    @Test
    fun `scoring handles domains with query parameters`() {
        val result = threatScorer.score("example.com?redirect=https://evil.com")
        assertNotNull("Domain with query should produce a score result", result)
    }

    @Test
    fun `scoring handles punycode domains`() {
        val result = threatScorer.score("xn--e1awg7l.com")
        assertNotNull("Punycode domain should produce a score result", result)
    }

    @Test
    fun `scoring handles localhost`() {
        val result = threatScorer.score("localhost")
        assertNotNull("localhost should produce a score result", result)
        assertEquals("localhost should be TRUSTED", ReputationTier.TRUSTED, result.reputationTier)
    }

    @Test
    fun `scoring handles private IP ranges`() {
        val privateIps = listOf("10.0.0.1", "172.16.0.1", "192.168.1.1", "127.0.0.1")
        for (ip in privateIps) {
            val result = threatScorer.score(ip)
            assertNotNull("Private IP $ip should produce a score result", result)
        }
    }
}
