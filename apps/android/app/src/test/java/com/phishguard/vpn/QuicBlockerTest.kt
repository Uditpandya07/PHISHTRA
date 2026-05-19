/**
 * Unit tests for QuicBlocker.
 *
 * AGENT_ANDROID — Sprint 1, Task 1.1 (P1): QUIC Protocol Blocking
 *
 * Tests QUIC packet detection, blocking, and version negotiation handling.
 * Verifies that QUIC packets on UDP 443 are detected and dropped while
 * non-QUIC UDP traffic (e.g., DNS on port 53) is NOT affected.
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Test

class QuicBlockerTest {

    private val quicBlocker = QuicBlocker()

    // ── QUIC Packet Detection ─────────────────────────────────────────────────

    @Test
    fun `isQuicPacket detects QUIC initial packet`() = kotlinx.coroutines.runBlocking {
        // QUIC Initial packet: first byte 0xC0 (Long Header, Type=Initial)
        // followed by version bytes (1, 0, 0, 0) for QUIC version 1
        val quicInitial = byteArrayOf(
            0xC0.toByte(), // Long Header, Initial
            0x00, 0x00, 0x00, 0x01, // QUIC version 1
            0x01.toByte(), // Destination Connection ID length
            0x01.toByte(), // Destination Connection ID
            0x00.toByte(), // Source Connection ID length
            0x00.toByte(), // Source Connection ID
            0x00.toByte(), 0x00.toByte(), 0x00.toByte(), 0x00.toByte(), // Token length
            0x00.toByte(), 0x00.toByte(), 0x00.toByte(), 0x00.toByte(), // Token
            0x00.toByte(), 0x00.toByte(), 0x00.toByte(), 0x00.toByte()  // Payload
        )

        assertTrue("Should detect QUIC Initial packet", quicBlocker.isQuicPacket(quicInitial))
    }

    @Test
    fun `isQuicPacket detects QUIC handshake packet`() = kotlinx.coroutines.runBlocking {
        // QUIC Handshake packet: first byte 0xE0 (Long Header, Type=Handshake)
        val quicHandshake = byteArrayOf(
            0xE0.toByte(), // Long Header, Handshake
            0x00, 0x00, 0x00, 0x01, // QUIC version 1
            0x01.toByte(), // Destination Connection ID length
            0x01.toByte(), // Destination Connection ID
            0x00.toByte(), // Source Connection ID length
            0x00.toByte(), // Source Connection ID
            0x00.toByte(), 0x00.toByte(), 0x00.toByte(), 0x00.toByte()  // Payload
        )

        assertTrue("Should detect QUIC Handshake packet", quicBlocker.isQuicPacket(quicHandshake))
    }

    @Test
    fun `isQuicPacket detects QUIC version negotiation packet`() = kotlinx.coroutines.runBlocking {
        // QUIC Version Negotiation: first byte 0xC0 (Long Header)
        // followed by all zeros for version (0x00000000)
        val quicVersionNeg = byteArrayOf(
            0xC0.toByte(), // Long Header
            0x00, 0x00, 0x00, 0x00, // Version Negotiation (all zeros)
            0x01.toByte(), // Destination Connection ID length
            0x01.toByte(), // Destination Connection ID
            0x00.toByte(), // Source Connection ID length
            0x00.toByte(), // Source Connection ID
            0x00.toByte(), 0x00.toByte(), 0x00.toByte(), 0x00.toByte()  // Payload
        )

        assertTrue("Should detect QUIC Version Negotiation packet",
            quicBlocker.isQuicVersionNegotiation(quicVersionNeg))
    }

    @Test
    fun `isQuicPacket returns false for non-QUIC UDP payload`() = kotlinx.coroutines.runBlocking {
        // DNS query payload (not QUIC)
        val dnsQuery = byteArrayOf(
            0x12, 0x34, // Transaction ID
            0x01, 0x00, // Flags
            0x00, 0x01, // Questions: 1
            0x00, 0x00, // Answers: 0
            0x00, 0x00, // Authority: 0
            0x00, 0x00  // Additional: 0
        )

        assertFalse("Should NOT detect DNS query as QUIC", quicBlocker.isQuicPacket(dnsQuery))
    }

    @Test
    fun `isQuicPacket returns false for empty payload`() = kotlinx.coroutines.runBlocking {
        assertFalse("Should NOT detect empty payload as QUIC", quicBlocker.isQuicPacket(byteArrayOf()))
    }

    @Test
    fun `isQuicPacket returns false for short payload`() = kotlinx.coroutines.runBlocking {
        // Payload too short to contain QUIC header
        val shortPayload = byteArrayOf(0x01, 0x02, 0x03)
        assertFalse("Should NOT detect short payload as QUIC", quicBlocker.isQuicPacket(shortPayload))
    }

    @Test
    fun `isQuicPacket returns false for random data`() = kotlinx.coroutines.runBlocking {
        // Random non-QUIC data
        val randomData = byteArrayOf(
            0x01.toByte(), 0x02.toByte(), 0x03.toByte(), 0x04.toByte(),
            0x05.toByte(), 0x06.toByte(), 0x07.toByte(), 0x08.toByte(),
            0x09.toByte(), 0x0A.toByte(), 0x0B.toByte(), 0x0C.toByte(),
            0x0D.toByte(), 0x0E.toByte(), 0x0F.toByte(), 0x10.toByte()
        )

        assertFalse("Should NOT detect random data as QUIC", quicBlocker.isQuicPacket(randomData))
    }

    @Test
    fun `isQuicPacket detects QUIC short header packet`() = kotlinx.coroutines.runBlocking {
        // QUIC Short Header: first byte 0x40 (Short Header, fixed bit set)
        val quicShortHeader = byteArrayOf(
            0x40.toByte(), // Short Header
            0x01.toByte(), // Destination Connection ID
            0x00.toByte(), 0x00.toByte(), 0x00.toByte(), 0x00.toByte(), // Packet number
            0x00.toByte(), 0x00.toByte(), 0x00.toByte(), 0x00.toByte()  // Payload
        )

        assertTrue("Should detect QUIC Short Header packet", quicBlocker.isQuicPacket(quicShortHeader))
    }

    @Test
    fun `isQuicPacket detects QUIC with various version numbers`() = kotlinx.coroutines.runBlocking {
        // QUIC with version 0x00000001 (QUIC v1)
        val quicV1 = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01,
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )
        assertTrue("Should detect QUIC v1", quicBlocker.isQuicPacket(quicV1))

        // QUIC with version 0xFF000000 (Google QUIC)
        val quicGoogle = byteArrayOf(
            0xC0.toByte(), 0xFF.toByte(), 0x00, 0x00, 0x00,
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )
        assertTrue("Should detect Google QUIC", quicBlocker.isQuicPacket(quicGoogle))

        // QUIC with version 0x00000002 (QUIC v2)
        val quicV2 = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x02,
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )
        assertTrue("Should detect QUIC v2", quicBlocker.isQuicPacket(quicV2))
    }

    // ── QUIC Version Negotiation Detection ────────────────────────────────────

    @Test
    fun `isQuicVersionNegotiation returns false for non-version-negotiation`() = kotlinx.coroutines.runBlocking {
        // Regular QUIC Initial packet (version is non-zero)
        val quicInitial = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01,
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )

        assertFalse("Should NOT detect Initial as Version Negotiation",
            quicBlocker.isQuicVersionNegotiation(quicInitial))
    }

    @Test
    fun `isQuicVersionNegotiation returns false for short payload`() = kotlinx.coroutines.runBlocking {
        assertFalse("Should NOT detect short payload as Version Negotiation",
            quicBlocker.isQuicVersionNegotiation(byteArrayOf(0xC0.toByte())))
    }

    // ── QUIC Blocking ─────────────────────────────────────────────────────────

    @Test
    fun `blockQuic handles valid QUIC packet`() = kotlinx.coroutines.runBlocking {
        val quicPacket = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01,
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )

        // Should not throw
        quicBlocker.blockQuic(quicPacket)
    }

    @Test
    fun `blockQuic handles empty packet`() = kotlinx.coroutines.runBlocking {
        // Should not throw
        quicBlocker.blockQuic(byteArrayOf())
    }

    @Test
    fun `blockQuic handles null-like empty packet`() = kotlinx.coroutines.runBlocking {
        // Should not throw
        quicBlocker.blockQuic(byteArrayOf())
    }

    // ── Integration with VpnPacketForwarder ───────────────────────────────────

    @Test
    fun `QUIC packets on UDP 443 are dropped`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Build a UDP packet to port 443 with QUIC payload
        val quicPayload = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01, // QUIC Initial header
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )
        val udpHeader = byteArrayOf(
            0x00, 0x00, // Source port (arbitrary)
            0x01, 0xBB.toByte(), // Dest port: 443 (0x01BB)
            ((quicPayload.size + 8) shr 8).toByte(),
            (quicPayload.size + 8).toByte(), // UDP length
            0x00, 0x00  // Checksum
        )
        val ipPacket = buildIpPacket(17, udpHeader + quicPayload)

        val action = forwarder.inspectPacket(ipPacket) { domain -> false }

        assertTrue("QUIC packet on UDP 443 should be dropped",
            action is PacketAction.Drop)
    }

    @Test
    fun `non-QUIC UDP traffic on port 443 is NOT dropped`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Build a UDP packet to port 443 with non-QUIC payload (e.g., custom protocol)
        val nonQuicPayload = byteArrayOf(
            0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08
        )
        val udpHeader = byteArrayOf(
            0x00, 0x00, // Source port
            0x01, 0xBB.toByte(), // Dest port: 443
            ((nonQuicPayload.size + 8) shr 8).toByte(),
            (nonQuicPayload.size + 8).toByte(), // UDP length
            0x00, 0x00  // Checksum
        )
        val ipPacket = buildIpPacket(17, udpHeader + nonQuicPayload)

        val action = forwarder.inspectPacket(ipPacket) { domain -> false }

        assertTrue("Non-QUIC UDP on port 443 should pass through",
            action is PacketAction.PassThrough)
    }

    @Test
    fun `non-QUIC UDP traffic on port 53 is NOT affected`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Build a DNS query packet to port 53
        val dnsQuery = byteArrayOf(
            0x12, 0x34, // Transaction ID
            0x01, 0x00, // Flags
            0x00, 0x01, // Questions: 1
            0x00, 0x00, // Answers: 0
            0x00, 0x00, // Authority: 0
            0x00, 0x00  // Additional: 0
        )
        val udpHeader = byteArrayOf(
            0x00, 0x35, // Source port: 53
            0x00, 0x35, // Dest port: 53
            ((dnsQuery.size + 8) shr 8).toByte(),
            (dnsQuery.size + 8).toByte(), // UDP length
            0x00, 0x00  // Checksum
        )
        val ipPacket = buildIpPacket(17, udpHeader + dnsQuery)

        val action = forwarder.inspectPacket(ipPacket) { domain -> false }

        // DNS queries should be inspected (Forward or PassThrough), not dropped
        assertFalse("DNS query on port 53 should NOT be dropped",
            action is PacketAction.Drop)
    }

    @Test
    fun `QUIC blocking can be disabled via setQuicBlockingEnabled`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        forwarder.setQuicBlockingEnabled(false)

        // Build a QUIC packet to port 443
        val quicPayload = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01,
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )
        val udpHeader = byteArrayOf(
            0x00, 0x00,
            0x01, 0xBB.toByte(), // Dest port: 443
            ((quicPayload.size + 8) shr 8).toByte(),
            (quicPayload.size + 8).toByte(),
            0x00, 0x00
        )
        val ipPacket = buildIpPacket(17, udpHeader + quicPayload)

        val action = forwarder.inspectPacket(ipPacket) { domain -> false }

        // When QUIC blocking is disabled, QUIC packets should pass through
        assertTrue("QUIC packet should pass through when blocking is disabled",
            action is PacketAction.PassThrough)
    }

    // ── Helper Methods ─────────────────────────────────────────────────────────

    /**
     * Build a minimal IP packet.
     */
    private fun buildIpPacket(
        protocol: Int,
        payload: ByteArray
    ): ByteArray {
        val totalLength = 20 + payload.size
        val header = byteArrayOf(
            0x45,       // Version 4, IHL 5
            0x00,       // DSCP/ECN
            (totalLength shr 8).toByte(),
            totalLength.toByte(), // Total length
            0x00, 0x00, // Identification
            0x00, 0x00, // Flags/Fragment offset
            0x40,       // TTL
            protocol.toByte(), // Protocol
            0x00, 0x00, // Header checksum (placeholder)
            0x0A, 0x00, 0x00, 0x01, // Source IP: 10.0.0.1
            0x08, 0x08, 0x08, 0x08  // Dest IP: 8.8.8.8
        )

        return header + payload
    }
}
