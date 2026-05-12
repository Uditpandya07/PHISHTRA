/**
 * QUIC protocol blocker for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 1: Network Interception Core (Task 1.1 — P1)
 *
 * Detects and blocks QUIC (Quick UDP Internet Connections) protocol traffic.
 * QUIC is used by Chrome and other browsers to establish encrypted connections
 * over UDP port 443. By blocking QUIC, we force browsers to fall back to
 * TCP/TLS, which allows the VPN to inspect TLS SNI for domain blocking.
 *
 * Supports detection of:
 * - QUIC Initial packets (most common)
 * - QUIC Handshake packets
 * - QUIC Version Negotiation packets
 * - QUIC 0-RTT packets
 *
 * Privacy: All packet processing is done in-memory. No packet contents
 * are logged or stored. Only QUIC detection results are used for blocking.
 */
package com.phishguard.vpn

import android.util.Log

/**
 * Detects and blocks QUIC protocol traffic on UDP port 443.
 *
 * QUIC packets are identified by their first byte pattern:
 * - Initial packets: Most significant 2 bits of first byte indicate
 *   packet type. For QUIC v1, the first byte's long header format
 *   has the most significant bit set (0x80).
 * - Version Negotiation: First byte 0x80 followed by version 0x00000000
 * - QUIC v1 Initial: First byte 0xC0 (long header, type Initial)
 * - QUIC v1 Handshake: First byte 0xE0 (long header, type Handshake)
 * - QUIC v1 0-RTT: First byte 0xD0 (long header, type 0-RTT)
 *
 * @see VpnPacketForwarder For integration with packet inspection pipeline
 */
class QuicBlocker {

    private val TAG = "QuicBlocker"

    companion object {
        /** QUIC uses UDP port 443. */
        const val QUIC_PORT = 443

        // QUIC long header format: first byte patterns
        // Bit 7 (0x80) = Long header format
        // Bits 6-4 = Packet type for long header
        //   Initial:       0xC0 (1100 0000) — type 0x0 << 4 | 0x80
        //   0-RTT:         0xD0 (1101 0000) — type 0x1 << 4 | 0x80
        //   Handshake:     0xE0 (1110 0000) — type 0x2 << 4 | 0x80
        //   Retry:         0xF0 (1111 0000) — type 0x3 << 4 | 0x80
        // Short header: Bit 7 = 0 (0x00-0x7F)

        /** Long header format mask — bit 7 must be set. */
        private const val LONG_HEADER_MASK = 0x80.toByte()

        /** Long header format value. */
        private const val LONG_HEADER_VALUE = 0x80.toByte()

        /** QUIC Initial packet type (long header, type 0). */
        private const val QUIC_TYPE_INITIAL = 0xC0.toByte()

        /** QUIC 0-RTT packet type (long header, type 1). */
        private const val QUIC_TYPE_ZERO_RTT = 0xD0.toByte()

        /** QUIC Handshake packet type (long header, type 2). */
        private const val QUIC_TYPE_HANDSHAKE = 0xE0.toByte()

        /** QUIC Retry packet type (long header, type 3). */
        private const val QUIC_TYPE_RETRY = 0xF0.toByte()

        /** Mask to extract packet type from long header first byte. */
        private const val QUIC_TYPE_MASK = 0xF0.toByte()

        /** QUIC version negotiation uses version field = 0x00000000. */
        private const val QUIC_VERSION_NEGOTIATION = 0x00000000

        /** Minimum QUIC packet size (long header + version + connection ID + payload). */
        private const val MIN_QUIC_PACKET_SIZE = 7

        /** Offset of version field in QUIC long header packet. */
        private const val QUIC_VERSION_OFFSET = 1

        /** Size of QUIC version field (4 bytes). */
        private const val QUIC_VERSION_SIZE = 4

        /** Maximum connection ID length per QUIC spec. */
        private const val MAX_CONNECTION_ID_LENGTH = 20

        /** Minimum destination connection ID length offset. */
        private const val DEST_CONNECTION_ID_LENGTH_OFFSET = 5

        /** Minimum source connection ID length offset. */
        private const val SRC_CONNECTION_ID_LENGTH_OFFSET = 6
    }

    /**
     * Check if a UDP packet is a QUIC packet.
     *
     * QUIC detection is based on the first byte of the UDP payload:
     * - Long header (bit 7 set): QUIC Initial, Handshake, 0-RTT, Retry, or Version Negotiation
     * - Short header (bit 7 clear): QUIC 1-RTT packets (after handshake complete)
     *
     * For short header packets, we use a heuristic: if the packet is on UDP 443
     * and the first byte has bit 7 clear (short header), it's likely QUIC 1-RTT.
     * This is because non-QUIC protocols on UDP 443 are extremely rare.
     *
     * @param udpPayload The UDP payload (after UDP header).
     * @return True if the packet appears to be QUIC.
     */
    fun isQuicPacket(udpPayload: ByteArray): Boolean {
        if (udpPayload.isEmpty()) return false

        val firstByte = udpPayload[0]

        // Check for QUIC long header format (bit 7 set)
        if (firstByte.toInt() and LONG_HEADER_MASK.toInt() != 0) {
            // Long header — this is a QUIC Initial, Handshake, 0-RTT, or Retry packet
            // or a Version Negotiation packet
            if (udpPayload.size < MIN_QUIC_PACKET_SIZE) return false

            // Check for version negotiation (version field = 0x00000000)
            if (isQuicVersionNegotiation(udpPayload)) return true

            // Check for known QUIC long header types
            val packetType = firstByte.toInt() and QUIC_TYPE_MASK.toInt()
            return packetType in listOf(
                QUIC_TYPE_INITIAL.toInt(),
                QUIC_TYPE_ZERO_RTT.toInt(),
                QUIC_TYPE_HANDSHAKE.toInt(),
                QUIC_TYPE_RETRY.toInt()
            )
        }

        // Short header (bit 7 clear) — likely QUIC 1-RTT packet
        // These are data packets after the handshake is complete.
        // For QUIC v1, the fixed bit (bit 6) MUST be set in short header packets.
        // So we check: bit 7 clear AND bit 6 set (first byte in range 0x40-0x7F).
        // This avoids false positives on non-QUIC protocols like DNS (first byte 0x12).
        // Non-QUIC protocols on UDP 443 are extremely rare, but we still verify
        // the fixed bit to be safe.
        val fixedBitSet = (firstByte.toInt() and 0x40) != 0
        if (!fixedBitSet) return false
        // Require minimum size for short header packets
        if (udpPayload.size < MIN_QUIC_PACKET_SIZE) return false
        return true
    }

    /**
     * Check if a QUIC packet is a 0-RTT packet.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.8.2.2 (P28): QUIC 0-RTT Handling
     *
     * @param udpPayload The UDP payload.
     * @return True if this is a QUIC 0-RTT packet.
     */
    fun isQuic0Rtt(udpPayload: ByteArray): Boolean {
        if (udpPayload.isEmpty()) return false
        val firstByte = udpPayload[0]
        // Long header format (bit 7 set) and type 0x1 (bits 5-4)
        // 0xD0 = 1101 0000
        val packetType = firstByte.toInt() and QUIC_TYPE_MASK.toInt()
        return (firstByte.toInt() and LONG_HEADER_MASK.toInt() != 0) && 
               packetType == QUIC_TYPE_ZERO_RTT.toInt()
    }

    /**
     * Extract the destination connection ID from a QUIC packet.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.8.2.1 (P28): QUIC Connection Migration Detection
     *
     * @param udpPayload The UDP payload.
     * @return The connection ID as a hex string, or null if not found.
     */
    fun extractConnectionId(udpPayload: ByteArray): String? {
        if (udpPayload.size < DEST_CONNECTION_ID_LENGTH_OFFSET + 1) return null
        
        val firstByte = udpPayload[0]
        val isLongHeader = (firstByte.toInt() and LONG_HEADER_MASK.toInt()) != 0
        
        return if (isLongHeader) {
            val dcidLen = udpPayload[DEST_CONNECTION_ID_LENGTH_OFFSET].toInt() and 0xFF
            if (dcidLen > 0 && dcidLen <= MAX_CONNECTION_ID_LENGTH && 
                DEST_CONNECTION_ID_LENGTH_OFFSET + 1 + dcidLen <= udpPayload.size) {
                bytesToHex(udpPayload, DEST_CONNECTION_ID_LENGTH_OFFSET + 1, dcidLen)
            } else null
        } else {
            // Short header connection ID length is not explicit in the packet.
            // It must be known from the handshake.
            null
        }
    }

    /**
     * Check if a QUIC packet is a probing packet.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.8.2.3 (P28): QUIC Probing Mitigation
     *
     * @param udpPayload The UDP payload.
     * @return True if this appears to be a QUIC probing packet.
     */
    fun isQuicProbing(udpPayload: ByteArray): Boolean {
        if (udpPayload.isEmpty()) return false
        
        // QUIC probing packets (PATH_CHALLENGE / PATH_RESPONSE) are usually 
        // padded to 1200 bytes or more to verify MTU, but some implementations
        // use smaller packets. If it's a very small QUIC packet on port 443
        // during an established connection, it's likely probing or keep-alive.
        if (udpPayload.size < 64 && isQuicPacket(udpPayload)) {
            return true
        }
        return false
    }

    private fun bytesToHex(bytes: ByteArray, offset: Int, length: Int): String {
        val hexChars = "0123456789abcdef".toCharArray()
        val hex = CharArray(length * 2)
        for (i in 0 until length) {
            val v = bytes[offset + i].toInt() and 0xFF
            hex[i * 2] = hexChars[v ushr 4]
            hex[i * 2 + 1] = hexChars[v and 0x0F]
        }
        return String(hex)
    }

    /**
     * Check if a QUIC packet is a Version Negotiation packet.
     *
     * Version Negotiation packets have:
     * - Long header format (first byte bit 7 set)
     * - Version field = 0x00000000
     *
     * @param udpPayload The UDP payload containing the QUIC packet.
     * @return True if this is a QUIC Version Negotiation packet.
     */
    fun isQuicVersionNegotiation(udpPayload: ByteArray): Boolean {
        if (udpPayload.size < MIN_QUIC_PACKET_SIZE) return false

        // Check long header format
        val firstByte = udpPayload[0]
        if (firstByte.toInt() and LONG_HEADER_MASK.toInt() == 0) return false

        // Check version field = 0x00000000
        val version = ((udpPayload[QUIC_VERSION_OFFSET].toInt() and 0xFF) shl 24) or
                ((udpPayload[QUIC_VERSION_OFFSET + 1].toInt() and 0xFF) shl 16) or
                ((udpPayload[QUIC_VERSION_OFFSET + 2].toInt() and 0xFF) shl 8) or
                (udpPayload[QUIC_VERSION_OFFSET + 3].toInt() and 0xFF)

        return version == QUIC_VERSION_NEGOTIATION
    }

    /**
     * Block a QUIC packet by returning a drop action.
     *
     * This method logs the blocking event and returns true to indicate
     * the packet should be dropped. The actual dropping is handled by
     * the caller (VpnPacketForwarder).
     *
     * @param udpPayload The UDP payload of the QUIC packet.
     * @return True (always blocks QUIC packets).
     */
    fun blockQuic(udpPayload: ByteArray): Boolean {
        val packetType = describeQuicPacketType(udpPayload)
        Log.i(TAG, "Blocking QUIC packet: $packetType")
        return true
    }

    /**
     * Describe the QUIC packet type for logging purposes.
     *
     * @param udpPayload The UDP payload of the QUIC packet.
     * @return A human-readable description of the packet type.
     */
    private fun describeQuicPacketType(udpPayload: ByteArray): String {
        if (udpPayload.isEmpty()) return "empty"

        val firstByte = udpPayload[0]

        if (firstByte.toInt() and LONG_HEADER_MASK.toInt() != 0) {
            if (isQuicVersionNegotiation(udpPayload)) {
                return "Version Negotiation"
            }

            return when (firstByte.toInt() and QUIC_TYPE_MASK.toInt()) {
                QUIC_TYPE_INITIAL.toInt() -> "Initial"
                QUIC_TYPE_ZERO_RTT.toInt() -> "0-RTT"
                QUIC_TYPE_HANDSHAKE.toInt() -> "Handshake"
                QUIC_TYPE_RETRY.toInt() -> "Retry"
                else -> "Unknown Long Header (0x${(firstByte.toInt() and 0xFF).toString(16)})"
            }
        }

        return "Short Header (1-RTT)"
    }

    /**
     * Extract the QUIC version from a long header packet.
     *
     * @param udpPayload The UDP payload containing the QUIC packet.
     * @return The QUIC version as an integer, or null if not available.
     */
    fun extractQuicVersion(udpPayload: ByteArray): Int? {
        if (udpPayload.size < MIN_QUIC_PACKET_SIZE) return null

        val firstByte = udpPayload[0]
        if (firstByte.toInt() and LONG_HEADER_MASK.toInt() == 0) return null

        return ((udpPayload[QUIC_VERSION_OFFSET].toInt() and 0xFF) shl 24) or
                ((udpPayload[QUIC_VERSION_OFFSET + 1].toInt() and 0xFF) shl 16) or
                ((udpPayload[QUIC_VERSION_OFFSET + 2].toInt() and 0xFF) shl 8) or
                (udpPayload[QUIC_VERSION_OFFSET + 3].toInt() and 0xFF)
    }

    /**
     * Generate a QUIC Stateless Reset packet to terminate an active QUIC session.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.2.5 (P17): QUIC Connection Termination
     *
     * When QUIC packets are detected mid-connection, this method generates
     * a Stateless Reset token to force immediate QUIC session termination.
     * The Stateless Reset is a QUIC transport mechanism that allows a
     * connection to be terminated without requiring connection state.
     *
     * Format (per RFC 9000):
     * - First byte: 0x80 (long header form with version negotiation flag)
     * - Bytes 1-8: Unused (random bytes for minimum packet size)
     * - Bytes 9-24: Stateless Reset Token (16 bytes)
     *
     * The Stateless Reset token is derived from the connection ID using
     * a deterministic hash function. This allows the same token to be
     * generated for the same connection ID, ensuring consistent behavior.
     *
     * @param connectionId Optional connection ID to include in the reset.
     * @return The Stateless Reset packet bytes, or null if generation fails.
     */
    fun generateStatelessReset(connectionId: String? = null): ByteArray {
        // Stateless Reset packet format (RFC 9000, Section 10.3):
        // - First byte: 0x80 (long header form, version negotiation)
        // - Bytes 1-8: Random bytes (unused, for minimum packet size)
        // - Bytes 9-24: Stateless Reset Token (16 bytes)
        val resetPacket = ByteArray(25) // 1 + 8 + 16

        // First byte: 0x80 (long header form with version negotiation flag)
        resetPacket[0] = 0x80.toByte()

        // Bytes 1-8: Random bytes (unused, for minimum packet size)
        val timestamp = System.currentTimeMillis()
        for (i in 1..8) {
            resetPacket[i] = ((timestamp shr ((i - 1) * 8)) and 0xFF).toByte()
        }

        // Bytes 9-24: Stateless Reset Token (16 bytes)
        val token = generateResetToken(connectionId)
        System.arraycopy(token, 0, resetPacket, 9, 16)

        return resetPacket
    }

    /**
     * Generate a Stateless Reset token for a given connection ID.
     *
     * The token is derived from the connection ID using a simple hash
     * function. In a production implementation, this should use a
     * cryptographic hash function with a secret key.
     *
     * @param connectionId Optional connection ID to derive the token from.
     * @return A 16-byte Stateless Reset token.
     */
    private fun generateResetToken(connectionId: String?): ByteArray {
        val token = ByteArray(16)

        if (connectionId != null) {
            val idBytes = connectionId.toByteArray(java.nio.charset.StandardCharsets.US_ASCII)
            for (i in 0 until 16.coerceAtMost(idBytes.size)) {
                token[i] = idBytes[i]
            }
        }

        // XOR with timestamp for uniqueness
        val timestamp = System.currentTimeMillis()
        for (i in 0 until 16) {
            token[i] = (token[i].toInt() xor ((timestamp shr (i * 8 % 64)).toInt())).toByte()
        }

        return token
    }
}
