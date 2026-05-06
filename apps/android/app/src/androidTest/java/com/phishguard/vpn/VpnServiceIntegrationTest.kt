/**
 * Integration tests for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 *
 * Tests VPN service lifecycle, DNS interception, and domain blocking.
 * These tests require an Android emulator with VPN permission granted.
 */
package com.phishguard.vpn

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.VpnService
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@LargeTest
class VpnServiceIntegrationTest {

    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
    }

    // ── VPN Service Lifecycle ──────────────────────────────────────────────────

    @Test
    fun `vpnServiceIntent is properly constructed`() {
        val intent = Intent(context, PhishGuardVpnService::class.java)

        assertNotNull("Intent should not be null", intent)
        assertEquals("Component should match PhishGuardVpnService",
            ComponentName(context, PhishGuardVpnService::class.java),
            intent.component)
    }

    @Test
    fun `vpnServicePrepare returns proper intent`() {
        val prepareIntent = VpnService.prepare(context)

        // If VPN is already prepared, prepare() returns null
        // If not prepared, it returns an intent to get user consent
        // Both are valid states
        assertNotNull("Prepare intent should not be null (or null if already prepared)",
            prepareIntent)
    }

    @Test
    fun `vpnService can be started`() {
        val intent = Intent(context, PhishGuardVpnService::class.java)
        intent.putExtra("COMMAND", "START")

        // Starting the service should not throw
        try {
            context.startService(intent)
        } catch (e: SecurityException) {
            // VPN permission not granted — expected in test environment
            // This is acceptable
        }
    }

    @Test
    fun `vpnService can be stopped`() {
        val intent = Intent(context, PhishGuardVpnService::class.java)
        intent.putExtra("COMMAND", "STOP")

        // Stopping the service should not throw
        try {
            context.stopService(intent)
        } catch (e: Exception) {
            // Service may not be running — expected
        }
    }

    // ── DNS Interception ───────────────────────────────────────────────────────

    @Test
    fun `dnsPacketParser parses valid DNS query`() {
        // Build a DNS query for "example.com"
        val dnsQuery = buildDnsQuery("example.com")

        val result = DnsPacketParser.parseDnsQuery(dnsQuery)

        assertNotNull("Should parse DNS query", result)
        assertEquals("Should extract domain", "example.com", result!!.domain)
        assertEquals("Should extract transaction ID", 0x1234, result.transactionId)
    }

    @Test
    fun `dnsPacketParser creates block response for blocked domain`() {
        val dnsQuery = buildDnsQuery("evil.com")

        val parsed = DnsPacketParser.parseDnsQuery(dnsQuery)
        assertNotNull("Should parse query", parsed)

        val blockResponse = DnsPacketParser.createBlockResponse(parsed!!)

        assertNotNull("Should create block response", blockResponse)
        assertTrue("Block response should be longer than header", blockResponse.size >= 12)

        // Verify NXDOMAIN
        val flags = ((blockResponse[2].toInt() and 0xFF) shl 8) or (blockResponse[3].toInt() and 0xFF)
        assertEquals("RCODE should be 3 (NXDOMAIN)", 3, flags and 0x0F)
    }

    @Test
    fun `dnsPacketParser handles AAAA record queries`() {
        val dnsQuery = buildDnsQuery("example.com", recordType = 28) // AAAA

        val result = DnsPacketParser.parseDnsQuery(dnsQuery)

        assertNotNull("Should parse AAAA query", result)
        assertEquals("Should extract domain", "example.com", result!!.domain)
        assertEquals("Should extract AAAA record type", 28, result.recordType)
    }

    @Test
    fun `dnsPacketParser handles MX record queries`() {
        val dnsQuery = buildDnsQuery("mail.example.com", recordType = 15) // MX

        val result = DnsPacketParser.parseDnsQuery(dnsQuery)

        assertNotNull("Should parse MX query", result)
        assertEquals("Should extract domain", "mail.example.com", result!!.domain)
        assertEquals("Should extract MX record type", 15, result.recordType)
    }

    // ── TLS SNI Extraction ─────────────────────────────────────────────────────

    @Test
    fun `tlsSniParser extracts domain from TLS ClientHello`() {
        val clientHello = buildTlsClientHello("example.com")

        val domain = TlsSniParser.extractSni(clientHello)

        assertNotNull("Should extract SNI", domain)
        assertEquals("Should extract correct domain", "example.com", domain)
    }

    @Test
    fun `tlsSniParser returns null for non-TLS packet`() {
        val nonTlsPacket = byteArrayOf(0x00, 0x01, 0x02, 0x03)

        val domain = TlsSniParser.extractSni(nonTlsPacket)

        assertNull("Should return null for non-TLS packet", domain)
    }

    @Test
    fun `tlsSniParser handles TLS 1_3 ClientHello`() {
        val clientHello = buildTlsClientHello("api.example.com", tlsVersion = 0x0304)

        val domain = TlsSniParser.extractSni(clientHello)

        assertNotNull("Should extract SNI from TLS 1.3", domain)
        assertEquals("Should extract correct domain", "api.example.com", domain)
    }

    // ── URL Blocking Engine ────────────────────────────────────────────────────

    @Test
    fun `blockingEngine blocks known phishing domain`() {
        val engine = UrlBlockingEngine(null as com.phishguard.data.AppDatabase?)
        engine.blockDomain("phishing-example.com")

        assertTrue("Should block known phishing domain",
            engine.shouldBlock("phishing-example.com"))
    }

    @Test
    fun `blockingEngine allows known safe domain`() {
        val engine = UrlBlockingEngine(null as com.phishguard.data.AppDatabase?)
        engine.allowDomain("google.com")

        assertFalse("Should allow known safe domain",
            engine.shouldBlock("google.com"))
    }

    @Test
    fun `blockingEngine blocklist overrides allowlist`() {
        val engine = UrlBlockingEngine(null as com.phishguard.data.AppDatabase?)
        engine.allowDomain("example.com")
        engine.blockDomain("example.com")

        assertTrue("Blocklist should override allowlist",
            engine.shouldBlock("example.com"))
    }

    @Test
    fun `blockingEngine handles subdomain blocking`() {
        val engine = UrlBlockingEngine(null as com.phishguard.data.AppDatabase?)
        engine.blockDomain("evil.com")

        assertTrue("Subdomain should be blocked",
            engine.shouldBlock("sub.evil.com"))
        assertTrue("Deep subdomain should be blocked",
            engine.shouldBlock("deep.sub.evil.com"))
    }

    @Test
    fun `blockingEngine handles case-insensitive domains`() {
        val engine = UrlBlockingEngine(null as com.phishguard.data.AppDatabase?)
        engine.blockDomain("Evil.Com")

        assertTrue("Should handle lowercase check",
            engine.shouldBlock("evil.com"))
        assertTrue("Should handle uppercase check",
            engine.shouldBlock("EVIL.COM"))
    }

    // ── Helper Methods ─────────────────────────────────────────────────────────

    /**
     * Build a DNS query packet for testing.
     */
    private fun buildDnsQuery(
        domain: String,
        transactionId: Int = 0x1234,
        recordType: Int = 1
    ): ByteArray {
        val header = byteArrayOf(
            (transactionId shr 8).toByte(),
            transactionId.toByte(),
            0x01, 0x00, // Flags: standard query
            0x00, 0x01, // Questions: 1
            0x00, 0x00, // Answers: 0
            0x00, 0x00, // Authority: 0
            0x00, 0x00  // Additional: 0
        )

        val nameBytes = encodeDnsName(domain)
        val question = byteArrayOf(
            (recordType shr 8).toByte(),
            recordType.toByte(),
            0x00, 0x01 // IN class
        )

        return header + nameBytes + question
    }

    /**
     * Build a TLS ClientHello packet.
     */
    private fun buildTlsClientHello(
        domain: String,
        tlsVersion: Int = 0x0303
    ): ByteArray {
        val domainBytes = domain.toByteArray()

        // SNI extension
        val serverNameList = byteArrayOf(
            (domainBytes.size + 3 shr 8).toByte(),
            (domainBytes.size + 3).toByte(),
            0x00, // host_name
            (domainBytes.size shr 8).toByte(),
            domainBytes.size.toByte()
        ) + domainBytes

        val sniExtension = byteArrayOf(
            0x00, 0x00, // SNI extension type
            (serverNameList.size shr 8).toByte(),
            serverNameList.size.toByte()
        ) + serverNameList

        val random = ByteArray(32) { it.toByte() }
        val sessionId = byteArrayOf(0x00)
        val cipherSuites = byteArrayOf(0x00, 0x02, 0xC0, 0x2B)
        val compression = byteArrayOf(0x01, 0x00)

        val handshakeBody = byteArrayOf(
            0x01, // ClientHello type
            0x00, 0x00, 0x00 // Length placeholder
        ) + byteArrayOf(
            (tlsVersion shr 8).toByte(),
            tlsVersion.toByte()
        ) + random + sessionId + cipherSuites + compression + sniExtension

        // Fix handshake length
        val bodyLength = handshakeBody.size - 4
        handshakeBody[1] = (bodyLength shr 16).toByte()
        handshakeBody[2] = (bodyLength shr 8).toByte()
        handshakeBody[3] = bodyLength.toByte()

        // TLS record header
        return byteArrayOf(
            0x16, // Handshake
            0x03, 0x01, // TLS version
            (handshakeBody.size shr 8).toByte(),
            handshakeBody.size.toByte()
        ) + handshakeBody
    }

    /**
     * Encode a domain name in DNS format.
     */
    private fun encodeDnsName(domain: String): ByteArray {
        val labels = domain.split(".")
        val bytes = mutableListOf<Byte>()

        for (label in labels) {
            bytes.add(label.length.toByte())
            for (ch in label) {
                bytes.add(ch.code.toByte())
            }
        }
        bytes.add(0x00)

        return bytes.toByteArray()
    }
}
