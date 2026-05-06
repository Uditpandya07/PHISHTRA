/**
 * TLS SNI (Server Name Indication) parser for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 *
 * Extracts the Server Name Indication (SNI) from TLS handshake packets.
 * This allows domain detection for HTTPS connections where DNS-based
 * blocking may not be sufficient.
 *
 * Supports:
 * - TLS 1.2 and TLS 1.3 ClientHello messages
 * - SNI extension (type 0x0000) in the Server Name extension
 * - IPv4 and IPv6 TCP packets
 *
 * All operations are performed in-memory — no TLS data is logged or stored.
 */
package com.phishguard.vpn

/**
 * Parsed TLS SNI information.
 */
data class TlsSni(
    /** The extracted server name (domain). */
    val serverName: String,
    /** Whether the SNI was successfully parsed. */
    val isValid: Boolean
)

/**
 * Parses TLS ClientHello packets to extract the SNI (Server Name Indication).
 *
 * The SNI is the domain name the client is trying to connect to,
 * sent in plaintext during the TLS handshake.
 */
object TlsSniParser {

    // TLS record types
    private const val TLS_HANDSHAKE = 0x16

    // TLS handshake types
    private const val HANDSHAKE_CLIENT_HELLO = 0x01

    // TLS extension types
    private const val EXTENSION_SERVER_NAME = 0x0000

    // Server name types
    private const val SERVER_NAME_HOST = 0x00

    // Minimum TLS record header size
    private const val TLS_RECORD_HEADER_SIZE = 5

    // Minimum TLS handshake header size
    private const val HANDSHAKE_HEADER_SIZE = 4

    // Maximum SNI length
    private const val MAX_SNI_LENGTH = 255

    /**
     * Extract the SNI (Server Name Indication) from a TLS ClientHello packet.
     *
     * @param packetData The raw TCP payload containing the TLS record.
     * @return TlsSni with the extracted server name, or TlsSni with isValid=false.
     */
    fun extractSni(packetData: ByteArray): TlsSni {
        if (packetData.size < TLS_RECORD_HEADER_SIZE + HANDSHAKE_HEADER_SIZE) {
            return TlsSni("", false)
        }

        return try {
            // Parse TLS record header
            val contentType = packetData[0].toInt() and 0xFF

            // Must be a Handshake record
            if (contentType != TLS_HANDSHAKE) {
                return TlsSni("", false)
            }

            // TLS version (major, minor) — skip
            // Record length
            val recordLength = ((packetData[3].toInt() and 0xFF) shl 8) or
                    (packetData[4].toInt() and 0xFF)

            if (recordLength < HANDSHAKE_HEADER_SIZE) {
                return TlsSni("", false)
            }

            // Parse handshake header (starting at offset 5)
            val handshakeType = packetData[5].toInt() and 0xFF

            // Must be ClientHello
            if (handshakeType != HANDSHAKE_CLIENT_HELLO) {
                return TlsSni("", false)
            }

            // Handshake length (3 bytes, big-endian)
            val handshakeLength = ((packetData[6].toInt() and 0xFF) shl 16) or
                    ((packetData[7].toInt() and 0xFF) shl 8) or
                    (packetData[8].toInt() and 0xFF)

            if (handshakeLength < 34) {
                return TlsSni("", false) // Too small for a valid ClientHello
            }

            // ClientHello starts at offset 9
            val clientHelloStart = 9

            // Skip: client version (2 bytes), random (32 bytes)
            val sessionIdStart = clientHelloStart + 2 + 32

            // Skip session ID
            if (sessionIdStart + 1 >= packetData.size) {
                return TlsSni("", false)
            }
            val sessionIdLength = packetData[sessionIdStart].toInt() and 0xFF
            val cipherSuitesStart = sessionIdStart + 1 + sessionIdLength

            // Skip cipher suites
            if (cipherSuitesStart + 2 >= packetData.size) {
                return TlsSni("", false)
            }
            val cipherSuitesLength = ((packetData[cipherSuitesStart].toInt() and 0xFF) shl 8) or
                    (packetData[cipherSuitesStart + 1].toInt() and 0xFF)
            val compressionMethodsStart = cipherSuitesStart + 2 + cipherSuitesLength

            // Skip compression methods
            if (compressionMethodsStart + 1 >= packetData.size) {
                return TlsSni("", false)
            }
            val compressionMethodsLength = packetData[compressionMethodsStart].toInt() and 0xFF
            val extensionsStart = compressionMethodsStart + 1 + compressionMethodsLength

            // Parse extensions
            if (extensionsStart + 2 >= packetData.size) {
                return TlsSni("", false)
            }
            val extensionsLength = ((packetData[extensionsStart].toInt() and 0xFF) shl 8) or
                    (packetData[extensionsStart + 1].toInt() and 0xFF)

            if (extensionsLength < 4) {
                return TlsSni("", false)
            }

            // Iterate through extensions to find the Server Name extension
            var offset = extensionsStart + 2
            val extensionsEnd = offset + extensionsLength

            while (offset + 4 <= extensionsEnd && offset + 4 <= packetData.size) {
                val extensionType = ((packetData[offset].toInt() and 0xFF) shl 8) or
                        (packetData[offset + 1].toInt() and 0xFF)
                val extensionLength = ((packetData[offset + 2].toInt() and 0xFF) shl 8) or
                        (packetData[offset + 3].toInt() and 0xFF)

                if (extensionType == EXTENSION_SERVER_NAME) {
                    // Found the Server Name extension
                    return parseServerNameExtension(packetData, offset + 4, extensionLength)
                }

                offset += 4 + extensionLength
            }

            // SNI extension not found
            TlsSni("", false)
        } catch (e: Exception) {
            // Malformed packet — silently ignore
            TlsSni("", false)
        }
    }

    /**
     * Parse the Server Name Indication extension.
     *
     * @param packetData The raw packet data.
     * @param startOffset The start of the server name list.
     * @param extensionLength The length of the extension data.
     * @return TlsSni with the extracted server name.
     */
    private fun parseServerNameExtension(
        packetData: ByteArray,
        startOffset: Int,
        extensionLength: Int
    ): TlsSni {
        if (extensionLength < 3) {
            return TlsSni("", false)
        }

        // Server name list length (2 bytes)
        val listLength = ((packetData[startOffset].toInt() and 0xFF) shl 8) or
                (packetData[startOffset + 1].toInt() and 0xFF)

        if (listLength < 3 || listLength > extensionLength - 2) {
            return TlsSni("", false)
        }

        // First (and usually only) server name
        val nameStart = startOffset + 2

        if (nameStart + 1 >= packetData.size) {
            return TlsSni("", false)
        }

        val nameType = packetData[nameStart].toInt() and 0xFF

        // Must be host_name type (0x00)
        if (nameType != SERVER_NAME_HOST) {
            return TlsSni("", false)
        }

        if (nameStart + 3 >= packetData.size) {
            return TlsSni("", false)
        }

        val nameLength = ((packetData[nameStart + 1].toInt() and 0xFF) shl 8) or
                (packetData[nameStart + 2].toInt() and 0xFF)

        if (nameLength < 1 || nameLength > MAX_SNI_LENGTH) {
            return TlsSni("", false)
        }

        if (nameStart + 3 + nameLength > packetData.size) {
            return TlsSni("", false)
        }

        val serverNameBytes = packetData.copyOfRange(nameStart + 3, nameStart + 3 + nameLength)
        val serverName = try {
            String(serverNameBytes, Charsets.UTF_8)
        } catch (e: Exception) {
            return TlsSni("", false)
        }

        // Basic validation
        if (serverName.isEmpty() || serverName.any { it.code <= 0x1F }) {
            return TlsSni("", false)
        }

        return TlsSni(
            serverName = serverName.lowercase(),
            isValid = true
        )
    }

    /**
     * Check if the given TCP payload contains a TLS ClientHello.
     */
    fun isTlsClientHello(packetData: ByteArray): Boolean {
        if (packetData.size < TLS_RECORD_HEADER_SIZE) {
            return false
        }
        val contentType = packetData[0].toInt() and 0xFF
        return contentType == TLS_HANDSHAKE
    }
}
