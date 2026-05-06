/**
 * Unit tests for VpnPacketForwarder.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 *
 * Tests packet reading, inspection, and forwarding logic.
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

class VpnPacketForwarderTest {

    // ── Packet Reading ─────────────────────────────────────────────────────────

    @Test
    fun `readPacket returns null for empty stream`() {
        val forwarder = VpnPacketForwarder()
        val emptyStream = ByteArrayInputStream(byteArrayOf())

        val packet = forwarder.readPacket(emptyStream)
        assertNull("Should return null for empty stream", packet)
    }

    @Test
    fun `readPacket reads valid IP packet`() {
        val forwarder = VpnPacketForwarder()
        val ipPacket = buildIpPacket(
            protocol = 17, // UDP
            payload = byteArrayOf(0x00, 0x35, 0x00, 0x01) // DNS query header
        )
        val stream = ByteArrayInputStream(ipPacket)

        val packet = forwarder.readPacket(stream)

        assertNotNull("Should read IP packet", packet)
        assertTrue("Packet should have content", packet!!.isNotEmpty())
    }

    @Test
    fun `readPacket reads multiple packets`() {
        val forwarder = VpnPacketForwarder()
        val packet1 = buildIpPacket(17, byteArrayOf(0x01))
        val packet2 = buildIpPacket(6, byteArrayOf(0x02)) // TCP
        val combined = packet1 + packet2
        val stream = ByteArrayInputStream(combined)

        val result1 = forwarder.readPacket(stream)
        val result2 = forwarder.readPacket(stream)
        val result3 = forwarder.readPacket(stream)

        assertNotNull("Should read first packet", result1)
        assertNotNull("Should read second packet", result2)
        assertNull("Should return null after all packets read", result3)
    }

    // ── Packet Inspection ──────────────────────────────────────────────────────

    @Test
    fun `inspectPacket identifies DNS query`() {
        val forwarder = VpnPacketForwarder()
        // UDP packet to port 53 (DNS)
        val dnsQuery = buildDnsQueryPacket("example.com")
        val ipPacket = buildIpPacket(17, dnsQuery) // UDP

        val action = forwarder.inspectPacket(ipPacket) { domain ->
            false // Don't block
        }

        assertTrue("DNS query should be inspected",
            action is PacketAction.Forward || action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket blocks DNS query for blocked domain`() {
        val forwarder = VpnPacketForwarder()
        val dnsQuery = buildDnsQueryPacket("evil.com")
        val ipPacket = buildIpPacket(17, dnsQuery)

        val action = forwarder.inspectPacket(ipPacket) { domain ->
            domain == "evil.com" // Block this domain
        }

        assertTrue("Blocked domain should return Block action",
            action is PacketAction.Block)
    }

    @Test
    fun `inspectPacket passes through non-DNS non-TLS traffic`() {
        val forwarder = VpnPacketForwarder()
        // ICMP packet (protocol 1) — should pass through
        val icmpPacket = buildIpPacket(1, byteArrayOf(0x08, 0x00, 0x00, 0x00))

        val action = forwarder.inspectPacket(icmpPacket) { domain ->
            false
        }

        assertTrue("Non-DNS non-TLS traffic should pass through",
            action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket handles TCP SYN packet`() {
        val forwarder = VpnPacketForwarder()
        // TCP SYN packet to port 443 (HTTPS)
        val tcpSyn = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x02, // SYN
            payload = byteArrayOf()
        )
        val ipPacket = buildIpPacket(6, tcpSyn) // TCP

        val action = forwarder.inspectPacket(ipPacket) { domain ->
            false
        }

        // TCP SYN to 443 should be inspected for TLS SNI
        assertTrue("TCP SYN to 443 should be inspected",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }

    @Test
    fun `inspectPacket handles TCP packet to non-443 port`() {
        val forwarder = VpnPacketForwarder()
        // TCP packet to port 80 (HTTP) — not inspected for TLS
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 80,
            flags = 0x10, // ACK
            payload = byteArrayOf(0x47, 0x45, 0x54) // "GET"
        )
        val ipPacket = buildIpPacket(6, tcpPacket)

        val action = forwarder.inspectPacket(ipPacket) { domain ->
            false
        }

        assertTrue("TCP to port 80 should pass through",
            action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket handles invalid IP packet`() {
        val forwarder = VpnPacketForwarder()
        // Invalid packet (too short for IP header)
        val invalidPacket = byteArrayOf(0x45, 0x00, 0x00, 0x01)

        val action = forwarder.inspectPacket(invalidPacket) { domain ->
            false
        }

        assertTrue("Invalid packet should pass through",
            action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket handles empty packet`() {
        val forwarder = VpnPacketForwarder()

        val action = forwarder.inspectPacket(byteArrayOf()) { domain ->
            false
        }

        assertTrue("Empty packet should pass through",
            action is PacketAction.PassThrough)
    }

    // ── Packet Forwarding ──────────────────────────────────────────────────────

    @Test
    fun `forwardDnsQuery returns response for valid DNS query`() {
        val forwarder = VpnPacketForwarder()
        val dnsQuery = buildDnsQueryPacket("example.com")
        val ipPacket = buildIpPacket(17, dnsQuery)
        val ipHeaderLength = 20 // Standard IP header length

        val response = forwarder.forwardDnsQuery(ipPacket, ipHeaderLength)

        // May return null if no DNS server is available in test environment
        // This is expected — the test verifies the method doesn't crash
        assertNotNull("Should attempt to forward DNS query", response)
    }

    @Test
    fun `writePacket writes to output stream`() {
        val forwarder = VpnPacketForwarder()
        val outputStream = ByteArrayOutputStream()
        val packet = byteArrayOf(0x01, 0x02, 0x03, 0x04)

        forwarder.writePacket(outputStream, packet)

        val written = outputStream.toByteArray()
        assertArrayEquals("Should write packet bytes", packet, written)
    }

    @Test
    fun `writePacket handles empty packet`() {
        val forwarder = VpnPacketForwarder()
        val outputStream = ByteArrayOutputStream()

        forwarder.writePacket(outputStream, byteArrayOf())

        val written = outputStream.toByteArray()
        assertTrue("Should write empty packet", written.isEmpty())
    }

    @Test
    fun `writePacket handles multiple packets`() {
        val forwarder = VpnPacketForwarder()
        val outputStream = ByteArrayOutputStream()
        val packet1 = byteArrayOf(0x01, 0x02)
        val packet2 = byteArrayOf(0x03, 0x04)

        forwarder.writePacket(outputStream, packet1)
        forwarder.writePacket(outputStream, packet2)

        val written = outputStream.toByteArray()
        assertArrayEquals("Should write both packets", packet1 + packet2, written)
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

    /**
     * Build a DNS query packet (UDP payload).
     */
    private fun buildDnsQueryPacket(domain: String): ByteArray {
        val dnsHeader = byteArrayOf(
            0x12, 0x34, // Transaction ID
            0x01, 0x00, // Flags
            0x00, 0x01, // Questions: 1
            0x00, 0x00, // Answers: 0
            0x00, 0x00, // Authority: 0
            0x00, 0x00  // Additional: 0
        )

        val nameBytes = encodeDnsName(domain)
        val question = byteArrayOf(0x00, 0x01, 0x00, 0x01) // A record, IN class

        val dnsPayload = dnsHeader + nameBytes + question

        // UDP header
        val udpHeader = byteArrayOf(
            0x00, 0x35, // Source port: 53
            0x00, 0x35, // Dest port: 53
            ((dnsPayload.size + 8) shr 8).toByte(),
            (dnsPayload.size + 8).toByte(), // UDP length
            0x00, 0x00  // Checksum (placeholder)
        )

        return udpHeader + dnsPayload
    }

    /**
     * Build a TCP packet.
     */
    private fun buildTcpPacket(
        sourcePort: Int,
        destPort: Int,
        flags: Int,
        payload: ByteArray
    ): ByteArray {
        val dataOffset = 5 // 5 words = 20 bytes
        val tcpHeader = byteArrayOf(
            (sourcePort shr 8).toByte(),
            sourcePort.toByte(),
            (destPort shr 8).toByte(),
            destPort.toByte(),
            0x00, 0x00, 0x00, 0x00, // Sequence number
            0x00, 0x00, 0x00, 0x00, // Acknowledgment number
            (dataOffset shl 4).toByte(),
            flags.toByte(), // Flags
            0x00, 0x00, // Window size
            0x00, 0x00, // Checksum
            0x00, 0x00  // Urgent pointer
        )

        return tcpHeader + payload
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
        bytes.add(0x00) // Root label

        return bytes.toByteArray()
    }
}
