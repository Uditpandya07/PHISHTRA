/**
 * Browser Compatibility Tests for VPN packet processing.
 *
 * AGENT_ANDROID — Sprint 6, Task 6.3 (P15): Testing & Validation Strategy
 * Subtask 6.3.3: Browser Compatibility Tests
 *
 * Tests that all major browsers work correctly with the VPN active:
 * - Chrome: QUIC fallback, DoH blocking, SNI extraction
 * - Firefox: DoH blocking, HTTPS-only mode
 * - Samsung Internet: Samsung DNS, Samsung QUIC
 * - Brave: Shield compatibility, HTTPS upgrading
 * - WebView: In-app browser interception
 *
 * Privacy: No real browser instances are launched. All tests use
 * mock packet data simulating browser-specific traffic patterns.
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.net.InetAddress
import java.nio.ByteBuffer

/**
 * Tests browser compatibility with the VPN packet processing pipeline.
 *
 * Each browser has specific traffic patterns that must be handled:
 * - Chrome uses QUIC aggressively and has speculative preconnect
 * - Firefox uses DoH by default (Cloudflare)
 * - Samsung Internet uses Samsung DNS servers
 * - Brave has built-in ad/tracker blocking and HTTPS upgrading
 * - WebView is used by many apps for in-app browsing
 */
class BrowserCompatibilityTest {

    private lateinit var packetForwarder: VpnPacketForwarder

    @Before
    fun setUp() = kotlinx.coroutines.runBlocking {
        packetForwarder = VpnPacketForwarder(
            dnsServer = InetAddress.getByName("1.1.1.1"),
            dnsPort = 53,
            socketProtector = {},
            quicBlockingEnabled = true,
            dohBlockingEnabled = true,
            dotBlockingEnabled = true
        )
    }

    // ── Chrome Browser Tests ────────────────────────────────────────────────────

    /**
     * Test that Chrome's QUIC traffic on UDP 443 is blocked,
     * forcing fallback to TCP/TLS.
     */
    @Test
    fun testChromeQuicBlocking() = kotlinx.coroutines.runBlocking {
        // Chrome QUIC Initial packet
        val quicPayload = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01, // QUIC v1 Initial
            0x08.toByte(), // DCID length: 8
            0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, // DCID
            0x00.toByte(), // SCID length: 0
            0x00.toByte(), 0x00.toByte() // Payload
        )
        val udpHeader = byteArrayOf(
            0x1A, 0x2B, // Source port (Chrome ephemeral)
            0x01, 0xBB.toByte(), // Dest port: 443
            ((quicPayload.size + 8) shr 8).toByte(),
            (quicPayload.size + 8).toByte(),
            0x00, 0x00
        )
        val ipPacket = buildIpPacket(17, udpHeader + quicPayload)

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        assertTrue("Chrome QUIC packet on UDP 443 should be dropped",
            action is PacketAction.Drop)
    }

    /**
     * Test that Chrome's speculative preconnect packets are handled.
     * Chrome often preconnects to multiple origins simultaneously.
     */
    @Test
    fun testChromeSpeculativePreconnect() = kotlinx.coroutines.runBlocking {
        // Simulate Chrome preconnecting to multiple origins
        val origins = listOf(
            byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()), // example.com
            byteArrayOf(142.toByte(), 250.toByte(), 80.toByte(), 46.toByte()), // google.com
            byteArrayOf(104.toByte(), 16.toByte(), 132.toByte(), 229.toByte()) // facebook.com
        )

        for (origin in origins) {
            val tcpSyn = buildTcpPacket(
                sourcePort = 12345,
                destPort = 443,
                flags = 0x02, // SYN
                payload = byteArrayOf()
            )
            val ipPacket = buildIpPacketWithDest(6, tcpSyn, origin)

            val action = packetForwarder.inspectPacket(ipPacket) { false }

            // Preconnect SYN packets should pass through
            assertTrue("Chrome preconnect SYN should pass through",
                action is PacketAction.PassThrough || action is PacketAction.Forward)
        }
    }

    /**
     * Test that Chrome's DoH traffic to Google DNS is blocked.
     */
    @Test
    fun testChromeDohBlocking() = kotlinx.coroutines.runBlocking {
        // Chrome uses 8.8.8.8 and 8.8.4.4 for DoH
        val dohIps = listOf(
            byteArrayOf(8, 8, 8, 8),
            byteArrayOf(8, 8, 4, 4)
        )

        for (dohIp in dohIps) {
            val packet = buildMockTcpPacket(
                srcIp = byteArrayOf(10, 0, 0, 2),
                dstIp = dohIp,
                srcPort = 12345,
                dstPort = 443,
                payload = byteArrayOf(0x16, 0x03, 0x01, 0x00, 0x05)
            )

            val action = packetForwarder.inspectPacket(packet) { false }

            assertTrue("Chrome DoH to ${dohIp.joinToString(".")} should be blocked",
                action is PacketAction.Block)
        }
    }

    /**
     * Test that Chrome's TCP/TLS fallback works after QUIC blocking.
     * Chrome should successfully establish TCP connections on port 443
     * to non-DoH IPs after QUIC is blocked.
     */
    @Test
    fun testChromeTcpFallbackAfterQuicBlocking() = kotlinx.coroutines.runBlocking {
        // After QUIC is blocked, Chrome should fall back to TCP/TLS
        val tcpSyn = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x02, // SYN
            payload = byteArrayOf()
        )
        val ipPacket = buildIpPacketWithDest(6, tcpSyn,
            byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()))

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        // TCP SYN to non-DoH IP should pass through
        assertTrue("Chrome TCP fallback should pass through",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }

    // ── Firefox Browser Tests ───────────────────────────────────────────────────

    /**
     * Test that Firefox's default DoH (Cloudflare) is blocked.
     */
    @Test
    fun testFirefoxDohBlocking() = kotlinx.coroutines.runBlocking {
        // Firefox uses Cloudflare DoH by default (1.1.1.1, 1.0.0.1)
        val dohIps = listOf(
            byteArrayOf(1, 1, 1, 1),
            byteArrayOf(1, 0, 0, 1)
        )

        for (dohIp in dohIps) {
            val packet = buildMockTcpPacket(
                srcIp = byteArrayOf(10, 0, 0, 2),
                dstIp = dohIp,
                srcPort = 12345,
                dstPort = 443,
                payload = byteArrayOf(0x16, 0x03, 0x01, 0x00, 0x05)
            )

            val action = packetForwarder.inspectPacket(packet) { false }

            assertTrue("Firefox DoH to ${dohIp.joinToString(".")} should be blocked",
                action is PacketAction.Block)
        }
    }

    /**
     * Test that Firefox HTTPS-only mode traffic is handled.
     * Firefox in HTTPS-only mode will refuse HTTP connections.
     */
    @Test
    fun testFirefoxHttpsOnlyMode() = kotlinx.coroutines.runBlocking {
        // Firefox HTTPS-only mode means all traffic should be on port 443
        val tlsClientHello = createTls12ClientHello("mozilla.org")
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x10, // ACK
            payload = tlsClientHello
        )
        val ipPacket = buildIpPacketWithDest(6, tcpPacket,
            byteArrayOf(34.toByte(), 120.toByte(), 208.toByte(), 123.toByte()))

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        // HTTPS traffic should pass through
        assertTrue("Firefox HTTPS traffic should pass through",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }

    /**
     * Test that Firefox DNS over HTTPS queries are detected and blocked.
     */
    @Test
    fun testFirefoxDohQueryDetection() = kotlinx.coroutines.runBlocking {
        // Firefox sends DNS queries as HTTPS POST requests to DoH providers
        val httpPostQuery = "POST /dns-query HTTP/1.1\r\nHost: 1.1.1.1\r\n\r\n".toByteArray()
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x18, // ACK + PSH
            payload = httpPostQuery
        )
        val ipPacket = buildIpPacketWithDest(6, tcpPacket,
            byteArrayOf(1, 1, 1, 1))

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        // DoH query to Cloudflare should be blocked
        assertTrue("Firefox DoH query to Cloudflare should be blocked",
            action is PacketAction.Block)
    }

    // ── Samsung Internet Browser Tests ──────────────────────────────────────────

    /**
     * Test that Samsung Internet's Samsung DNS is handled.
     * Samsung devices may use Samsung DNS servers.
     */
    @Test
    fun testSamsungInternetSamsungDns() = kotlinx.coroutines.runBlocking {
        // Samsung DNS servers
        val samsungDnsServers = listOf(
            byteArrayOf(210.toByte(), 118, 0, 10),
            byteArrayOf(210.toByte(), 118, 0, 11)
        )

        for (dnsServer in samsungDnsServers) {
            val dnsQuery = buildDnsQuery("samsung-example.com")
            val packet = buildMockUdpPacket(
                srcIp = byteArrayOf(10, 0, 0, 2),
                dstIp = dnsServer,
                srcPort = 12345,
                dstPort = 53,
                payload = dnsQuery
            )

            val action = packetForwarder.inspectPacket(packet) { false }

            // DNS queries to Samsung DNS should be inspected (not dropped)
            assertFalse("Samsung DNS query should not be dropped",
                action is PacketAction.Drop)
        }
    }

    /**
     * Test that Samsung Internet traffic on port 443 is handled correctly.
     */
    @Test
    fun testSamsungInternetHttpsTraffic() = kotlinx.coroutines.runBlocking {
        val tlsClientHello = createTls12ClientHello("samsung.com")
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x10, // ACK
            payload = tlsClientHello
        )
        // Use a non-DoH IP (93.184.216.34 = example.com) to avoid DoH endpoint blocking
        val ipPacket = buildIpPacketWithDest(6, tcpPacket,
            byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()))

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        assertTrue("Samsung Internet HTTPS traffic should pass through",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }

    // ── Brave Browser Tests ─────────────────────────────────────────────────────

    /**
     * Test that Brave's built-in ad/tracker blocking doesn't interfere
     * with VPN packet processing.
     */
    @Test
    fun testBraveShieldCompatibility() = kotlinx.coroutines.runBlocking {
        // Brave shields may modify DNS behavior - ensure our VPN still works
        val dnsQuery = buildDnsQuery("brave-test.com")
        val packet = buildMockUdpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1),
            srcPort = 12345,
            dstPort = 53,
            payload = dnsQuery
        )

        val action = packetForwarder.inspectPacket(packet) { domain ->
            domain == "brave-test.com"
        }

        // Blocked domains should still get sinkhole response
        assertTrue("Brave blocked domain should get Block action",
            action is PacketAction.Block)
    }

    /**
     * Test that Brave's HTTPS upgrading doesn't cause issues.
     * Brave automatically upgrades HTTP to HTTPS when possible.
     */
    @Test
    fun testBraveHttpsUpgrading() = kotlinx.coroutines.runBlocking {
        // Brave may send HTTPS requests even for HTTP URLs
        val tlsClientHello = createTls12ClientHello("example.com")
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x10, // ACK
            payload = tlsClientHello
        )
        val ipPacket = buildIpPacketWithDest(6, tcpPacket,
            byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()))

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        assertTrue("Brave HTTPS upgraded traffic should pass through",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }

    /**
     * Test that Brave's aggressive QUIC usage is blocked.
     */
    @Test
    fun testBraveQuicBlocking() = kotlinx.coroutines.runBlocking {
        // Brave uses QUIC similarly to Chrome
        val quicPayload = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01,
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )
        val udpHeader = byteArrayOf(
            0x00, 0x00,
            0x01, 0xBB.toByte(),
            ((quicPayload.size + 8) shr 8).toByte(),
            (quicPayload.size + 8).toByte(),
            0x00, 0x00
        )
        val ipPacket = buildIpPacket(17, udpHeader + quicPayload)

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        assertTrue("Brave QUIC packet should be dropped",
            action is PacketAction.Drop)
    }

    // ── WebView Browser Tests ───────────────────────────────────────────────────

    /**
     * Test that WebView (in-app browser) traffic is intercepted correctly.
     */
    @Test
    fun testWebViewTrafficInterception() = kotlinx.coroutines.runBlocking {
        // WebView is used by many apps for in-app browsing
        val dnsQuery = buildDnsQuery("webview-content.com")
        val packet = buildMockUdpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1),
            srcPort = 12345,
            dstPort = 53,
            payload = dnsQuery
        )

        val action = packetForwarder.inspectPacket(packet) { domain ->
            domain == "webview-content.com"
        }

        assertTrue("WebView blocked domain should get Block action",
            action is PacketAction.Block)
    }

    /**
     * Test that WebView HTTPS traffic is inspected for SNI.
     */
    @Test
    fun testWebViewHttpsSniExtraction() = kotlinx.coroutines.runBlocking {
        val tlsClientHello = createTls12ClientHello("webview-app.com")
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x10, // ACK
            payload = tlsClientHello
        )
        val ipPacket = buildIpPacketWithDest(6, tcpPacket,
            byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()))

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        assertTrue("WebView HTTPS traffic should pass through",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }

    // ── Cross-Browser Tests ─────────────────────────────────────────────────────

    /**
     * Test that all browsers' DNS queries are handled consistently.
     */
    @Test
    fun testCrossBrowserDnsConsistency() = kotlinx.coroutines.runBlocking {
        val testDomains = listOf(
            "chrome-test.com",
            "firefox-test.com",
            "samsung-test.com",
            "brave-test.com",
            "webview-test.com"
        )

        for (domain in testDomains) {
            val dnsQuery = buildDnsQuery(domain)
            val packet = buildMockUdpPacket(
                srcIp = byteArrayOf(10, 0, 0, 2),
                dstIp = byteArrayOf(1, 1, 1, 1),
                srcPort = 12345,
                dstPort = 53,
                payload = dnsQuery
            )

            // Block all test domains
            val action = packetForwarder.inspectPacket(packet) { d ->
                d in testDomains
            }

            assertTrue("$domain should be blocked consistently",
                action is PacketAction.Block)
        }
    }

    /**
     * Test that all browsers' allowed domains are forwarded consistently.
     */
    @Test
    fun testCrossBrowserAllowedDomains() = kotlinx.coroutines.runBlocking {
        val allowedDomains = listOf(
            "safe-chrome.com",
            "safe-firefox.com",
            "safe-samsung.com",
            "safe-brave.com",
            "safe-webview.com"
        )

        for (domain in allowedDomains) {
            val dnsQuery = buildDnsQuery(domain)
            val packet = buildMockUdpPacket(
                srcIp = byteArrayOf(10, 0, 0, 2),
                dstIp = byteArrayOf(1, 1, 1, 1),
                srcPort = 12345,
                dstPort = 53,
                payload = dnsQuery
            )

            val action = packetForwarder.inspectPacket(packet) { false }

            assertTrue("$domain should be forwarded consistently",
                action is PacketAction.Forward || action is PacketAction.PassThrough)
        }
    }

    // ── Browser Profile Detection Tests ─────────────────────────────────────────

    /**
     * Test that BrowserProfile correctly identifies Chrome traffic patterns.
     */
    @Test
    fun testBrowserProfileChromeDetection() = kotlinx.coroutines.runBlocking {
        val chromeProfile = BrowserProfile.ALL_PROFILES.find { it.displayName == "Chrome" }
        assertNotNull("Chrome profile should exist", chromeProfile)
        assertEquals("Chrome should block QUIC", true, chromeProfile?.blockQuic)
        assertEquals("Chrome should block DoH", true, chromeProfile?.blockDoh)
        assertTrue("Chrome should have DoH provider IPs",
            chromeProfile?.dohProviderIps?.isNotEmpty() == true)
    }

    /**
     * Test that BrowserProfile correctly identifies Firefox traffic patterns.
     */
    @Test
    fun testBrowserProfileFirefoxDetection() = kotlinx.coroutines.runBlocking {
        val firefoxProfile = BrowserProfile.ALL_PROFILES.find { it.displayName == "Firefox" }
        assertNotNull("Firefox profile should exist", firefoxProfile)
        assertEquals("Firefox should not block QUIC", false, firefoxProfile?.blockQuic)
        assertEquals("Firefox should block DoH", true, firefoxProfile?.blockDoh)
        assertTrue("Firefox should have DoH provider IPs",
            firefoxProfile?.dohProviderIps?.isNotEmpty() == true)
    }

    /**
     * Test that BrowserProfile correctly identifies Samsung Internet.
     */
    @Test
    fun testBrowserProfileSamsungDetection() = kotlinx.coroutines.runBlocking {
        val samsungProfile = BrowserProfile.ALL_PROFILES.find { it.displayName == "Samsung Internet" }
        assertNotNull("Samsung Internet profile should exist", samsungProfile)
        assertTrue("Samsung Internet should have custom DNS handling",
            samsungProfile?.samsungDnsHandling == true)
    }

    /**
     * Test that BrowserProfile correctly identifies Brave.
     */
    @Test
    fun testBrowserProfileBraveDetection() = kotlinx.coroutines.runBlocking {
        val braveProfile = BrowserProfile.ALL_PROFILES.find { it.displayName == "Brave" }
        assertNotNull("Brave profile should exist", braveProfile)
        assertEquals("Brave should block QUIC", true, braveProfile?.blockQuic)
        assertTrue("Brave should have shield compatibility",
            braveProfile?.handleShieldCompatibility == true)
    }

    // ── Helper Methods ──────────────────────────────────────────────────────────

    private fun buildIpPacket(protocol: Int, payload: ByteArray): ByteArray {
        val totalLength = 20 + payload.size
        val header = byteArrayOf(
            0x45, 0x00,
            (totalLength shr 8).toByte(), totalLength.toByte(),
            0x00, 0x00, 0x00, 0x00,
            0x40, protocol.toByte(),
            0x00, 0x00,
            0x0A, 0x00, 0x00, 0x01,
            0x08, 0x08, 0x08, 0x08
        )
        return header + payload
    }

    private fun buildIpPacketWithDest(
        protocol: Int,
        payload: ByteArray,
        destIp: ByteArray
    ): ByteArray {
        val totalLength = 20 + payload.size
        val header = byteArrayOf(
            0x45, 0x00,
            (totalLength shr 8).toByte(), totalLength.toByte(),
            0x00, 0x00, 0x00, 0x00,
            0x40, protocol.toByte(),
            0x00, 0x00,
            0x0A, 0x00, 0x00, 0x01,
            destIp[0], destIp[1], destIp[2], destIp[3]
        )
        return header + payload
    }

    private fun buildMockUdpPacket(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        payload: ByteArray
    ): ByteArray {
        val ipHeaderLength = 20
        val udpHeaderLength = 8
        val totalLength = ipHeaderLength + udpHeaderLength + payload.size
        val buffer = ByteBuffer.allocate(totalLength)
        buffer.put(0x45.toByte())
        buffer.put(0x00.toByte())
        buffer.putShort(totalLength.toShort())
        buffer.putShort(0x0000)
        buffer.putShort(0x4000)
        buffer.put(0x40.toByte())
        buffer.put(0x11.toByte())
        buffer.putShort(0x0000)
        buffer.put(srcIp)
        buffer.put(dstIp)
        buffer.putShort(srcPort.toShort())
        buffer.putShort(dstPort.toShort())
        buffer.putShort((udpHeaderLength + payload.size).toShort())
        buffer.putShort(0x0000)
        buffer.put(payload)
        return buffer.array()
    }

    private fun buildMockTcpPacket(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        payload: ByteArray
    ): ByteArray {
        val ipHeaderLength = 20
        val tcpHeaderLength = 22
        val totalLength = ipHeaderLength + tcpHeaderLength + payload.size
        val buffer = ByteBuffer.allocate(totalLength)
        buffer.put(0x45.toByte())
        buffer.put(0x00.toByte())
        buffer.putShort(totalLength.toShort())
        buffer.putShort(0x0000)
        buffer.putShort(0x4000)
        buffer.put(0x40.toByte())
        buffer.put(0x06.toByte())
        buffer.putShort(0x0000)
        buffer.put(srcIp)
        buffer.put(dstIp)
        buffer.putShort(srcPort.toShort())
        buffer.putShort(dstPort.toShort())
        buffer.putInt(100)
        buffer.putInt(200)
        buffer.putShort(((tcpHeaderLength / 4) shl 12).toShort())
        buffer.put(0x10.toByte())
        buffer.put(0x00.toByte())
        buffer.putShort(0xFFFF.toShort())
        buffer.putShort(0x0000)
        buffer.putShort(0x0000)
        buffer.put(payload)
        return buffer.array()
    }

    private fun buildTcpPacket(
        sourcePort: Int,
        destPort: Int,
        flags: Int,
        payload: ByteArray
    ): ByteArray {
        val dataOffset = 5
        val tcpHeader = byteArrayOf(
            (sourcePort shr 8).toByte(), sourcePort.toByte(),
            (destPort shr 8).toByte(), destPort.toByte(),
            0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0x00,
            (dataOffset shl 4).toByte(), flags.toByte(),
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00
        )
        return tcpHeader + payload
    }

    private fun buildDnsQuery(domain: String): ByteArray {
        val buffer = java.io.ByteArrayOutputStream()
        buffer.write(0x12); buffer.write(0x34)
        buffer.write(0x01); buffer.write(0x00)
        buffer.write(0x00); buffer.write(0x01)
        buffer.write(0x00); buffer.write(0x00)
        buffer.write(0x00); buffer.write(0x00)
        buffer.write(0x00); buffer.write(0x00)
        val labels = domain.split(".")
        for (label in labels) {
            buffer.write(label.length)
            for (ch in label) buffer.write(ch.code)
        }
        buffer.write(0x00)
        buffer.write(0x00); buffer.write(0x01)
        buffer.write(0x00); buffer.write(0x01)
        return buffer.toByteArray()
    }

    private fun createTls12ClientHello(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val sniExtension = buildSniExtension(domainBytes)
        val clientHelloBody = buildClientHelloBody(0x0303, sniExtension)
        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01,
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody
        val recordLength = handshake.size
        return byteArrayOf(
            0x16, 0x03, 0x01,
            (recordLength shr 8).toByte(), recordLength.toByte()
        ) + handshake
    }

    private fun buildSniExtension(domainBytes: ByteArray): ByteArray {
        val serverNameListLength = 1 + 2 + domainBytes.size
        val extensionLength = 2 + serverNameListLength
        return byteArrayOf(
            0x00, 0x00,
            (extensionLength shr 8).toByte(), extensionLength.toByte(),
            (serverNameListLength shr 8).toByte(), serverNameListLength.toByte(),
            0x00,
            (domainBytes.size shr 8).toByte(), domainBytes.size.toByte()
        ) + domainBytes
    }

    private fun buildClientHelloBody(tlsVersion: Int, extensions: ByteArray): ByteArray {
        val random = ByteArray(32) { it.toByte() }
        val cipherSuites = byteArrayOf(0x00, 0x02, 0x00, 0x2F)
        val compression = byteArrayOf(0x01, 0x00)
        val extensionsLength = extensions.size
        return byteArrayOf(
            (tlsVersion shr 8).toByte(), tlsVersion.toByte()
        ) + random +
                byteArrayOf(0x00) +
                cipherSuites +
                compression +
                (extensionsLength shr 8).toByte() + extensionsLength.toByte() +
                extensions
    }
}
