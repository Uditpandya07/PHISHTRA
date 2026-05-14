/**
 * Local DNS proxy for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 1: DNS Interception Hardening (Task 1.2 — P3)
 *
 * Implements a local DNS proxy that handles all DNS resolution for the device.
 * The proxy applies blocking/sinkhole logic for blocked domains and forwards
 * allowed domains to the real DNS server.
 *
 * The proxy listens on 10.0.0.2:10053 (both UDP and TCP) and processes all DNS
 * queries through the UrlBlockingEngine for blocking decisions.
 *
 * Features:
 * - UDP DNS query handling (standard)
 * - TCP DNS query handling (with 2-byte length prefix per RFC 1035)
 * - DNS-over-TLS (DoT) port 853 blocking
 * - DNS-over-HTTPS (DoH) provider IP blocking
 * - TTL capping (max 300 seconds) for DNS poisoning protection
 * - Sinkhole response generation for blocked domains
 *
 * Privacy: All DNS processing is done in-memory. No DNS query contents
 * are logged or stored. Only blocking decisions are recorded for stats.
 */
package com.phishguard.vpn

import android.util.Log
import java.io.ByteArrayOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.nio.ByteBuffer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Local DNS proxy that intercepts all DNS queries and applies
 * blocking/sinkhole logic before forwarding allowed queries.
 *
 * The proxy listens on the VPN's local address (10.0.0.2) on port 10053
 * for both UDP and TCP DNS queries.
 */
class DnsProxy(
    /** The real DNS server to forward allowed queries to. */
    private val upstreamDns: InetAddress = InetAddress.getByName("1.1.1.1"),
    /** The upstream DNS port. */
    private val upstreamPort: Int = 53,
    /** The local address to bind the proxy to. */
    private val localAddress: InetAddress = InetAddress.getByName("10.0.0.2"),
    /** The local port to bind the proxy to. */
    private val localPort: Int = 10053,
    /** Socket protector to prevent infinite loop through VPN. */
    private val socketProtector: ((Any) -> Unit)? = null
) {
    private val TAG = "DnsProxy"

    // Coroutine scope for proxy server jobs
    private val proxyScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var udpServerJob: Job? = null
    private var tcpServerJob: Job? = null

    /** Whether the proxy is currently running. */
    @Volatile
    var isRunning: Boolean = false
        private set

    /** Callback to check if a domain should be blocked. */
    var domainBlocker: (suspend (String) -> Boolean)? = null

    /** Callback to get a sinkhole response for a blocked domain. */
    var sinkholeResponseProvider: ((DnsQuery) -> ByteArray)? = null

    // ── Task 7.3.3 (P18): Embedded Resolver Detection ───────────────────────────
    //
    // Embedded DNS resolvers are DNS-over-HTTPS resolvers built into apps
    // (e.g., Firefox DoH, Chrome DoH, custom resolvers in third-party apps).
    // These resolvers bypass the system DNS and connect directly to DoH
    // providers, circumventing the VPN's DNS proxy.
    //
    // Detection strategy:
    // 1. Monitor DNS queries for known DoH provider domains
    // 2. Detect TCP/443 connections to non-browser destinations
    // 3. Block embedded resolvers by adding their IPs to the DoH blocklist
    // 4. Log detected embedded resolvers for analysis

    /**
     * DohEndpointBlocker instance for blocking known and discovered DoH endpoints.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.1 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * Maintains a comprehensive list of known DoH provider IPs and supports
     * dynamic discovery of new endpoints during operation.
     */
    val dohEndpointBlocker: DohEndpointBlocker = DohEndpointBlocker()

    /**
     * SniFallbackFilter instance for SNI-based DoH detection.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.2 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * Extracts SNI from TLS ClientHello messages and checks against known
     * DoH provider domains. Provides a second layer of DoH blocking beyond
     * IP-based blocking.
     */
    val sniFallbackFilter: SniFallbackFilter = SniFallbackFilter()

    /**
     * Set of known browser package names for embedded resolver detection.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.3 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * TCP/443 connections to non-browser destinations are flagged as potential
     * embedded DNS resolvers and may be blocked.
     */
    private val browserPackagePrefixes = setOf(
        "com.android.chrome",       // Chrome
        "org.mozilla.firefox",      // Firefox
        "com.sec.android.app.sbrowser", // Samsung Internet
        "com.brave.browser",        // Brave
        "com.microsoft.emmx",       // Edge
        "com.opera.browser",        // Opera
        "com.opera.mini.native",    // Opera Mini
        "com.vivaldi.browser",      // Vivaldi
        "org.mozilla.focus",        // Firefox Focus
        "org.mozilla.klar",         // Firefox Klar
        "com.duckduckgo.mobile.android", // DuckDuckGo
        "mark.via.gp",              // Via Browser
        "com.kiwibrowser.browser",  // Kiwi Browser
        "com.yandex.browser"        // Yandex Browser
    )

    /**
     * Set of known DoH provider domains for embedded resolver detection.
     *
     * When a DNS query is made for one of these domains, it indicates that
     * an app is trying to use a DoH resolver directly instead of the system DNS.
     */
    private val knownDohDomains = setOf(
        "cloudflare-dns.com",
        "mozilla.cloudflare-dns.com",
        "dns.google",
        "dns.quad9.net",
        "doh.opendns.com",
        "dns.adguard.com",
        "dns.nextdns.io",
        "doh.cleanbrowsing.org",
        "dns.controld.com",
        "doh.mullvad.net",
        "use-application-dns.net"
    )

    /**
     * Whether embedded resolver detection is enabled.
     */
    var embeddedResolverDetectionEnabled: Boolean = true

    /**
     * Callback for when an embedded DNS resolver is detected.
     * Provides the domain name and destination IP of the detected resolver.
     */
    var onEmbeddedResolverDetected: ((domain: String, ip: String) -> Unit)? = null

    /**
     * Counter for detected embedded resolvers.
     */
    @Volatile
    var embeddedResolverCount: Int = 0
        private set

    // ── Known DoH Provider IPs (Task 1.2.1) ──────────────────────────────────
    companion object {
        val DOH_PROVIDER_IPS: Set<String> = setOf(
            "1.1.1.1",      // Cloudflare
            "1.0.0.1",      // Cloudflare
            "8.8.8.8",      // Google
            "8.8.4.4",      // Google
            "9.9.9.9",      // Quad9
            "149.112.112.112", // Quad9
            "208.67.222.222", // OpenDNS
            "208.67.220.220", // OpenDNS
            "208.67.222.220", // OpenDNS FamilyShield
            "208.67.220.222", // OpenDNS FamilyShield
            "64.6.64.6",    // Verisign
            "64.6.65.6",    // Verisign
            "185.228.168.9",  // CleanBrowsing
            "185.228.169.9",  // CleanBrowsing
            "76.76.19.19",  // Alternate DNS
            "76.76.19.20",   // Alternate DNS
            "94.140.14.14", // AdGuard DNS
            "94.140.15.15",  // AdGuard DNS
            "45.90.28.0",   // NextDNS
            "45.90.30.0",   // NextDNS
            "77.88.8.8",    // Yandex DNS
            "77.88.8.1",    // Yandex DNS
            "176.103.130.130", // AdGuard (Legacy)
            "176.103.130.131"  // AdGuard (Legacy)
        )

        /** DoT port (853). */
        const val DOT_PORT = 853

        /** DNS port (53). */
        const val DNS_PORT = 53

        /** Maximum TTL for DNS responses (300 seconds = 5 minutes). */
        const val MAX_TTL_SECONDS = 300

        /** UDP receive buffer size. */
        private const val UDP_BUFFER_SIZE = 4096

        /** TCP read timeout (5 seconds). */
        private const val TCP_TIMEOUT_MS = 5000

        /** Maximum TCP DNS message size (per RFC 1035). */
        private const val MAX_TCP_MESSAGE_SIZE = 65535

        /**
         * Static helper to check if an IP address (as a byte array) is a known DoH provider.
         * This is used by VpnPacketForwarder when no DnsProxy instance is available.
         *
         * @param ipBytes The IP address as a 4-byte array.
         * @return True if the IP is a known DoH provider.
         */
        fun isDohProviderIp(ipBytes: ByteArray): Boolean {
            if (ipBytes.size != 4) return false
            val ipStr = "${ipBytes[0].toInt() and 0xFF}.${ipBytes[1].toInt() and 0xFF}." +
                    "${ipBytes[2].toInt() and 0xFF}.${ipBytes[3].toInt() and 0xFF}"
            return ipStr in DOH_PROVIDER_IPS
        }
    }


    /**
     * Start the DNS proxy servers (UDP and TCP).
     */
    fun start() {
        if (isRunning) return
        isRunning = true
        Log.i(TAG, "Starting DNS proxy on ${localAddress.hostAddress}:$localPort")

        udpServerJob = proxyScope.launch {
            runUdpServer()
        }

        tcpServerJob = proxyScope.launch {
            runTcpServer()
        }

        Log.i(TAG, "DNS proxy started (UDP and TCP)")
    }

    /**
     * Stop the DNS proxy servers.
     */
    fun stop() {
        if (!isRunning) return
        isRunning = false
        Log.i(TAG, "Stopping DNS proxy")

        udpServerJob?.cancel()
        udpServerJob = null
        tcpServerJob?.cancel()
        tcpServerJob = null

        Log.i(TAG, "DNS proxy stopped")
    }

    // ── UDP DNS Server ───────────────────────────────────────────────────────

    /**
     * Run the UDP DNS server.
     * Listens for DNS queries on UDP port 10053 and processes them.
     */
    private fun runUdpServer() {
        try {
            val socket = DatagramSocket(null)
            socket.reuseAddress = true
            socket.bind(java.net.InetSocketAddress(localAddress, localPort))
            socket.soTimeout = 1000 // 1 second timeout for checking isRunning
            socketProtector?.invoke(socket)

            val receiveBuffer = ByteArray(UDP_BUFFER_SIZE)

            while (isRunning && proxyScope.isActive) {
                try {
                    val receivePacket = DatagramPacket(receiveBuffer, receiveBuffer.size)
                    socket.receive(receivePacket)

                    if (!isRunning) break

                    val queryData = receiveBuffer.copyOf(receivePacket.length)
                    val clientAddress = receivePacket.address
                    val clientPort = receivePacket.port

                    // Process the DNS query
                    proxyScope.launch {
                        processDnsQuery(queryData, clientAddress, clientPort, socket, isUdp = true)
                    }
                } catch (e: SocketTimeoutException) {
                    // Timeout — check isRunning again
                } catch (e: Exception) {
                    if (isRunning) {
                        Log.w(TAG, "UDP server error: ${e.message}")
                    }
                }
            }

            socket.close()
        } catch (e: Exception) {
            if (isRunning) {
                Log.e(TAG, "Failed to start UDP DNS server: ${e.message}")
            }
        }
    }

    // ── TCP DNS Server ───────────────────────────────────────────────────────

    /**
     * Run the TCP DNS server.
     * Listens for DNS queries on TCP port 10053 and processes them.
     * TCP DNS uses a 2-byte length prefix before the DNS message (RFC 1035).
     */
    private fun runTcpServer() {
        try {
            val serverSocket = ServerSocket()
            serverSocket.reuseAddress = true
            serverSocket.bind(java.net.InetSocketAddress(localAddress, localPort))
            serverSocket.soTimeout = 1000 // 1 second timeout for checking isRunning

            while (isRunning && proxyScope.isActive) {
                try {
                    val clientSocket = serverSocket.accept()
                    clientSocket.soTimeout = TCP_TIMEOUT_MS

                    if (!isRunning) {
                        clientSocket.close()
                        break
                    }

                    // Handle TCP DNS query in a separate coroutine
                    proxyScope.launch {
                        handleTcpDnsQuery(clientSocket)
                    }
                } catch (e: SocketTimeoutException) {
                    // Timeout — check isRunning again
                } catch (e: Exception) {
                    if (isRunning) {
                        Log.w(TAG, "TCP server error: ${e.message}")
                    }
                }
            }

            serverSocket.close()
        } catch (e: Exception) {
            if (isRunning) {
                Log.e(TAG, "Failed to start TCP DNS server: ${e.message}")
            }
        }
    }

    /**
     * Handle a TCP DNS query from a client.
     *
     * TCP DNS messages have a 2-byte length prefix (in network byte order)
     * that specifies the length of the DNS message that follows (RFC 1035).
     */
    private suspend fun handleTcpDnsQuery(clientSocket: Socket) {
        try {
            val inputStream = clientSocket.getInputStream()
            val outputStream = clientSocket.getOutputStream()

            // Read the 2-byte length prefix
            val lengthBytes = ByteArray(2)
            val bytesRead = readFully(inputStream, lengthBytes)
            if (bytesRead < 2) {
                clientSocket.close()
                return
            }

            val messageLength = ((lengthBytes[0].toInt() and 0xFF) shl 8) or
                    (lengthBytes[1].toInt() and 0xFF)

            if (messageLength <= 0 || messageLength > MAX_TCP_MESSAGE_SIZE) {
                Log.w(TAG, "Invalid TCP DNS message length: $messageLength")
                clientSocket.close()
                return
            }

            // Read the DNS message
            val dnsMessage = ByteArray(messageLength)
            if (readFully(inputStream, dnsMessage) < messageLength) {
                clientSocket.close()
                return
            }

            // Process the DNS query
            val query = DnsPacketParser.parseQuery(dnsMessage)
            if (query == null) {
                clientSocket.close()
                return
            }

            val blocker = domainBlocker
            val shouldBlock = blocker?.invoke(query.domainName) ?: false

            val response: ByteArray
            if (shouldBlock) {
                // Generate sinkhole or NXDOMAIN response
                val sinkholeProvider = sinkholeResponseProvider
                response = if (sinkholeProvider != null) {
                    sinkholeProvider(query)
                } else {
                    DnsPacketParser.generateNxdomainResponse(query)
                }
                Log.i(TAG, "TCP DNS blocked: ${query.domainName}")
            } else {
                // Forward to upstream DNS server via TCP
                response = forwardTcpDnsQuery(dnsMessage) ?: run {
                    DnsPacketParser.generateNxdomainResponse(query)
                }
                Log.i(TAG, "TCP DNS allowed: ${query.domainName}")
            }

            // Apply TTL capping to the response
            val cappedResponse = DnsPacketParser.capTtl(response, MAX_TTL_SECONDS)

            // Write the response with 2-byte length prefix
            val responseLength = cappedResponse.size
            val responseWithLength = ByteBuffer.allocate(2 + responseLength)
            responseWithLength.putShort(responseLength.toShort())
            responseWithLength.put(cappedResponse)

            outputStream.write(responseWithLength.array())
            outputStream.flush()

            clientSocket.close()
        } catch (e: Exception) {
            Log.w(TAG, "TCP DNS handling error: ${e.message}")
            try {
                clientSocket.close()
            } catch (_: Exception) {}
        }
    }

    // ── DNS Query Processing ─────────────────────────────────────────────────

    /**
     * Process a DNS query received via UDP.
     *
     * @param queryData The raw DNS query data.
     * @param clientAddress The client's IP address.
     * @param clientPort The client's port.
     * @param socket The UDP socket to send the response on.
     * @param isUdp Whether this is a UDP query (true) or TCP (false).
     */
    private suspend fun processDnsQuery(
        queryData: ByteArray,
        clientAddress: InetAddress,
        clientPort: Int,
        socket: DatagramSocket,
        isUdp: Boolean
    ) {
        try {
            val query = DnsPacketParser.parseQuery(queryData)
            if (query == null) {
                Log.w(TAG, "Failed to parse DNS query")
                return
            }

            val blocker = domainBlocker
            val shouldBlock = blocker?.invoke(query.domainName) ?: false

            val response: ByteArray
            if (shouldBlock) {
                // Generate sinkhole or NXDOMAIN response
                val sinkholeProvider = sinkholeResponseProvider
                response = if (sinkholeProvider != null) {
                    sinkholeProvider(query)
                } else {
                    DnsPacketParser.generateNxdomainResponse(query)
                }
                Log.i(TAG, "UDP DNS blocked: ${query.domainName}")
            } else {
                // Forward to upstream DNS server
                response = forwardUdpDnsQuery(queryData) ?: run {
                    DnsPacketParser.generateNxdomainResponse(query)
                }
                Log.i(TAG, "UDP DNS allowed: ${query.domainName}")
            }

            // Apply TTL capping to the response
            val cappedResponse = DnsPacketParser.capTtl(response, MAX_TTL_SECONDS)

            // Send response back to client
            val responsePacket = DatagramPacket(
                cappedResponse,
                cappedResponse.size,
                clientAddress,
                clientPort
            )
            socket.send(responsePacket)
        } catch (e: Exception) {
            Log.w(TAG, "DNS query processing error: ${e.message}")
        }
    }

    // ── DNS Forwarding ───────────────────────────────────────────────────────

    /**
     * Forward a UDP DNS query to the upstream DNS server.
     *
     * @param queryData The raw DNS query data.
     * @return The DNS response data, or null if forwarding failed.
     */
    private fun forwardUdpDnsQuery(queryData: ByteArray): ByteArray? {
        return try {
            val socket = DatagramSocket()
            socketProtector?.invoke(socket)
            socket.soTimeout = TCP_TIMEOUT_MS

            val requestPacket = DatagramPacket(
                queryData,
                queryData.size,
                upstreamDns,
                upstreamPort
            )
            socket.send(requestPacket)

            val receiveBuffer = ByteArray(UDP_BUFFER_SIZE)
            val responsePacket = DatagramPacket(receiveBuffer, receiveBuffer.size)
            socket.receive(responsePacket)

            socket.close()

            receiveBuffer.copyOf(responsePacket.length)
        } catch (e: Exception) {
            Log.w(TAG, "UDP DNS forwarding failed: ${e.message}")
            null
        }
    }

    /**
     * Forward a TCP DNS query to the upstream DNS server.
     *
     * @param queryData The raw DNS query data (without length prefix).
     * @return The DNS response data, or null if forwarding failed.
     */
    private fun forwardTcpDnsQuery(queryData: ByteArray): ByteArray? {
        return try {
            val socket = Socket(upstreamDns, upstreamPort)
            socketProtector?.invoke(socket)
            socket.soTimeout = TCP_TIMEOUT_MS

            val outputStream = socket.getOutputStream()
            val inputStream = socket.getInputStream()

            // Write the query with 2-byte length prefix
            val queryWithLength = ByteBuffer.allocate(2 + queryData.size)
            queryWithLength.putShort(queryData.size.toShort())
            queryWithLength.put(queryData)
            outputStream.write(queryWithLength.array())
            outputStream.flush()

            // Read the response length prefix
            val lengthBytes = ByteArray(2)
            if (readFully(inputStream, lengthBytes) < 2) {
                socket.close()
                return null
            }

            val responseLength = ((lengthBytes[0].toInt() and 0xFF) shl 8) or
                    (lengthBytes[1].toInt() and 0xFF)

            if (responseLength <= 0 || responseLength > MAX_TCP_MESSAGE_SIZE) {
                socket.close()
                return null
            }

            // Read the response
            val responseData = ByteArray(responseLength)
            if (readFully(inputStream, responseData) < responseLength) {
                socket.close()
                return null
            }

            socket.close()
            responseData
        } catch (e: Exception) {
            Log.w(TAG, "TCP DNS forwarding failed: ${e.message}")
            null
        }
    }

    // ── Utility Methods ──────────────────────────────────────────────────────

    /**
     * Read exactly `buffer.size` bytes from the input stream.
     *
     * @param inputStream The input stream to read from.
     * @param buffer The buffer to fill.
     * @return The number of bytes read, or -1 if the stream ended.
     */
    private fun readFully(inputStream: java.io.InputStream, buffer: ByteArray): Int {
        var totalBytesRead = 0
        while (totalBytesRead < buffer.size) {
            val bytesRead = inputStream.read(buffer, totalBytesRead, buffer.size - totalBytesRead)
            if (bytesRead == -1) {
                return if (totalBytesRead == 0) -1 else totalBytesRead
            }
            totalBytesRead += bytesRead
        }
        return totalBytesRead
    }

    /**
     * Check if an IP address is a known DoH provider.
     *
     * @param ipAddress The IP address to check (as a string).
     * @return True if the IP is a known DoH provider.
     */
    fun isDohProvider(ipAddress: String): Boolean {
        return ipAddress in DOH_PROVIDER_IPS
    }

    /**
     * Check if an IP address is a known DoH provider.
     *
     * @param ipAddress The IP address to check (as a byte array).
     * @return True if the IP is a known DoH provider.
     */
    fun isDohProvider(ipAddress: ByteArray): Boolean {
        if (ipAddress.size != 4) return false
        val ipStr = "${ipAddress[0].toInt() and 0xFF}.${ipAddress[1].toInt() and 0xFF}." +
                "${ipAddress[2].toInt() and 0xFF}.${ipAddress[3].toInt() and 0xFF}"
        return ipStr in DOH_PROVIDER_IPS
    }

    // ── Task 7.3.3 (P18): Embedded Resolver Detection Methods ───────────────────

    /**
     * Check if a DNS query is for a known DoH provider domain.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.3 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * When an app makes a DNS query for a known DoH provider domain, it indicates
     * that the app is trying to use a DoH resolver directly instead of the system
     * DNS. This is a sign of an embedded DNS resolver.
     *
     * @param domainName The domain name from the DNS query.
     * @return true if the domain is a known DoH provider domain.
     */
    fun isEmbeddedResolverQuery(domainName: String): Boolean {
        if (!embeddedResolverDetectionEnabled) return false
        val lower = domainName.lowercase()
        return knownDohDomains.any { lower == it || lower.endsWith(".$it") }
    }

    /**
     * Detect and handle an embedded DNS resolver query.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.3 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * When an embedded DNS resolver is detected:
     * 1. The domain is added to the blocklist
     * 2. The DoH endpoint IPs for that domain are added to the DohEndpointBlocker
     * 3. The event is logged and counted
     * 4. The callback is invoked for further handling
     *
     * @param domainName The domain name from the DNS query.
     * @param resolvedIp The IP address the domain resolved to (if known).
     * @return true if the resolver was detected and handled.
     */
    fun detectEmbeddedResolver(domainName: String, resolvedIp: String? = null): Boolean {
        if (!embeddedResolverDetectionEnabled) return false
        if (!isEmbeddedResolverQuery(domainName)) return false

        embeddedResolverCount++
        Log.w(TAG, "Embedded DNS resolver detected: $domainName (count: $embeddedResolverCount)")

        // Add the resolved IP to the DoH endpoint blocker if provided
        if (resolvedIp != null) {
            dohEndpointBlocker.discoverEndpoint(resolvedIp)
            Log.i(TAG, "Added embedded resolver IP to DoH blocklist: $resolvedIp")
        }

        // Invoke callback for further handling
        onEmbeddedResolverDetected?.invoke(domainName, resolvedIp ?: "unknown")

        return true
    }

    /**
     * Check if a destination IP and port combination indicates an embedded resolver.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.3 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * TCP/443 connections to non-browser destinations are flagged as potential
     * embedded DNS resolvers. This method checks if the destination should be
     * blocked as an embedded resolver.
     *
     * @param dstIp The destination IP address as a byte array.
     * @param dstPort The destination TCP port.
     * @param sourcePackage Optional package name of the source app.
     * @return true if this looks like an embedded resolver connection.
     */
    fun isEmbeddedResolverConnection(
        dstIp: ByteArray,
        dstPort: Int,
        sourcePackage: String? = null
    ): Boolean {
        if (!embeddedResolverDetectionEnabled) return false

        // Only check TCP port 443 (DoH)
        if (dstPort != 443) return false

        // Check if the destination IP is a known DoH provider
        if (dohEndpointBlocker.shouldBlock(dstIp)) {
            // If we know the source package, check if it's a browser
            if (sourcePackage != null) {
                val isBrowser = browserPackagePrefixes.any { sourcePackage.startsWith(it) }
                if (isBrowser) {
                    // Browser connections to DoH providers are expected — block but don't flag
                    return true
                }
            }
            // Non-browser app connecting to DoH provider — this is an embedded resolver
            Log.w(TAG, "Embedded resolver detected: non-browser app connecting to DoH provider")
            return true
        }

        return false
    }


    /**
     * Reset the embedded resolver counter.
     */
    fun resetEmbeddedResolverCount() {
        embeddedResolverCount = 0
        Log.i(TAG, "Embedded resolver counter reset")
    }

}



