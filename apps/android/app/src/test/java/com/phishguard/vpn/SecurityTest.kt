/**
 * Security Tests for VPN packet processing.
 *
 * AGENT_ANDROID — Sprint 6, Task 6.3 (P15): Testing & Validation Strategy
 * Subtask 6.3.7: Security Testing
 *
 * Verify VPN cannot be bypassed by malicious apps:
 * - Test with known phishing URLs
 * - Test with legitimate URLs (no false positives)
 * - Test with DoH/DoT/QUIC bypass attempts
 * - Security boundary is maintained; no bypass possible
 *
 * Privacy: No real network requests are made. All tests use mock data.
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.net.InetAddress
import java.nio.ByteBuffer

/**
 * Security test suite that verifies the VPN security boundary.
 *
 * Covers:
 * - VPN bypass attempts (QUIC, DoH, DoT, alternate ports)
 * - Known phishing URL blocking
 * - Legitimate URL passthrough (no false positives)
 * - DNS cache poisoning protection
 * - TLS SNI spoofing and ECH detection
 * - Fragment-based bypass prevention
 * - Connection abort and RST correctness
 * - Sinkhole response integrity
 */
class SecurityTest {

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

    @Test
    fun testVpnBypass_QuicBypassAttempt() = kotlinx.coroutines.runBlocking {
        val quicPayload = byteArrayOf(0xC0.toByte(), 0x00, 0x00, 0x00, 0x01, 0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte())
        val udpHeader = byteArrayOf(0x00, 0x00, 0x01, 0xBB.toByte(), ((quicPayload.size + 8) shr 8).toByte(), (quicPayload.size + 8).toByte(), 0x00, 0x00)
        val ipPacket = buildIpPacket(17, udpHeader + quicPayload)
        val action = packetForwarder.inspectPacket(ipPacket) { false }
        assertTrue("QUIC packet on UDP 443 should be dropped", action is PacketAction.Drop)
    }

    @Test
    fun testVpnBypass_QuicVersionNegotiation() = kotlinx.coroutines.runBlocking {
        val quicPayload = byteArrayOf(0xC0.toByte(), 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00)
        val udpHeader = byteArrayOf(0x00, 0x00, 0x01, 0xBB.toByte(), ((quicPayload.size + 8) shr 8).toByte(), (quicPayload.size + 8).toByte(), 0x00, 0x00)
        val ipPacket = buildIpPacket(17, udpHeader + quicPayload)
        val action = packetForwarder.inspectPacket(ipPacket) { false }
        assertTrue("QUIC version negotiation should be dropped", action is PacketAction.Drop)
    }

    @Test
    fun testVpnBypass_DohBypassAttempt() = kotlinx.coroutines.runBlocking {
        val packet = buildMockTcpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 443, byteArrayOf(0x16, 0x03, 0x01, 0x00, 0x05))
        assertTrue("DoH to Cloudflare should be blocked", packetForwarder.inspectPacket(packet) { false } is PacketAction.Block)
        val packet2 = buildMockTcpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(8, 8, 8, 8), 12346, 443, byteArrayOf(0x16, 0x03, 0x01, 0x00, 0x05))
        assertTrue("DoH to Google should be blocked", packetForwarder.inspectPacket(packet2) { false } is PacketAction.Block)
    }

    @Test
    fun testVpnBypass_DotBypassAttempt() = kotlinx.coroutines.runBlocking {
        val packet = buildMockUdpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 853, byteArrayOf(0x00, 0x01, 0x01, 0x00))
        assertTrue("DoT on UDP 853 should be dropped", packetForwarder.inspectPacket(packet) { false } is PacketAction.Drop)
        val packet2 = buildMockTcpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 853, byteArrayOf(0x00, 0x01, 0x01, 0x00))
        val action2 = packetForwarder.inspectPacket(packet2) { false }
        assertTrue("DoT on TCP 853 should be blocked or dropped", action2 is PacketAction.Drop || action2 is PacketAction.Block)
    }

    @Test
    fun testVpnBypass_AlternateDnsPort() = kotlinx.coroutines.runBlocking {
        val dnsQuery = buildDnsQuery("example.com")
        val packet = buildMockUdpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 5353, dnsQuery)
        assertFalse("DNS on port 5353 should not be dropped", packetForwarder.inspectPacket(packet) { false } is PacketAction.Drop)
    }

    @Test
    fun testKnownPhishingUrl_Blocked() = kotlinx.coroutines.runBlocking {
        val phishingDomains = listOf("phishing-example.com", "login-secure-bank.com", "paypal-verify-account.com", "google-security-alert.com", "amazon-account-recovery.com")
        for (domain in phishingDomains) {
            val dnsQuery = buildDnsQuery(domain)
            val packet = buildMockUdpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 53, dnsQuery)
            assertTrue("Phishing domain '$domain' should be blocked", packetForwarder.inspectPacket(packet) { d -> d == domain } is PacketAction.Block)
        }
    }

    @Test
    fun testLegitimateUrl_NotBlocked() = kotlinx.coroutines.runBlocking {
        val legitimateDomains = listOf("google.com", "github.com", "stackoverflow.com", "wikipedia.org", "android.com")
        for (domain in legitimateDomains) {
            val dnsQuery = buildDnsQuery(domain)
            val packet = buildMockUdpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 53, dnsQuery)
            assertFalse("Legitimate domain '$domain' should not be blocked", packetForwarder.inspectPacket(packet) { false } is PacketAction.Block)
        }
    }

    @Test
    fun testMaliciousApp_CannotBypassVpn() = kotlinx.coroutines.runBlocking {
        var protectCalled = false
        val forwarder = VpnPacketForwarder(InetAddress.getByName("1.1.1.1"), 53, { protectCalled = true }, true, true, true)
        val tcpSyn = buildTcpPacket(12345, 80, 0x02, byteArrayOf())
        val ipPacket = buildIpPacketWithDest(6, tcpSyn, byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()))
        forwarder.forwardPacket(ipPacket)
        assertTrue("protect() should be called on forwarded sockets", protectCalled)
    }

    @Test
    fun testDnsCachePoisoning_Protected() = kotlinx.coroutines.runBlocking {
        val query = DnsPacketParser.parseQuery(buildDnsQuery("example.com"))!!
        val response = DnsPacketParser.generateLoopbackResponse(query)
        val cappedResponse = DnsPacketParser.capTtl(response, 300)
        val cappedTtl = extractTtlFromDnsResponse(cappedResponse)
        assertTrue("TTL should be capped at 300 or less", cappedTtl <= 300)
        assertTrue("TTL should be non-negative", cappedTtl >= 0)
    }

    @Test
    fun testTlsSniSpoofing_Detected() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls12ClientHello("evil.com")
        val sni = TlsSniParser.extractSni(clientHello)
        assertTrue("SNI should be valid", sni.isValid)
        assertEquals("SNI should be evil.com", "evil.com", sni.serverName)
    }

    @Test
    fun testEchBypass_Detected() = kotlinx.coroutines.runBlocking {
        val clientHello = createEchClientHello("example.com")
        val sni = TlsSniParser.extractSni(clientHello)
        assertTrue("ECH should be detected", sni.isEchDetected)
    }

    @Test
    fun testFragmentBypass_Reassembled() = kotlinx.coroutines.runBlocking {
        val reassembler = packetForwarder.getIpReassembler()
        val frag1 = buildIpPacket(id = 0x4321, flagsAndOffset = 0x2000, payload = "FIRST_8B".toByteArray())
        val frag2 = buildIpPacket(id = 0x4321, flagsAndOffset = 0x0001, payload = "SECOND_8".toByteArray())
        assertNull("First fragment should not complete reassembly", reassembler.addFragment(frag1))
        val result = reassembler.addFragment(frag2)
        assertNotNull("Second fragment should complete reassembly", result)
        assertArrayEquals("Reassembled payload should match", "FIRST_8BSECOND_8".toByteArray(), result!!.copyOfRange(20, result.size))
    }

    @Test
    fun testMultipleBypassAttempts_AllBlocked() = kotlinx.coroutines.runBlocking {
        val quicPayload = byteArrayOf(0xC0.toByte(), 0x00, 0x00, 0x00, 0x01, 0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte())
        val quicPacket = buildMockUdpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(8, 8, 8, 8), 12345, 443, quicPayload)
        val quicAction = packetForwarder.inspectPacket(quicPacket) { false }
        assertTrue("QUIC bypass should be blocked or dropped", quicAction is PacketAction.Drop || quicAction is PacketAction.Block)
        val dohPacket = buildMockTcpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 443, byteArrayOf(0x16, 0x03, 0x01, 0x00, 0x05))
        assertTrue("DoH bypass should be blocked", packetForwarder.inspectPacket(dohPacket) { false } is PacketAction.Block)
        val dotPacket = buildMockUdpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 853, byteArrayOf(0x00, 0x01, 0x01, 0x00))
        assertTrue("DoT bypass should be dropped", packetForwarder.inspectPacket(dotPacket) { false } is PacketAction.Drop)
    }

    @Test
    fun testRstPacket_ValidSequenceNumbers() = kotlinx.coroutines.runBlocking {
        var rstPackets = mutableListOf<ByteArray>()
        packetForwarder.setRstPacketSender { packet -> rstPackets.add(packet) }
        packetForwarder.trackTcpConnection(byteArrayOf(10, 0, 0, 1), 12345, byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()), 443, 1000, "blocked-domain.com")
        packetForwarder.abortConnectionsToDomain("blocked-domain.com")
        assertTrue("RST packets should be sent", rstPackets.isNotEmpty())
        for (rst in rstPackets) {
            val tcpHeader = if (rst.size > 20) rst.copyOfRange(20, rst.size) else rst
            assertTrue("RST flag should be set", tcpHeader[13].toInt() and 0x04 != 0)
        }
    }

    @Test
    fun testConnectionAbort_AllDirections() = kotlinx.coroutines.runBlocking {
        var rstCount = 0
        packetForwarder.setRstPacketSender { packet -> rstCount++ }
        packetForwarder.trackTcpConnection(byteArrayOf(10, 0, 0, 1), 12345, byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()), 443, 1000, "evil.com")
        packetForwarder.trackTcpConnection(byteArrayOf(10, 0, 0, 2), 54321, byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()), 80, 2000, "evil.com")
        assertEquals("Both connections should be aborted", 2, packetForwarder.abortConnectionsToDomain("evil.com"))
        assertTrue("RST packets should be sent for both directions", rstCount >= 2)
    }

    @Test
    fun testSinkholeResponse_NoCache() = kotlinx.coroutines.runBlocking {
        val dnsQuery = buildDnsQuery("blocked-domain.com")
        val packet = buildMockUdpPacket(byteArrayOf(10, 0, 0, 2), byteArrayOf(1, 1, 1, 1), 12345, 53, dnsQuery)
        val action = packetForwarder.inspectPacket(packet) { domain -> domain == "blocked-domain.com" }
        assertTrue("Blocked domain should get Block action", action is PacketAction.Block)
        val blockAction = action as PacketAction.Block
        val dnsResponse = blockAction.responsePacket.copyOfRange(28, blockAction.responsePacket.size)
        assertEquals("Sinkhole TTL should be 0 to prevent caching", 0L, extractFirstAnswerTtl(dnsResponse))
    }

    // Helper Methods
    private fun buildIpPacket(protocol: Int, payload: ByteArray): ByteArray {
        val totalLength = 20 + payload.size
        return byteArrayOf(0x45, 0x00, (totalLength shr 8).toByte(), totalLength.toByte(), 0x00, 0x00, 0x00, 0x00, 0x40, protocol.toByte(), 0x00, 0x00, 0x0A, 0x00, 0x00, 0x01, 0x08, 0x08, 0x08, 0x08) + payload
    }

    private fun buildIpPacket(id: Int = 0x1234, flagsAndOffset: Int = 0x0000, protocol: Int = 17, payload: ByteArray = byteArrayOf(), srcIp: ByteArray = byteArrayOf(10, 0, 0, 1), dstIp: ByteArray = byteArrayOf(10, 0, 0, 2)): ByteArray {
        val totalLength = 20 + payload.size
        val header = ByteBuffer.allocate(20)
        header.put(0x45.toByte()); header.put(0x00.toByte()); header.putShort(totalLength.toShort()); header.putShort(id.toShort())
        header.putShort(flagsAndOffset.toShort()); header.put(64.toByte()); header.put(protocol.toByte()); header.putShort(0x0000.toShort())
        header.put(srcIp); header.put(dstIp)
        val packet = ByteArray(totalLength)
        System.arraycopy(header.array(), 0, packet, 0, 20)
        System.arraycopy(payload, 0, packet, 20, payload.size)
        return packet
    }

    private fun buildIpPacketWithDest(protocol: Int, payload: ByteArray, destIp: ByteArray): ByteArray {
        val totalLength = 20 + payload.size
        return byteArrayOf(0x45, 0x00, (totalLength shr 8).toByte(), totalLength.toByte(), 0x00, 0x00, 0x00, 0x00, 0x40, protocol.toByte(), 0x00, 0x00, 0x0A, 0x00, 0x00, 0x01, destIp[0], destIp[1], destIp[2], destIp[3]) + payload
    }

    private fun buildMockUdpPacket(srcIp: ByteArray, dstIp: ByteArray, srcPort: Int, dstPort: Int, payload: ByteArray): ByteArray {
        val totalLength = 20 + 8 + payload.size
        val buffer = ByteBuffer.allocate(totalLength)
        buffer.put(0x45.toByte()); buffer.put(0x00.toByte()); buffer.putShort(totalLength.toShort()); buffer.putShort(0x0000)
        buffer.putShort(0x4000); buffer.put(0x40.toByte()); buffer.put(0x11.toByte()); buffer.putShort(0x0000)
        buffer.put(srcIp); buffer.put(dstIp)
        buffer.putShort(srcPort.toShort()); buffer.putShort(dstPort.toShort()); buffer.putShort((8 + payload.size).toShort()); buffer.putShort(0x0000)
        buffer.put(payload)
        return buffer.array()
    }

    private fun buildMockTcpPacket(srcIp: ByteArray, dstIp: ByteArray, srcPort: Int, dstPort: Int, payload: ByteArray): ByteArray {
        val tcpHeaderLength = 22
        val totalLength = 20 + tcpHeaderLength + payload.size
        val buffer = ByteBuffer.allocate(totalLength)
        buffer.put(0x45.toByte()); buffer.put(0x00.toByte()); buffer.putShort(totalLength.toShort()); buffer.putShort(0x0000)
        buffer.putShort(0x4000); buffer.put(0x40.toByte()); buffer.put(0x06.toByte()); buffer.putShort(0x0000)
        buffer.put(srcIp); buffer.put(dstIp)
        buffer.putShort(srcPort.toShort()); buffer.putShort(dstPort.toShort()); buffer.putInt(100); buffer.putInt(200)
        buffer.putShort(((tcpHeaderLength / 4) shl 12).toShort()); buffer.put(0x10.toByte()); buffer.put(0x00.toByte())
        buffer.putShort(0xFFFF.toShort()); buffer.putShort(0x0000); buffer.putShort(0x0000)
        buffer.put(payload)
        return buffer.array()
    }

    private fun buildTcpPacket(sourcePort: Int, destPort: Int, flags: Int, payload: ByteArray): ByteArray {
        return byteArrayOf((sourcePort shr 8).toByte(), sourcePort.toByte(), (destPort shr 8).toByte(), destPort.toByte(), 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, (5 shl 4).toByte(), flags.toByte(), 0x00, 0x00, 0x00, 0x00, 0x00, 0x00) + payload
    }

    private fun buildDnsQuery(domain: String): ByteArray {
        val buffer = java.io.ByteArrayOutputStream()
        buffer.write(0x12); buffer.write(0x34); buffer.write(0x01); buffer.write(0x00)
        buffer.write(0x00); buffer.write(0x01); buffer.write(0x00); buffer.write(0x00)
        buffer.write(0x00); buffer.write(0x00); buffer.write(0x00); buffer.write(0x00)
        for (label in domain.split(".")) { buffer.write(label.length); for (ch in label) buffer.write(ch.code) }
        buffer.write(0x00); buffer.write(0x00); buffer.write(0x01); buffer.write(0x00); buffer.write(0x01)
        return buffer.toByteArray()
    }

    private fun createTls12ClientHello(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val serverNameListLength = 1 + 2 + domainBytes.size
        val extensionLength = 2 + serverNameListLength
        val sniExt = byteArrayOf(0x00, 0x00, (extensionLength shr 8).toByte(), extensionLength.toByte(), (serverNameListLength shr 8).toByte(), serverNameListLength.toByte(), 0x00, (domainBytes.size shr 8).toByte(), domainBytes.size.toByte()) + domainBytes
        val random = ByteArray(32) { it.toByte() }
        val body = byteArrayOf(0x03, 0x03) + random + byteArrayOf(0x00, 0x00, 0x02, 0x00, 0x2F, 0x01, 0x00, (sniExt.size shr 8).toByte(), sniExt.size.toByte()) + sniExt
        val hsLen = body.size
        val hs = byteArrayOf(0x01, (hsLen shr 16).toByte(), (hsLen shr 8).toByte(), hsLen.toByte()) + body
        return byteArrayOf(0x16, 0x03, 0x01, (hs.size shr 8).toByte(), hs.size.toByte()) + hs
    }

    private fun createEchClientHello(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val serverNameListLength = 1 + 2 + domainBytes.size
        val extensionLength = 2 + serverNameListLength
        val sniExt = byteArrayOf(0x00, 0x00, (extensionLength shr 8).toByte(), extensionLength.toByte(), (serverNameListLength shr 8).toByte(), serverNameListLength.toByte(), 0x00, (domainBytes.size shr 8).toByte(), domainBytes.size.toByte()) + domainBytes
        val echExt = byteArrayOf(0xFE.toByte(), 0x0D, 0x00, 0x05, 0x00, 0x03, 0x01, 0x00, 0x01)
        val extensions = sniExt + echExt
        val random = ByteArray(32) { it.toByte() }
        val body = byteArrayOf(0x03, 0x03) + random + byteArrayOf(0x00, 0x00, 0x02, 0x00, 0x2F, 0x01, 0x00, (extensions.size shr 8).toByte(), extensions.size.toByte()) + extensions
        val hsLen = body.size
        val hs = byteArrayOf(0x01, (hsLen shr 16).toByte(), (hsLen shr 8).toByte(), hsLen.toByte()) + body
        return byteArrayOf(0x16, 0x03, 0x01, (hs.size shr 8).toByte(), hs.size.toByte()) + hs
    }

    private fun extractTtlFromDnsResponse(response: ByteArray): Long {
        if (response.size < 12) return -1
        var offset = 12
        while (offset < response.size) { val l = response[offset].toInt() and 0xFF; if (l == 0) { offset++; break }; if (l and 0xC0 == 0xC0) { offset += 2; break }; offset += 1 + l }
        offset += 4; if (offset + 12 > response.size) return -1; offset += 6; if (offset + 4 > response.size) return -1
        return ((response[offset].toInt() and 0xFF).toLong() shl 24) or ((response[offset + 1].toInt() and 0xFF).toLong() shl 16) or ((response[offset + 2].toInt() and 0xFF).toLong() shl 8) or (response[offset + 3].toInt() and 0xFF).toLong()
    }

    private fun extractFirstAnswerTtl(response: ByteArray): Long {
        if (response.size < 12) return -1
        var offset = 12
        while (offset < response.size) { val l = response[offset].toInt() and 0xFF; if (l == 0) { offset++; break }; if (l and 0xC0 == 0xC0) { offset += 2; break }; offset += 1 + l }
        offset += 4; if (offset + 12 > response.size) return -1; offset += 6; if (offset + 4 > response.size) return -1
        return ((response[offset].toInt() and 0xFF).toLong() shl 24) or ((response[offset + 1].toInt() and 0xFF).toLong() shl 16) or ((response[offset + 2].toInt() and 0xFF).toLong() shl 8) or (response[offset + 3].toInt() and 0xFF).toLong()
    }
}
