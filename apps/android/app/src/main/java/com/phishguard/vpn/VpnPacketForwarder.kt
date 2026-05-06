/**
 * VPN packet forwarder for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 *
 * Handles packet routing and forwarding for the VPN service.
 * Reads IP packets from the TUN interface, identifies DNS queries
 * and TLS handshakes, and forwards non-blocked traffic to the
 * real network destination.
 *
 * Privacy: All packet processing is done in-memory. No packet
 * contents are logged or stored. Only domain names from DNS
 * queries and TLS SNI are inspected for blocking decisions.
 */
package com.phishguard.vpn

import android.util.Log
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.nio.ByteBuffer

/**
 * Result of packet inspection.
 */
sealed class PacketAction {
    /** Block this packet — return a blocking response. */
    data class Block(val responsePacket: ByteArray) : PacketAction() {
        override fun equals(other: Any?): Boolean {
            if (this === other) return true
            if (javaClass != other?.javaClass) return false
            other as Block
            return responsePacket.contentEquals(other.responsePacket)
        }
        override fun hashCode(): Int = responsePacket.contentHashCode()
    }
    /** Forward this packet to the real destination. */
    data class Forward(val packetData: ByteArray) : PacketAction() {
        override fun equals(other: Any?): Boolean {
            if (this === other) return true
            if (javaClass != other?.javaClass) return false
            other as Forward
            return packetData.contentEquals(other.packetData)
        }
        override fun hashCode(): Int = packetData.contentHashCode()
    }
    /** Drop this packet silently. */
    object Drop : PacketAction()
    /** Pass through without inspection. */
    object PassThrough : PacketAction()
}

/**
 * Handles reading IP packets from the TUN interface, inspecting them,
 * and forwarding or blocking them as appropriate.
 *
 * The forwarder only intercepts:
 * - DNS queries (UDP port 53)
 * - TLS ClientHello messages (TCP port 443)
 *
 * All other traffic passes through unchanged.
 */
class VpnPacketForwarder(
    private val dnsServer: InetAddress = InetAddress.getByName("1.1.1.1"),
    private val dnsPort: Int = 53
) {

    private val TAG = "VpnPacketForwarder"

    // IP protocol numbers
    companion object {
        const val PROTOCOL_TCP = 6
        const val PROTOCOL_UDP = 17

        // IP header offsets
        const val IP_VERSION_IHL = 0
        const val IP_TOTAL_LENGTH = 2
        const val IP_PROTOCOL = 9
        const val IP_SRC_ADDR = 12
        const val IP_DST_ADDR = 16
        const val IP_HEADER_SIZE_MIN = 20

        // TCP header offsets (relative to IP header end)
        const val TCP_SRC_PORT = 0
        const val TCP_DST_PORT = 2
        const val TCP_HEADER_SIZE_MIN = 20

        // UDP header offsets (relative to IP header end)
        const val UDP_DST_PORT = 2
        const val UDP_HEADER_SIZE = 8

        // DNS port
        const val DNS_PORT = 53
        const val TLS_PORT = 443
    }

    /**
     * Read an IP packet from the TUN interface.
     *
     * @param inputStream The input stream from the TUN interface.
     * @return The raw IP packet data, or null if the stream is closed.
     */
    fun readPacket(inputStream: InputStream): ByteArray? {
        return try {
            // Read IP header first to get total length
            val header = ByteArray(IP_HEADER_SIZE_MIN)
            val headerBytesRead = inputStream.read(header)
            if (headerBytesRead < IP_HEADER_SIZE_MIN) {
                return null
            }

            // Parse total length from IP header
            val totalLength = ((header[IP_TOTAL_LENGTH].toInt() and 0xFF) shl 8) or
                    (header[IP_TOTAL_LENGTH + 1].toInt() and 0xFF)

            if (totalLength < IP_HEADER_SIZE_MIN || totalLength > 65535) {
                return null
            }

            // Read the rest of the packet
            val remaining = totalLength - IP_HEADER_SIZE_MIN
            val packet = if (remaining > 0) {
                val rest = ByteArray(remaining)
                val restBytesRead = inputStream.read(rest)
                if (restBytesRead < remaining) {
                    // Partial read — combine what we have
                    header + rest.copyOf(restBytesRead.coerceAtLeast(0))
                } else {
                    header + rest
                }
            } else {
                header
            }

            packet
        } catch (e: Exception) {
            null
        }
    }

    /**
     * Inspect an IP packet and determine the action to take.
     *
     * @param packetData The raw IP packet data.
     * @param domainBlocker Callback to check if a domain should be blocked.
     * @return The action to take on this packet.
     */
    fun inspectPacket(
        packetData: ByteArray,
        domainBlocker: (String) -> Boolean
    ): PacketAction {
        if (packetData.size < IP_HEADER_SIZE_MIN) {
            return PacketAction.PassThrough
        }

        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)
        if (ipHeaderLength < IP_HEADER_SIZE_MIN || ipHeaderLength > packetData.size) {
            return PacketAction.PassThrough
        }

        val protocol = packetData[IP_PROTOCOL].toInt() and 0xFF
        val transportStart = ipHeaderLength

        return when (protocol) {
            PROTOCOL_UDP -> inspectUdpPacket(packetData, transportStart, domainBlocker)
            PROTOCOL_TCP -> inspectTcpPacket(packetData, transportStart, domainBlocker)
            else -> PacketAction.PassThrough
        }
    }

    /**
     * Inspect a UDP packet (typically DNS query).
     */
    private fun inspectUdpPacket(
        packetData: ByteArray,
        transportStart: Int,
        domainBlocker: (String) -> Boolean
    ): PacketAction {
        if (transportStart + UDP_HEADER_SIZE > packetData.size) {
            return PacketAction.PassThrough
        }

        val dstPort = ((packetData[transportStart + UDP_DST_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + UDP_DST_PORT + 1].toInt() and 0xFF)

        // Only intercept DNS queries
        if (dstPort != DNS_PORT) {
            return PacketAction.PassThrough
        }

        // Parse DNS query payload
        val udpDataStart = transportStart + UDP_HEADER_SIZE
        if (udpDataStart >= packetData.size) {
            return PacketAction.PassThrough
        }

        val dnsPayload = packetData.copyOfRange(udpDataStart, packetData.size)
        val dnsQuery = DnsPacketParser.parseQuery(dnsPayload) ?: return PacketAction.PassThrough

        Log.d(TAG, "DNS query intercepted: ${dnsQuery.domainName}")

        // Check if the domain should be blocked
        return if (domainBlocker(dnsQuery.domainName)) {
            Log.w(TAG, "Blocking DNS query for: ${dnsQuery.domainName}")
            // Generate NXDOMAIN response
            val dnsResponse = DnsPacketParser.generateNxdomainResponse(dnsQuery)
            val responsePacket = buildUdpResponse(packetData, transportStart, dnsResponse)
            PacketAction.Block(responsePacket)
        } else {
            Log.d(TAG, "Allowing DNS query for: ${dnsQuery.domainName}")
            // Forward DNS query to real DNS server
            PacketAction.Forward(packetData)
        }
    }

    /**
     * Inspect a TCP packet (typically TLS ClientHello).
     */
    private fun inspectTcpPacket(
        packetData: ByteArray,
        transportStart: Int,
        domainBlocker: (String) -> Boolean
    ): PacketAction {
        if (transportStart + TCP_HEADER_SIZE_MIN > packetData.size) {
            return PacketAction.PassThrough
        }

        val dstPort = ((packetData[transportStart + TCP_DST_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + TCP_DST_PORT + 1].toInt() and 0xFF)

        // Only intercept TLS connections
        if (dstPort != TLS_PORT) {
            return PacketAction.PassThrough
        }

        // Parse TCP data offset
        val dataOffset = ((packetData[transportStart + 12].toInt() and 0xF0) shr 4) * 4
        val tcpDataStart = transportStart + dataOffset

        if (tcpDataStart >= packetData.size) {
            return PacketAction.PassThrough
        }

        // Check for TLS ClientHello
        val tcpPayload = packetData.copyOfRange(tcpDataStart, packetData.size)
        if (!TlsSniParser.isTlsClientHello(tcpPayload)) {
            return PacketAction.PassThrough
        }

        // Extract SNI
        val sni = TlsSniParser.extractSni(tcpPayload)
        if (!sni.isValid) {
            return PacketAction.PassThrough
        }

        // Check if the domain should be blocked
        return if (domainBlocker(sni.serverName)) {
            // For TLS, we block by sending a TCP RST (reset) packet
            val rstPacket = buildTcpRst(packetData, transportStart)
            PacketAction.Block(rstPacket)
        } else {
            PacketAction.Forward(packetData)
        }
    }

    /**
     * Forward a DNS query to the real DNS server and return the response.
     *
     * @param queryPacket The original DNS query IP packet.
     * @param transportStart The start of the UDP header.
     * @return The DNS response packet, or null if forwarding failed.
     */
    fun forwardDnsQuery(queryPacket: ByteArray, transportStart: Int): ByteArray? {
        return try {
            val udpDataStart = transportStart + UDP_HEADER_SIZE
            val dnsPayload = queryPacket.copyOfRange(udpDataStart, queryPacket.size)
            val dnsQuery = DnsPacketParser.parseQuery(dnsPayload) ?: return null

            // Send DNS query to real DNS server
            val socket = DatagramSocket()
            socket.soTimeout = 5000 // 5 second timeout

            val requestPacket = DatagramPacket(
                dnsPayload,
                dnsPayload.size,
                dnsServer,
                dnsPort
            )
            socket.send(requestPacket)

            // Receive response
            val responseBuffer = ByteArray(4096)
            val responsePacket = DatagramPacket(responseBuffer, responseBuffer.size)
            socket.receive(responsePacket)

            socket.close()

            // Get the actual response data
            val responseData = responseBuffer.copyOf(responsePacket.length)

            // Update transaction ID to match original query
            val forwardedResponse = DnsPacketParser.forwardResponse(dnsQuery, responseData)

            // Build the IP/UDP response packet
            buildUdpResponse(queryPacket, transportStart, forwardedResponse)
        } catch (e: Exception) {
            // DNS forwarding failed — return null to let caller handle
            null
        }
    }

    /**
     * Build a UDP response packet based on the original query packet.
     */
    private fun buildUdpResponse(
        originalPacket: ByteArray,
        transportStart: Int,
        dnsResponse: ByteArray
    ): ByteArray {
        val ipHeaderLength = ((originalPacket[IP_VERSION_IHL].toInt() and 0x0F) * 4)

        // Swap source and destination IP addresses
        val srcIp = originalPacket.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val dstIp = originalPacket.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)

        // Swap source and destination ports
        val srcPort = originalPacket.copyOfRange(transportStart, transportStart + 2)
        val dstPort = originalPacket.copyOfRange(transportStart + 2, transportStart + 4)

        // Build UDP header
        val udpLength = UDP_HEADER_SIZE + dnsResponse.size
        val udpBuffer = ByteBuffer.allocate(UDP_HEADER_SIZE)
        udpBuffer.putShort(ByteBuffer.wrap(dstPort).short) // Source port (was destination)
        udpBuffer.putShort(ByteBuffer.wrap(srcPort).short) // Destination port (was source)
        udpBuffer.putShort(udpLength.toShort())
        udpBuffer.putShort(0) // Checksum (0 = not computed)

        // Build IP header
        val totalLength = ipHeaderLength + UDP_HEADER_SIZE + dnsResponse.size
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)
        ipBuffer.put(originalPacket, 0, ipHeaderLength)

        // Update IP header fields
        ipBuffer.position(IP_TOTAL_LENGTH)
        ipBuffer.putShort(totalLength.toShort())
        // Swap IP addresses
        ipBuffer.position(IP_SRC_ADDR)
        ipBuffer.put(dstIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(srcIp, 0, 4)
        // Reset identification (optional)
        ipBuffer.position(4)
        ipBuffer.putShort(0) // Don't fragment, no fragment offset
        // Recompute IP checksum
        val checksum = computeIpChecksum(ipBuffer.array(), ipHeaderLength)
        ipBuffer.position(10)
        ipBuffer.putShort(checksum)

        // Combine: IP header + UDP header + DNS response
        val response = ByteArray(totalLength)
        System.arraycopy(ipBuffer.array(), 0, response, 0, ipHeaderLength)
        System.arraycopy(udpBuffer.array(), 0, response, ipHeaderLength, UDP_HEADER_SIZE)
        System.arraycopy(dnsResponse, 0, response, ipHeaderLength + UDP_HEADER_SIZE, dnsResponse.size)

        return response
    }

    /**
     * Build a TCP RST (reset) packet to close a connection.
     */
    private fun buildTcpRst(originalPacket: ByteArray, transportStart: Int): ByteArray {
        val ipHeaderLength = ((originalPacket[IP_VERSION_IHL].toInt() and 0x0F) * 4)

        // Swap source and destination IP addresses
        val srcIp = originalPacket.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val dstIp = originalPacket.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)

        // Swap source and destination ports
        val srcPort = originalPacket.copyOfRange(transportStart, transportStart + 2)
        val dstPort = originalPacket.copyOfRange(transportStart + 2, transportStart + 4)

        // Extract sequence and acknowledgment numbers from original packet
        val seqNum = ByteBuffer.wrap(originalPacket, transportStart + 4, 4).getInt()
        val ackNum = ByteBuffer.wrap(originalPacket, transportStart + 8, 4).getInt()

        // Build TCP header with RST flag
        val tcpBuffer = ByteBuffer.allocate(TCP_HEADER_SIZE_MIN)
        tcpBuffer.putShort(ByteBuffer.wrap(dstPort).short) // Source port (was destination)
        tcpBuffer.putShort(ByteBuffer.wrap(srcPort).short) // Destination port (was source)
        tcpBuffer.putInt(ackNum) // Sequence number = acknowledgment of received data
        tcpBuffer.putInt(seqNum) // Acknowledgment number
        tcpBuffer.putShort(((TCP_HEADER_SIZE_MIN / 4) shl 12).toShort()) // Data offset
        // TCP flags: RST (bit 2) + ACK (bit 4)
        tcpBuffer.putShort(0x14.toShort()) // RST + ACK flags
        tcpBuffer.putShort(0) // Window size
        tcpBuffer.putShort(0) // Checksum (0 = not computed)
        tcpBuffer.putShort(0) // Urgent pointer

        // Build IP header
        val totalLength = ipHeaderLength + TCP_HEADER_SIZE_MIN
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)
        ipBuffer.put(originalPacket, 0, ipHeaderLength)

        // Update IP header fields
        ipBuffer.position(IP_TOTAL_LENGTH)
        ipBuffer.putShort(totalLength.toShort())
        // Swap IP addresses
        ipBuffer.position(IP_SRC_ADDR)
        ipBuffer.put(dstIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(srcIp, 0, 4)
        // Reset identification
        ipBuffer.position(4)
        ipBuffer.putShort(0)
        // Recompute IP checksum
        val checksum = computeIpChecksum(ipBuffer.array(), ipHeaderLength)
        ipBuffer.position(10)
        ipBuffer.putShort(checksum)

        // Combine: IP header + TCP header
        val response = ByteArray(totalLength)
        System.arraycopy(ipBuffer.array(), 0, response, 0, ipHeaderLength)
        System.arraycopy(tcpBuffer.array(), 0, response, ipHeaderLength, TCP_HEADER_SIZE_MIN)

        return response
    }

    /**
     * Compute the IP header checksum.
     */
    private fun computeIpChecksum(header: ByteArray, length: Int): Short {
        var sum = 0
        var i = 0
        while (i < length) {
            val word = ((header[i].toInt() and 0xFF) shl 8) or
                    (if (i + 1 < length) (header[i + 1].toInt() and 0xFF) else 0)
            sum += word
            if (sum > 0xFFFF) {
                sum = (sum and 0xFFFF) + 1
            }
            i += 2
        }
        return (sum.inv() and 0xFFFF).toShort()
    }

    /**
     * Write a packet to the TUN interface output stream.
     */
    fun writePacket(outputStream: OutputStream, packetData: ByteArray) {
        try {
            outputStream.write(packetData)
            outputStream.flush()
        } catch (e: Exception) {
            // Ignore write errors
        }
    }
}
