package com.phishguard.e2e

import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress

/**
 * Mock DNS query helper for E2E testing.
 * Simulates DNS queries to test the VPN service's DNS interception.
 */
object MockDnsQueryHelper {

    private const val DNS_SERVER = "8.8.8.8"
    private const val DNS_PORT = 53

    /**
     * Builds a DNS query packet for the given domain.
     * Uses a simple DNS query format (standard DNS header + question).
     */
    fun buildDnsQueryPacket(domain: String): ByteArray {
        val id = byteArrayOf(0x00, 0x01) // Transaction ID
        val flags = byteArrayOf(0x01, 0x00) // Standard query, recursion desired
        val questions = byteArrayOf(0x00, 0x01) // 1 question
        val answerRRs = byteArrayOf(0x00, 0x00) // 0 answers
        val authorityRRs = byteArrayOf(0x00, 0x00) // 0 authority
        val additionalRRs = byteArrayOf(0x00, 0x00) // 0 additional

        // Encode domain name (e.g., "example.com" -> 7example3com0)
        val domainParts = domain.split(".")
        val domainBytes = mutableListOf<Byte>()
        for (part in domainParts) {
            domainBytes.add(part.length.toByte())
            domainBytes.addAll(part.toByteArray(Charsets.UTF_8).toList())
        }
        domainBytes.add(0x00) // End of domain name

        val qType = byteArrayOf(0x00, 0x01) // Type A (host address)
        val qClass = byteArrayOf(0x00, 0x01) // Class IN (Internet)

        return id + flags + questions + answerRRs + authorityRRs + additionalRRs +
                domainBytes.toByteArray() + qType + qClass
    }

    /**
     * Sends a DNS query for the given domain and returns the response.
     * Used to verify that the VPN service intercepts DNS queries.
     */
    fun sendDnsQuery(domain: String): ByteArray? {
        return try {
            val socket = DatagramSocket()
            socket.soTimeout = 5000

            val queryData = buildDnsQueryPacket(domain)
            val queryPacket = DatagramPacket(
                queryData,
                queryData.size,
                InetAddress.getByName(DNS_SERVER),
                DNS_PORT
            )

            socket.send(queryPacket)

            val responseBuffer = ByteArray(512)
            val responsePacket = DatagramPacket(responseBuffer, responseBuffer.size)
            socket.receive(responsePacket)

            socket.close()
            responsePacket.data.copyOf(responsePacket.length)
        } catch (e: Exception) {
            null
        }
    }

    /**
     * Checks if a DNS response indicates NXDOMAIN (domain not found).
     * NXDOMAIN is indicated by the RCODE field (last 4 bits of byte 3).
     */
    fun isNxdomainResponse(response: ByteArray): Boolean {
        if (response.size < 4) return false
        val rcode = (response[3].toInt() and 0x0F)
        return rcode == 3 // NXDOMAIN
    }

    /**
     * Checks if a DNS response indicates success (NOERROR).
     */
    fun isSuccessResponse(response: ByteArray): Boolean {
        if (response.size < 4) return false
        val rcode = (response[3].toInt() and 0x0F)
        return rcode == 0 // NOERROR
    }

    /**
     * Checks if a DNS response contains an answer (IP address).
     */
    fun hasAnswer(response: ByteArray): Boolean {
        if (response.size < 6) return false
        val answerCount = ((response[4].toInt() and 0xFF) shl 8) or (response[5].toInt() and 0xFF)
        return answerCount > 0
    }

    /**
     * Extracts the first IP address from a DNS response.
     */
    fun extractFirstIpAddress(response: ByteArray): String? {
        if (!hasAnswer(response)) return null

        // Parse the answer section (simplified - assumes standard A record response)
        try {
            // Skip header (12 bytes) + question section
            var offset = 12
            // Skip the question (domain name + QTYPE + QCLASS)
            while (offset < response.size) {
                if (response[offset].toInt() == 0) {
                    offset += 5 // null terminator + QTYPE + QCLASS
                    break
                }
                if ((response[offset].toInt() and 0xC0) == 0xC0) {
                    // Compressed name
                    offset += 2
                    offset += 4 // QTYPE + QCLASS
                    break
                }
                offset += response[offset].toInt() + 1
            }

            // Parse answer
            if (offset + 12 <= response.size) {
                // Skip name (2 bytes if compressed), type, class, TTL
                offset += 10
                val dataLength = ((response[offset].toInt() and 0xFF) shl 8) or (response[offset + 1].toInt() and 0xFF)
                offset += 2

                if (dataLength == 4 && offset + 4 <= response.size) {
                    val ip = "${response[offset].toInt() and 0xFF}.${response[offset + 1].toInt() and 0xFF}." +
                            "${response[offset + 2].toInt() and 0xFF}.${response[offset + 3].toInt() and 0xFF}"
                    return ip
                }
            }
        } catch (e: Exception) {
            return null
        }

        return null
    }

    /**
     * Simulates a DNS query being intercepted by the VPN service.
     * Returns true if the domain would be blocked (NXDOMAIN response).
     */
    fun simulateVpnDnsInterception(domain: String, isBlocked: Boolean): Boolean {
        // In a real test, this would send the DNS query through the VPN TUN interface
        // For E2E testing, we simulate the VPN's behavior:
        // - If blocked: return NXDOMAIN
        // - If allowed: forward to real DNS and return result
        return isBlocked
    }
}
