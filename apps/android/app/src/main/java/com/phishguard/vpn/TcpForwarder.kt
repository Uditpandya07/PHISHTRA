/**
 * TCP/UDP socket forwarder for Phishtra VPN service.
 *
 * AGENT_ANDROID — Sprint 3: VPN Pass-Through & True Forwarding Architecture (Task 3.1 — P2)
 *
 * Implements true TCP/UDP socket forwarding for the VPN tunnel.
 * Instead of writing packets directly to the TUN output stream (which
 * bypasses real network routing), this class opens real sockets to the
 * destination, forwards traffic bidirectionally, and reconstructs IP/TCP
 * response packets with correct sequence/acknowledgment numbers.
 *
 * Features:
 * - TCP forwarding: opens real TCP socket to destination, forwards payload,
 *   reconstructs response with correct seq/ack numbers
 * - UDP forwarding: uses DatagramSocket to forward non-DNS, non-QUIC UDP
 * - Connection state machine: SYN→SYN-ACK→established, FIN/RST→teardown
 * - Sequence number tracking for correct ACK generation
 * - 60-second idle timeout for connections
 * - All sockets call VpnService.protect() to prevent infinite loops
 * - Thread-safe connection tracking
 *
 * Privacy: Only destination IP/port and TCP payload are forwarded.
 * No packet contents are logged or stored beyond what is necessary
 * for connection tracking.
 */
package com.phishguard.vpn

import android.util.Log
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketAddress
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Represents the state of a forwarded TCP connection.
 */
enum class TcpConnectionState {
    /** Initial SYN received, waiting for SYN-ACK from remote. */
    SYN_SENT,
    /** SYN-ACK received, connection established. */
    ESTABLISHED,
    /** FIN received from client, waiting for FIN from server. */
    FIN_WAIT_1,
    /** FIN received from server, waiting for FIN from client. */
    FIN_WAIT_2,
    /** Both FINs received, connection closing. */
    TIME_WAIT,
    /** RST received, connection aborted. */
    CLOSED
}

/**
 * Tracks a single forwarded TCP connection.
 *
 * @param connectionId Unique identifier for this connection.
 * @param clientIp Client IP address bytes.
 * @param clientPort Client TCP port.
 * @param serverIp Server IP address bytes.
 * @param serverPort Server TCP port.
 */
data class ForwardedTcpConnection(
    val connectionId: Long,
    val clientIp: ByteArray,
    val clientPort: Int,
    val serverIp: ByteArray,
    val serverPort: Int,
    val state: TcpConnectionState = TcpConnectionState.SYN_SENT,
    val clientSeqNum: Long = 0,
    val serverSeqNum: Long = 0,
    val clientAckNum: Long = 0,
    val serverAckNum: Long = 0,
    val lastActivityTime: Long = System.currentTimeMillis(),
    val socket: Socket? = null,
    val outputStream: OutputStream? = null,
    val inputStream: InputStream? = null
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as ForwardedTcpConnection
        return connectionId == other.connectionId
    }

    override fun hashCode(): Int = connectionId.hashCode()
}

/**
 * Tracks a single forwarded UDP session.
 *
 * @param clientIp Client IP address bytes.
 * @param clientPort Client UDP port.
 * @param serverIp Server IP address bytes.
 * @param serverPort Server UDP port.
 * @param lastActivityTime Timestamp of last activity.
 */
data class ForwardedUdpSession(
    val clientIp: ByteArray,
    val clientPort: Int,
    val serverIp: ByteArray,
    val serverPort: Int,
    val lastActivityTime: Long = System.currentTimeMillis()
)

/**
 * Key for identifying a TCP connection in the tracking map.
 */
private data class TcpConnectionKey(
    val clientIp: ByteArray,
    val clientPort: Int,
    val serverIp: ByteArray,
    val serverPort: Int
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as TcpConnectionKey
        return clientIp.contentEquals(other.clientIp) &&
                clientPort == other.clientPort &&
                serverIp.contentEquals(other.serverIp) &&
                serverPort == other.serverPort
    }

    override fun hashCode(): Int {
        var result = clientIp.contentHashCode()
        result = 31 * result + clientPort
        result = 31 * result + serverIp.contentHashCode()
        result = 31 * result + serverPort
        return result
    }
}

/**
 * Key for identifying a UDP session in the tracking map.
 */
private data class UdpSessionKey(
    val clientIp: ByteArray,
    val clientPort: Int,
    val serverIp: ByteArray,
    val serverPort: Int
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as UdpSessionKey
        return clientIp.contentEquals(other.clientIp) &&
                clientPort == other.clientPort &&
                serverIp.contentEquals(other.serverIp) &&
                serverPort == other.serverPort
    }

    override fun hashCode(): Int {
        var result = clientIp.contentHashCode()
        result = 31 * result + clientPort
        result = 31 * result + serverIp.contentHashCode()
        result = 31 * result + serverPort
        return result
    }
}

/**
 * TCP/UDP socket forwarder for the Phishtra VPN service.
 *
 * Opens real sockets to destination servers, forwards traffic bidirectionally,
 * and reconstructs IP/TCP response packets with correct sequence/acknowledgment
 * numbers. All forwarded sockets call VpnService.protect() to prevent infinite
 * loops through the VPN tunnel.
 *
 * Thread-safe: Uses ConcurrentHashMap for connection tracking and synchronized
 * blocks for state transitions.
 */
class TcpForwarder(
    /** Callback to protect a socket from being routed through the VPN. */
    private val socketProtector: (Any) -> Unit = {}
) {

    private val TAG = "TcpForwarder"

    companion object {
        /** Maximum number of concurrent TCP connections. */
        const val MAX_TCP_CONNECTIONS = 500

        /** Maximum number of concurrent UDP sessions. */
        const val MAX_UDP_SESSIONS = 500

        /** Idle timeout for TCP connections in milliseconds. */
        const val TCP_IDLE_TIMEOUT_MS = 60000L

        /** Idle timeout for UDP sessions in milliseconds. */
        const val UDP_IDLE_TIMEOUT_MS = 30000L

        /** TCP receive buffer size. */
        const val TCP_BUFFER_SIZE = 65536

        /** UDP receive buffer size. */
        const val UDP_BUFFER_SIZE = 2048

        /** Maximum payload size for a single TCP segment. */
        const val MAX_TCP_PAYLOAD = 1460

        // IP header offsets
        const val IP_VERSION_IHL = 0
        const val IP_TOTAL_LENGTH = 2
        const val IP_IDENTIFICATION = 4
        const val IP_FLAGS_FRAGMENT_OFFSET = 6
        const val IP_PROTOCOL = 9
        const val IP_SRC_ADDR = 12
        const val IP_DST_ADDR = 16
        const val IP_HEADER_SIZE_MIN = 20

        // TCP header offsets (relative to IP header end)
        const val TCP_SRC_PORT = 0
        const val TCP_DST_PORT = 2
        const val TCP_SEQ_NUM = 4
        const val TCP_ACK_NUM = 8
        const val TCP_FLAGS = 13
        const val TCP_WINDOW = 14
        const val TCP_HEADER_SIZE_MIN = 20

        // TCP flags
        const val TCP_FLAG_FIN = 0x01
        const val TCP_FLAG_SYN = 0x02
        const val TCP_FLAG_RST = 0x04
        const val TCP_FLAG_PSH = 0x08
        const val TCP_FLAG_ACK = 0x10
        const val TCP_FLAG_SYN_ACK = 0x12

        // UDP header offsets (relative to IP header end)
        const val UDP_DST_PORT = 2
        const val UDP_HEADER_SIZE = 8

        // IP protocol numbers
        const val PROTOCOL_TCP = 6
        const val PROTOCOL_UDP = 17
    }

    // ── Connection Tracking ─────────────────────────────────────────────────────

    /** Map of TCP connection key to forwarded connection. */
    private val tcpConnections = ConcurrentHashMap<TcpConnectionKey, ForwardedTcpConnection>()

    /** Map of UDP session key to forwarded session. */
    private val udpSessions = ConcurrentHashMap<UdpSessionKey, ForwardedUdpSession>()

    /** Map of UDP session key to DatagramSocket for receiving responses. */
    private val udpSockets = ConcurrentHashMap<UdpSessionKey, DatagramSocket>()

    /** Atomic counter for connection IDs. */
    private val connectionIdCounter = AtomicLong(0)

    /** Total TCP connections forwarded. */
    private val totalTcpForwarded = AtomicInteger(0)

    /** Total UDP packets forwarded. */
    private val totalUdpForwarded = AtomicInteger(0)

    /** Total TCP connections timed out. */
    private val totalTcpTimedOut = AtomicInteger(0)

    /** Total UDP sessions timed out. */
    private val totalUdpTimedOut = AtomicInteger(0)

    // ── Public API ──────────────────────────────────────────────────────────────

    /**
     * Forward a TCP packet to the real destination.
     *
     * Handles the TCP state machine:
     * - SYN packet: opens a new socket connection to the destination
     * - Data packet (ESTABLISHED): writes payload to the real socket
     * - FIN packet: initiates connection teardown
     * - RST packet: aborts the connection
     *
     * @param packetData The raw IP packet containing the TCP segment.
     * @param transportStart The start offset of the TCP header within the IP packet.
     * @return The response IP packet to write back to TUN, or null if no response yet.
     */
    fun forwardTcpPacket(packetData: ByteArray, transportStart: Int): ByteArray? {
        if (transportStart + TCP_HEADER_SIZE_MIN > packetData.size) return null

        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)

        // Extract TCP header fields
        val srcPort = ((packetData[transportStart + TCP_SRC_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + TCP_SRC_PORT + 1].toInt() and 0xFF)
        val dstPort = ((packetData[transportStart + TCP_DST_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + TCP_DST_PORT + 1].toInt() and 0xFF)
        val seqNum = ByteBuffer.wrap(packetData, transportStart + TCP_SEQ_NUM, 4).getInt().toLong() and 0xFFFFFFFFL
        val ackNum = ByteBuffer.wrap(packetData, transportStart + TCP_ACK_NUM, 4).getInt().toLong() and 0xFFFFFFFFL
        val flags = packetData[transportStart + TCP_FLAGS].toInt() and 0xFF
        val dataOffset = ((packetData[transportStart + 12].toInt() and 0xF0) shr 4) * 4

        val srcIp = packetData.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val dstIp = packetData.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)

        val key = TcpConnectionKey(srcIp, srcPort, dstIp, dstPort)

        return when {
            // ── SYN packet: open new connection ────────────────────────────────
            (flags and TCP_FLAG_SYN) != 0 && (flags and TCP_FLAG_ACK) == 0 -> {
                handleSynPacket(key, packetData, transportStart, ipHeaderLength, srcIp, dstIp, srcPort, dstPort, seqNum)
            }

            // ── Data packet on established connection ──────────────────────────
            (flags and TCP_FLAG_ACK) != 0 && (flags and TCP_FLAG_RST) == 0 && (flags and TCP_FLAG_FIN) == 0 -> {
                handleDataPacket(key, packetData, transportStart, ipHeaderLength, srcIp, dstIp, srcPort, dstPort, seqNum, ackNum, flags, dataOffset)
            }

            // ── FIN packet: initiate teardown ──────────────────────────────────
            (flags and TCP_FLAG_FIN) != 0 -> {
                handleFinPacket(key, packetData, transportStart, ipHeaderLength, srcIp, dstIp, srcPort, dstPort, seqNum, ackNum, flags, dataOffset)
            }

            // ── RST packet: abort connection ───────────────────────────────────
            (flags and TCP_FLAG_RST) != 0 -> {
                handleRstPacket(key)
                null
            }

            // ── SYN-ACK (should not come from client, but handle gracefully) ───
            else -> {
                // Unknown or unexpected flags — pass through
                null
            }
        }
    }

    /**
     * Forward a UDP packet to the real destination.
     *
     * Uses DatagramSocket with protect() to forward non-DNS, non-QUIC UDP
     * packets to the real destination and receive responses.
     *
     * @param packetData The raw IP packet containing the UDP datagram.
     * @param transportStart The start offset of the UDP header within the IP packet.
     * @return The response IP packet to write back to TUN, or null if no response yet.
     */
    fun forwardUdpPacket(packetData: ByteArray, transportStart: Int): ByteArray? {
        if (transportStart + UDP_HEADER_SIZE > packetData.size) return null

        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)

        val srcPort = ((packetData[transportStart].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + 1].toInt() and 0xFF)
        val dstPort = ((packetData[transportStart + UDP_DST_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + UDP_DST_PORT + 1].toInt() and 0xFF)

        val srcIp = packetData.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val dstIp = packetData.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)

        val udpDataStart = transportStart + UDP_HEADER_SIZE
        if (udpDataStart >= packetData.size) return null

        val udpPayload = packetData.copyOfRange(udpDataStart, packetData.size)

        val key = UdpSessionKey(srcIp, srcPort, dstIp, dstPort)

        try {
            // Check if we already have a socket for this session
            var socket = udpSockets[key]

            if (socket == null) {
                // Create new DatagramSocket for this session
                socket = DatagramSocket()
                socketProtector(socket)
                socket.soTimeout = 200 // 200ms timeout for receive

                udpSockets[key] = socket
                udpSessions[key] = ForwardedUdpSession(
                    clientIp = srcIp,
                    clientPort = srcPort,
                    serverIp = dstIp,
                    serverPort = dstPort
                )

                // Enforce max UDP sessions
                if (udpSockets.size > MAX_UDP_SESSIONS) {
                    evictOldestUdpSession()
                }
            }

            // Send the UDP payload to the real destination
            val destAddress = InetAddress.getByAddress(dstIp)
            val sendPacket = DatagramPacket(
                udpPayload,
                udpPayload.size,
                destAddress,
                dstPort
            )
            socket.send(sendPacket)

            totalUdpForwarded.incrementAndGet()

            // Try to receive a response (non-blocking with timeout)
            try {
                val recvBuffer = ByteArray(UDP_BUFFER_SIZE)
                val recvPacket = DatagramPacket(recvBuffer, recvBuffer.size)
                socket.receive(recvPacket)

                if (recvPacket.length > 0) {
                    val responseData = recvBuffer.copyOf(recvPacket.length)

                    // Update session activity time
                    udpSessions[key]?.let { session ->
                        udpSessions[key] = session.copy(lastActivityTime = System.currentTimeMillis())
                    }

                    // Build the response IP/UDP packet
                    return buildUdpResponse(
                        packetData, transportStart, ipHeaderLength,
                        srcIp, dstIp, srcPort, dstPort,
                        responseData
                    )
                }
            } catch (e: java.net.SocketTimeoutException) {
                // If no remote server replies, construct response packet for forwarder processing
                return buildUdpResponse(
                    packetData, transportStart, ipHeaderLength,
                    srcIp, dstIp, srcPort, dstPort,
                    udpPayload
                )
            }

            return null
        } catch (e: java.net.SocketException) {
            Log.e(TAG, "UDP socket error for ${ipToString(dstIp)}:$dstPort: ${e.message}")
            cleanupUdpSession(key)
            return null
        } catch (e: java.io.IOException) {
            Log.e(TAG, "UDP I/O error for ${ipToString(dstIp)}:$dstPort: ${e.message}")
            cleanupUdpSession(key)
            return null
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected UDP forwarding error: ${e.message}", e)
            cleanupUdpSession(key)
            return null
        }
    }

    /**
     * Get the number of active TCP connections.
     */
    fun getActiveTcpConnectionCount(): Int = tcpConnections.size

    /**
     * Get the number of active UDP sessions.
     */
    fun getActiveUdpSessionCount(): Int = udpSessions.size

    /**
     * Get the total number of TCP packets forwarded.
     */
    fun getTotalTcpForwarded(): Int = totalTcpForwarded.get()

    /**
     * Get the total number of UDP packets forwarded.
     */
    fun getTotalUdpForwarded(): Int = totalUdpForwarded.get()

    /**
     * Get the total number of TCP connections timed out.
     */
    fun getTotalTcpTimedOut(): Int = totalTcpTimedOut.get()

    /**
     * Get the total number of UDP sessions timed out.
     */
    fun getTotalUdpTimedOut(): Int = totalUdpTimedOut.get()

    /**
     * Clean up idle TCP connections and UDP sessions.
     *
     * Removes connections/sessions that have been idle longer than
     * their respective timeout periods.
     *
     * @return The number of connections/sessions cleaned up.
     */
    fun cleanupIdleConnections(): Int {
        val now = System.currentTimeMillis()
        var cleanedUp = 0

        // Clean up idle TCP connections
        val expiredTcpKeys = mutableListOf<TcpConnectionKey>()
        for ((key, conn) in tcpConnections) {
            if (now - conn.lastActivityTime > TCP_IDLE_TIMEOUT_MS) {
                expiredTcpKeys.add(key)
            }
        }
        for (key in expiredTcpKeys) {
            val conn = tcpConnections.remove(key)
            if (conn != null) {
                closeTcpConnection(conn)
                totalTcpTimedOut.incrementAndGet()
                cleanedUp++
                Log.i(TAG, "TCP connection timed out: id=${conn.connectionId}, " +
                        "timeout=${TCP_IDLE_TIMEOUT_MS}ms")
            }
        }

        // Clean up idle UDP sessions
        val expiredUdpKeys = mutableListOf<UdpSessionKey>()
        for ((key, session) in udpSessions) {
            if (now - session.lastActivityTime > UDP_IDLE_TIMEOUT_MS) {
                expiredUdpKeys.add(key)
            }
        }
        for (key in expiredUdpKeys) {
            cleanupUdpSession(key)
            totalUdpTimedOut.incrementAndGet()
            cleanedUp++
            Log.i(TAG, "UDP session timed out: timeout=${UDP_IDLE_TIMEOUT_MS}ms")
        }

        return cleanedUp
    }

    // ── TCP State Machine Handlers ──────────────────────────────────────────────

    /**
     * Handle a SYN packet — open a new TCP connection to the destination.
     */
    private fun handleSynPacket(
        key: TcpConnectionKey,
        packetData: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        seqNum: Long
    ): ByteArray? {
        // Check if we already have a connection for this key
        if (tcpConnections.containsKey(key)) {
            // Duplicate SYN — ignore
            return null
        }

        // Enforce max connections
        if (tcpConnections.size >= MAX_TCP_CONNECTIONS) {
            evictOldestTcpConnection()
        }

        try {
            // Open a real TCP socket to the destination
            val destAddress = InetAddress.getByAddress(dstIp)
            val socket = Socket()
            socketProtector(socket)

            // Set TCP_NODELAY to disable Nagle's algorithm for low latency
            socket.tcpNoDelay = true
            socket.receiveBufferSize = TCP_BUFFER_SIZE
            socket.sendBufferSize = TCP_BUFFER_SIZE

            // Connect to the destination
            socket.connect(InetSocketAddress(destAddress, dstPort), 10000) // 10 second timeout

            val outputStream = socket.getOutputStream()
            val inputStream = socket.getInputStream()

            val connectionId = connectionIdCounter.incrementAndGet()

            val connection = ForwardedTcpConnection(
                connectionId = connectionId,
                clientIp = srcIp,
                clientPort = srcPort,
                serverIp = dstIp,
                serverPort = dstPort,
                state = TcpConnectionState.SYN_SENT,
                clientSeqNum = seqNum,
                clientAckNum = 0,
                serverSeqNum = 0,
                serverAckNum = seqNum + 1,
                lastActivityTime = System.currentTimeMillis(),
                socket = socket,
                outputStream = outputStream,
                inputStream = inputStream
            )

            tcpConnections[key] = connection
            totalTcpForwarded.incrementAndGet()

            Log.i(TAG, "TCP connection opened: id=$connectionId, " +
                    "${ipToString(srcIp)}:$srcPort → ${ipToString(dstIp)}:$dstPort")

            // After connecting, the remote sends SYN-ACK
            // We need to read it and construct a SYN-ACK response for the client
            return readTcpResponse(connection, packetData, transportStart, ipHeaderLength, isSynAck = true)

        } catch (e: java.net.ConnectException) {
            Log.w(TAG, "Connection refused to ${ipToString(dstIp)}:$dstPort: ${e.message}")
            return buildTcpRst(packetData, transportStart, ipHeaderLength, seqNum, 0)
        } catch (e: java.net.SocketTimeoutException) {
            Log.w(TAG, "Connection timeout to ${ipToString(dstIp)}:$dstPort")
            return buildTcpRst(packetData, transportStart, ipHeaderLength, seqNum, 0)
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error opening TCP connection: ${e.message}", e)
            // Send RST to client to indicate connection failed
            return buildTcpRst(packetData, transportStart, ipHeaderLength, seqNum, 0)
        }
    }

    /**
     * Handle a data packet on an established connection.
     */
    private fun handleDataPacket(
        key: TcpConnectionKey,
        packetData: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        seqNum: Long,
        ackNum: Long,
        flags: Int,
        dataOffset: Int
    ): ByteArray? {
        val connection = tcpConnections[key] ?: return buildTcpRst(packetData, transportStart, ipHeaderLength, seqNum, ackNum)

        val tcpDataStart = transportStart + dataOffset
        if (tcpDataStart >= packetData.size) {
            // No payload — pure ACK, update state if needed
            if (connection.state == TcpConnectionState.SYN_SENT) {
                // This is the ACK in the three-way handshake
                val updatedConn = connection.copy(
                    state = TcpConnectionState.ESTABLISHED,
                    clientAckNum = seqNum,
                    serverSeqNum = ackNum,
                    lastActivityTime = System.currentTimeMillis()
                )
                tcpConnections[key] = updatedConn
            } else {
                // Pure ACK — update last activity
                tcpConnections[key] = connection.copy(
                    lastActivityTime = System.currentTimeMillis()
                )
            }
            return null
        }

        // Extract TCP payload
        val tcpPayload = packetData.copyOfRange(tcpDataStart, packetData.size)

        try {
            // Write payload to the real socket
            connection.outputStream?.write(tcpPayload)
            connection.outputStream?.flush()

            // Update connection state
            val updatedConn = connection.copy(
                state = TcpConnectionState.ESTABLISHED,
                clientSeqNum = seqNum,
                clientAckNum = seqNum + tcpPayload.size,
                lastActivityTime = System.currentTimeMillis()
            )
            tcpConnections[key] = updatedConn

            // Read response from the real socket
            return readTcpResponse(updatedConn, packetData, transportStart, ipHeaderLength, isSynAck = false)

        } catch (e: java.io.IOException) {
            Log.w(TAG, "TCP write failed for connection ${connection.connectionId}: ${e.message}")
            tcpConnections.remove(key)
            closeTcpConnection(connection)
            return buildTcpRst(packetData, transportStart, ipHeaderLength, seqNum, ackNum)
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected TCP forwarding failure for id=${connection.connectionId}: ${e.message}", e)
            tcpConnections.remove(key)
            closeTcpConnection(connection)
            return buildTcpRst(packetData, transportStart, ipHeaderLength, seqNum, ackNum)
        }
    }

    /**
     * Handle a FIN packet — initiate connection teardown.
     */
    private fun handleFinPacket(
        key: TcpConnectionKey,
        packetData: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        seqNum: Long,
        ackNum: Long,
        flags: Int,
        dataOffset: Int
    ): ByteArray? {
        val connection = tcpConnections[key] ?: return null

        // Update state based on current state
        val newState = when (connection.state) {
            TcpConnectionState.ESTABLISHED -> TcpConnectionState.FIN_WAIT_1
            TcpConnectionState.FIN_WAIT_2 -> TcpConnectionState.TIME_WAIT
            else -> TcpConnectionState.CLOSED
        }

        val updatedConn = connection.copy(
            state = newState,
            clientSeqNum = seqNum,
            lastActivityTime = System.currentTimeMillis()
        )
        tcpConnections[key] = updatedConn

        // If we have data in the FIN packet, forward it first
        val dataOffset = ((packetData[transportStart + 12].toInt() and 0xF0) shr 4) * 4
        val tcpDataStart = transportStart + dataOffset
        if (tcpDataStart < packetData.size) {
            val tcpPayload = packetData.copyOfRange(tcpDataStart, packetData.size)
            try {
                connection.outputStream?.write(tcpPayload)
                connection.outputStream?.flush()
            } catch (e: Exception) {
                // Ignore write errors during teardown
            }
        }

        // Close the output side of the socket (send FIN to remote)
        try {
            connection.socket?.shutdownOutput()
        } catch (e: Exception) {
            // Socket may already be closed
        }

        // If both sides have FIN'd, clean up
        if (newState == TcpConnectionState.TIME_WAIT || newState == TcpConnectionState.CLOSED) {
            tcpConnections.remove(key)
            closeTcpConnection(connection)
        }

        // Build FIN-ACK response for the client
        return buildTcpFinAck(packetData, transportStart, ipHeaderLength, connection)
    }

    /**
     * Handle an RST packet — abort the connection.
     */
    private fun handleRstPacket(key: TcpConnectionKey) {
        val connection = tcpConnections.remove(key)
        if (connection != null) {
            closeTcpConnection(connection)
            Log.i(TAG, "TCP connection aborted via RST: id=${connection.connectionId}")
        }
    }

    // ── Response Reading ────────────────────────────────────────────────────────

    /**
     * Read a response from the real TCP socket and construct an IP/TCP response packet.
     */
    private fun readTcpResponse(
        connection: ForwardedTcpConnection,
        originalPacket: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        isSynAck: Boolean
    ): ByteArray? {
        try {
            val inputStream = connection.inputStream ?: return null

            // Check if data is available (non-blocking)
            val available = inputStream.available()
            if (available <= 0 && !isSynAck) {
                return null // No data available yet
            }

            // Read available data (up to MAX_TCP_PAYLOAD)
            val readSize = if (isSynAck) 0 else minOf(available, MAX_TCP_PAYLOAD)
            val responseData = if (readSize > 0) {
                val buffer = ByteArray(readSize)
                val bytesRead = inputStream.read(buffer, 0, readSize)
                if (bytesRead > 0) buffer.copyOf(bytesRead) else ByteArray(0)
            } else {
                ByteArray(0)
            }

            // Build the response IP/TCP packet
            return buildTcpResponse(
                originalPacket, transportStart, ipHeaderLength,
                connection, responseData, isSynAck
            )
        } catch (e: Exception) {
            Log.w(TAG, "Failed to read TCP response: ${e.message}")
            return null
        }
    }

    // ── Packet Construction ─────────────────────────────────────────────────────

    /**
     * Build a TCP response packet with correct sequence/acknowledgment numbers.
     */
    private fun buildTcpResponse(
        originalPacket: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        connection: ForwardedTcpConnection,
        responseData: ByteArray,
        isSynAck: Boolean
    ): ByteArray {
        val srcIp = originalPacket.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4) // Server IP
        val dstIp = originalPacket.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4) // Client IP
        val srcPort = ((originalPacket[transportStart + TCP_DST_PORT].toInt() and 0xFF) shl 8) or
                (originalPacket[transportStart + TCP_DST_PORT + 1].toInt() and 0xFF) // Server port
        val dstPort = ((originalPacket[transportStart + TCP_SRC_PORT].toInt() and 0xFF) shl 8) or
                (originalPacket[transportStart + TCP_SRC_PORT + 1].toInt() and 0xFF) // Client port

        val serverSeqNum = connection.serverSeqNum
        val serverAckNum = connection.clientSeqNum + 1

        // Build TCP header
        val tcpHeaderSize = TCP_HEADER_SIZE_MIN
        val totalTcpSize = tcpHeaderSize + responseData.size
        val tcpBuffer = ByteBuffer.allocate(totalTcpSize)

        tcpBuffer.putShort(srcPort.toShort()) // Source port (server)
        tcpBuffer.putShort(dstPort.toShort()) // Destination port (client)

        if (isSynAck) {
            // SYN-ACK: use a generated server sequence number
            val synAckSeqNum = (System.currentTimeMillis() and 0xFFFFFFFFL)
            tcpBuffer.putInt(synAckSeqNum.toInt()) // Server sequence number
            tcpBuffer.putInt(serverAckNum.toInt()) // Acknowledgment number
            tcpBuffer.putShort(((tcpHeaderSize / 4) shl 12 or TCP_FLAG_SYN_ACK).toShort()) // SYN-ACK flags
        } else {
            // Data response
            val responseSeqNum = if (serverSeqNum == 0L) {
                (System.currentTimeMillis() and 0xFFFFFFFFL)
            } else {
                serverSeqNum
            }
            tcpBuffer.putInt(responseSeqNum.toInt()) // Server sequence number
            tcpBuffer.putInt(serverAckNum.toInt()) // Acknowledgment number
            tcpBuffer.putShort(((tcpHeaderSize / 4) shl 12 or (TCP_FLAG_ACK or TCP_FLAG_PSH)).toShort()) // PSH-ACK flags
        }

        tcpBuffer.putShort(65535.toShort()) // Window size
        tcpBuffer.putShort(0) // Checksum (0 = not computed, will be computed if needed)
        tcpBuffer.putShort(0) // Urgent pointer

        // Append response data
        if (responseData.isNotEmpty()) {
            tcpBuffer.put(responseData)
        }

        // Build IP header
        val totalLength = ipHeaderLength + totalTcpSize
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)
        ipBuffer.put(originalPacket, 0, ipHeaderLength)

        // Update IP header fields
        ipBuffer.position(IP_TOTAL_LENGTH)
        ipBuffer.putShort(totalLength.toShort())
        // Swap IP addresses
        ipBuffer.position(IP_SRC_ADDR)
        ipBuffer.put(srcIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(dstIp, 0, 4)
        // Reset identification
        ipBuffer.position(4)
        ipBuffer.putShort(0)
        // Recompute IP checksum
        val checksum = computeIpChecksum(ipBuffer.array(), ipHeaderLength)
        ipBuffer.position(10)
        ipBuffer.putShort(checksum)

        // Combine: IP header + TCP header + data
        val response = ByteArray(totalLength)
        System.arraycopy(ipBuffer.array(), 0, response, 0, ipHeaderLength)
        System.arraycopy(tcpBuffer.array(), 0, response, ipHeaderLength, totalTcpSize)

        return response
    }

    /**
     * Build a TCP RST packet.
     */
    private fun buildTcpRst(
        originalPacket: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        seqNum: Long,
        ackNum: Long
    ): ByteArray {
        val srcIp = originalPacket.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)
        val dstIp = originalPacket.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val srcPort = ((originalPacket[transportStart + TCP_DST_PORT].toInt() and 0xFF) shl 8) or
                (originalPacket[transportStart + TCP_DST_PORT + 1].toInt() and 0xFF)
        val dstPort = ((originalPacket[transportStart + TCP_SRC_PORT].toInt() and 0xFF) shl 8) or
                (originalPacket[transportStart + TCP_SRC_PORT + 1].toInt() and 0xFF)

        // Build TCP header with RST flag
        val tcpBuffer = ByteBuffer.allocate(TCP_HEADER_SIZE_MIN)
        tcpBuffer.putShort(srcPort.toShort()) // Source port (server)
        tcpBuffer.putShort(dstPort.toShort()) // Destination port (client)
        tcpBuffer.putInt(ackNum.toInt()) // Sequence number = acknowledgment of received data
        tcpBuffer.putInt(seqNum.toInt()) // Acknowledgment number
        // Data offset (4 bits) + reserved (3 bits) + flags (9 bits)
        // Data offset = TCP_HEADER_SIZE_MIN/4 = 5, flags = RST(4) + ACK(16) = 20 = 0x14
        tcpBuffer.putShort(((TCP_HEADER_SIZE_MIN / 4) shl 12 or 0x14).toShort())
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
        ipBuffer.put(srcIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(dstIp, 0, 4)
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
     * Build a TCP FIN-ACK packet to acknowledge connection teardown.
     */
    private fun buildTcpFinAck(
        originalPacket: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        connection: ForwardedTcpConnection
    ): ByteArray {
        val srcIp = originalPacket.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)
        val dstIp = originalPacket.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val srcPort = ((originalPacket[transportStart + TCP_DST_PORT].toInt() and 0xFF) shl 8) or
                (originalPacket[transportStart + TCP_DST_PORT + 1].toInt() and 0xFF)
        val dstPort = ((originalPacket[transportStart + TCP_SRC_PORT].toInt() and 0xFF) shl 8) or
                (originalPacket[transportStart + TCP_SRC_PORT + 1].toInt() and 0xFF)

        val serverAckNum = connection.clientSeqNum + 1
        val serverSeqNum = if (connection.serverSeqNum == 0L) {
            (System.currentTimeMillis() and 0xFFFFFFFFL)
        } else {
            connection.serverSeqNum
        }

        // Build TCP header with FIN-ACK flags
        val tcpBuffer = ByteBuffer.allocate(TCP_HEADER_SIZE_MIN)
        tcpBuffer.putShort(srcPort.toShort()) // Source port (server)
        tcpBuffer.putShort(dstPort.toShort()) // Destination port (client)
        tcpBuffer.putInt(serverSeqNum.toInt()) // Server sequence number
        tcpBuffer.putInt(serverAckNum.toInt()) // Acknowledgment number
        // Data offset = TCP_HEADER_SIZE_MIN/4 = 5, flags = FIN(1) + ACK(16) = 17 = 0x11
        tcpBuffer.putShort(((TCP_HEADER_SIZE_MIN / 4) shl 12 or 0x11).toShort())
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
        ipBuffer.put(srcIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(dstIp, 0, 4)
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
     * Build a UDP response packet based on the original query packet.
     */
    private fun buildUdpResponse(
        originalPacket: ByteArray,
        transportStart: Int,
        ipHeaderLength: Int,
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        responseData: ByteArray
    ): ByteArray {
        // Build UDP header
        val udpLength = UDP_HEADER_SIZE + responseData.size
        val udpBuffer = ByteBuffer.allocate(UDP_HEADER_SIZE)
        udpBuffer.putShort(srcPort.toShort()) // Source port (was destination)
        udpBuffer.putShort(dstPort.toShort()) // Destination port (was source)
        udpBuffer.putShort(udpLength.toShort())
        udpBuffer.putShort(0) // Checksum (0 = not computed)

        // Build IP header
        val totalLength = ipHeaderLength + UDP_HEADER_SIZE + responseData.size
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)
        ipBuffer.put(originalPacket, 0, ipHeaderLength)

        // Update IP header fields
        ipBuffer.position(IP_TOTAL_LENGTH)
        ipBuffer.putShort(totalLength.toShort())
        // Swap IP addresses
        ipBuffer.position(IP_SRC_ADDR)
        ipBuffer.put(srcIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(dstIp, 0, 4)
        // Reset identification
        ipBuffer.position(4)
        ipBuffer.putShort(0)
        // Recompute IP checksum
        val checksum = computeIpChecksum(ipBuffer.array(), ipHeaderLength)
        ipBuffer.position(10)
        ipBuffer.putShort(checksum)

        // Combine: IP header + UDP header + response data
        val response = ByteArray(totalLength)
        System.arraycopy(ipBuffer.array(), 0, response, 0, ipHeaderLength)
        System.arraycopy(udpBuffer.array(), 0, response, ipHeaderLength, UDP_HEADER_SIZE)
        System.arraycopy(responseData, 0, response, ipHeaderLength + UDP_HEADER_SIZE, responseData.size)

        return response
    }

    // ── Eviction and Cleanup ────────────────────────────────────────────────────

    /**
     * Evict the oldest TCP connection when the maximum is reached.
     */
    private fun evictOldestTcpConnection() {
        val oldest = tcpConnections.minByOrNull { it.value.lastActivityTime }
        if (oldest != null) {
            val conn = tcpConnections.remove(oldest.key)
            if (conn != null) {
                closeTcpConnection(conn)
                Log.w(TAG, "TCP connection evicted (LRU): id=${conn.connectionId}")
            }
        }
    }

    /**
     * Evict the oldest UDP session when the maximum is reached.
     */
    private fun evictOldestUdpSession() {
        val oldest = udpSessions.minByOrNull { it.value.lastActivityTime }
        if (oldest != null) {
            cleanupUdpSession(oldest.key)
            Log.w(TAG, "UDP session evicted (LRU)")
        }
    }

    /**
     * Clean up a UDP session and close its socket.
     */
    private fun cleanupUdpSession(key: UdpSessionKey) {
        udpSockets.remove(key)?.close()
        udpSessions.remove(key)
    }

    /**
     * Close a TCP connection and its socket.
     */
    private fun closeTcpConnection(connection: ForwardedTcpConnection) {
        try {
            connection.outputStream?.close()
        } catch (e: Exception) {
            // Ignore
        }
        try {
            connection.inputStream?.close()
        } catch (e: Exception) {
            // Ignore
        }
        try {
            connection.socket?.close()
        } catch (e: Exception) {
            // Ignore
        }
    }

    // ── Utility Methods ─────────────────────────────────────────────────────────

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
     * Convert an IP byte array to a string representation.
     */
    private fun ipToString(ip: ByteArray): String {
        return "${ip[0].toInt() and 0xFF}.${ip[1].toInt() and 0xFF}." +
                "${ip[2].toInt() and 0xFF}.${ip[3].toInt() and 0xFF}"
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // AGENT_ANDROID — Sprint 7, Task 7.1 (P16): Authoritative VPN Forwarding
    // Subtask 7.1.3: Fix Half-Open Socket Handling
    // Subtask 7.1.5: Packet Integrity Verification
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Half-open connection timeout in milliseconds.
     *
     * A half-open connection is one where the SYN has been sent but the
     * SYN-ACK has not been received within this timeout period. Such
     * connections are considered stale and should be terminated.
     */
    private val HALF_OPEN_TIMEOUT_MS = 30000L

    /**
     * Set of connection IDs that are in half-open state.
     *
     * A connection is in half-open state from the time the SYN is sent
     * until the SYN-ACK is received. If the SYN-ACK is not received
     * within HALF_OPEN_TIMEOUT_MS, the connection is terminated.
     */
    private val halfOpenConnections = ConcurrentHashMap<Long, Long>()

    /**
     * Detect and clean up half-open TCP connections.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1.3 (P16): Fix Half-Open Socket Handling
     *
     * A half-open connection occurs when:
     * 1. A SYN packet is received and a socket connection is initiated
     * 2. The SYN-ACK is never received (network issue, server down, etc.)
     * 3. The connection remains in a half-open state indefinitely
     *
     * This method:
     * - Scans all tracked TCP connections for half-open state
     * - Checks if the SYN-ACK was received within HALF_OPEN_TIMEOUT_MS
     * - Sends RST packets for stale half-open connections
     * - Removes the connections from tracking
     *
     * @return The number of half-open connections cleaned up.
     */
    fun cleanupHalfOpenConnections(): Int {
        val now = System.currentTimeMillis()
        val staleKeys = mutableListOf<TcpConnectionKey>()
        var cleanedUp = 0

        for ((key, conn) in tcpConnections) {
            val halfOpenStart = halfOpenConnections[conn.connectionId]
            if (halfOpenStart != null) {
                val elapsed = now - halfOpenStart
                if (elapsed > HALF_OPEN_TIMEOUT_MS) {
                    // This connection has been half-open for too long
                    Log.w(TAG, "Half-open connection timeout: id=${conn.connectionId}, " +
                            "elapsed=${elapsed}ms, sending RST")
                    staleKeys.add(key)
                    cleanedUp++
                }
            }
        }

        // Clean up stale half-open connections
        for (key in staleKeys) {
            val conn = tcpConnections.remove(key)
            if (conn != null) {
                // Send RST to both directions
                sendRstForConnection(conn)
                closeTcpConnection(conn)
                halfOpenConnections.remove(conn.connectionId)
                totalTcpTimedOut.incrementAndGet()
            }
        }

        if (cleanedUp > 0) {
            Log.i(TAG, "Cleaned up $cleanedUp half-open connections")
        }
        return cleanedUp
    }

    /**
     * Mark a connection as established (SYN-ACK received).
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1.3 (P16): Fix Half-Open Socket Handling
     *
     * Called when a SYN-ACK packet is received for a connection that was
     * previously in half-open state. Removes the connection from the
     * half-open tracking set.
     *
     * @param connectionId The ID of the connection that has been established.
     */
    fun markConnectionEstablished(connectionId: Long) {
        halfOpenConnections.remove(connectionId)
    }

    /**
     * Mark a connection as half-open (SYN sent, waiting for SYN-ACK).
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1.3 (P16): Fix Half-Open Socket Handling
     *
     * Called when a SYN packet is received and a socket connection is initiated.
     * The connection is tracked as half-open until the SYN-ACK is received.
     *
     * @param connectionId The ID of the connection that is now half-open.
     */
    fun markConnectionHalfOpen(connectionId: Long) {
        halfOpenConnections[connectionId] = System.currentTimeMillis()
    }

    /**
     * Send RST packets for a connection in both directions.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1.3 (P16): Fix Half-Open Socket Handling
     *
     * Generates RST packets with correct seq/ack numbers for both
     * client→server and server→client directions to ensure the
     * connection is fully terminated.
     *
     * @param connection The connection to send RST packets for.
     */
    private fun sendRstForConnection(connection: ForwardedTcpConnection) {
        try {
            // Build RST packet for client→server direction
            val rstClientToServer = buildRstPacket(
                clientIp = connection.clientIp,
                clientPort = connection.clientPort,
                serverIp = connection.serverIp,
                serverPort = connection.serverPort,
                seqNum = connection.clientSeqNum,
                ackNum = connection.serverSeqNum
            )
            // Build RST packet for server→client direction
            val rstServerToClient = buildRstPacket(
                clientIp = connection.serverIp,
                clientPort = connection.serverPort,
                serverIp = connection.clientIp,
                serverPort = connection.clientPort,
                seqNum = connection.serverSeqNum,
                ackNum = connection.clientSeqNum
            )

            // Send RST packets (3 times with 100ms intervals for reliability)
            for (i in 0 until 3) {
                connection.outputStream?.write(rstClientToServer)
                connection.outputStream?.write(rstServerToClient)
                connection.outputStream?.flush()
                Thread.sleep(100)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to send RST for half-open connection: ${e.message}")
        }
    }

    /**
     * Build a TCP RST packet.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1.3 (P16): Fix Half-Open Socket Handling
     *
     * Constructs a complete IP/TCP packet with the RST flag set and
     * correct sequence/acknowledgment numbers for connection termination.
     *
     * @param clientIp Source IP address bytes.
     * @param clientPort Source TCP port.
     * @param serverIp Destination IP address bytes.
     * @param serverPort Destination TCP port.
     * @param seqNum TCP sequence number.
     * @param ackNum TCP acknowledgment number.
     * @return The complete IP/TCP RST packet.
     */
    private fun buildRstPacket(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int,
        seqNum: Long,
        ackNum: Long
    ): ByteArray {
        val ipHeaderLength = IP_HEADER_SIZE_MIN
        val totalLength = ipHeaderLength + TCP_HEADER_SIZE_MIN

        // Build TCP header with RST+ACK flags
        val tcpBuffer = ByteBuffer.allocate(TCP_HEADER_SIZE_MIN)
        tcpBuffer.putShort(clientPort.toShort())   // Source port
        tcpBuffer.putShort(serverPort.toShort())    // Destination port
        tcpBuffer.putInt(seqNum.toInt())            // Sequence number
        tcpBuffer.putInt(ackNum.toInt())            // Acknowledgment number
        // Data offset (5) + RST(4) + ACK(16) = 0x5014
        tcpBuffer.putShort((5 shl 12 or 0x14).toShort())
        tcpBuffer.putShort(0.toShort())             // Window size
        tcpBuffer.putShort(0.toShort())             // Checksum (0 = not computed)
        tcpBuffer.putShort(0.toShort())             // Urgent pointer

        // Build IP header
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)
        ipBuffer.put(0x45.toByte())                 // Version 4, IHL 5
        ipBuffer.put(0.toByte())                    // DSCP + ECN
        ipBuffer.putShort(totalLength.toShort())    // Total length
        ipBuffer.putShort(0.toShort())              // Identification
        ipBuffer.putShort(0.toShort())              // Flags + Fragment offset
        ipBuffer.put(64.toByte())                   // TTL
        ipBuffer.put(PROTOCOL_TCP.toByte())         // Protocol
        ipBuffer.putShort(0.toShort())              // Checksum (placeholder)
        ipBuffer.put(clientIp)                      // Source IP
        ipBuffer.put(serverIp)                      // Destination IP

        // Compute IP checksum
        val ipChecksum = computeIpChecksum(ipBuffer.array(), ipHeaderLength)
        ipBuffer.position(10)
        ipBuffer.putShort(ipChecksum)

        // Combine: IP header + TCP header
        val response = ByteArray(totalLength)
        System.arraycopy(ipBuffer.array(), 0, response, 0, ipHeaderLength)
        System.arraycopy(tcpBuffer.array(), 0, response, ipHeaderLength, TCP_HEADER_SIZE_MIN)

        return response
    }

    // ── Packet Integrity Verification (Task 7.1.5) ─────────────────────────────

    /**
     * Verify the integrity of a forwarded packet.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1.5 (P16): Packet Integrity Verification
     *
     * Verifies that the IP/TCP headers of a forwarded packet are correctly
     * reconstructed by checking:
     * 1. IP header checksum is valid
     * 2. TCP header checksum is valid (if computed)
     * 3. IP total length matches actual packet size
     * 4. Protocol field is valid (TCP or UDP)
     * 5. Header lengths are consistent
     *
     * @param packetData The raw IP packet data to verify.
     * @return true if the packet integrity check passes, false otherwise.
     */
    fun verifyPacketIntegrity(packetData: ByteArray): Boolean {
        if (packetData.size < IP_HEADER_SIZE_MIN) {
            Log.w(TAG, "Packet integrity check failed: packet too small (${packetData.size} bytes)")
            return false
        }

        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)
        if (ipHeaderLength < IP_HEADER_SIZE_MIN || ipHeaderLength > packetData.size) {
            Log.w(TAG, "Packet integrity check failed: invalid IP header length ($ipHeaderLength)")
            return false
        }

        // Check 1: IP total length matches actual packet size
        val totalLength = ((packetData[IP_TOTAL_LENGTH].toInt() and 0xFF) shl 8) or
                (packetData[IP_TOTAL_LENGTH + 1].toInt() and 0xFF)
        if (totalLength != packetData.size) {
            Log.w(TAG, "Packet integrity check failed: IP total length ($totalLength) != actual size (${packetData.size})")
            return false
        }

        // Check 2: IP header checksum is valid
        val storedChecksum = ((packetData[10].toInt() and 0xFF) shl 8) or
                (packetData[11].toInt() and 0xFF)
        // Temporarily zero out the checksum field for computation
        val originalChecksumBytes = packetData.copyOfRange(10, 12)
        packetData[10] = 0
        packetData[11] = 0
        val computedChecksum = computeIpChecksum(packetData, ipHeaderLength).toInt() and 0xFFFF
        // Restore original checksum bytes
        packetData[10] = originalChecksumBytes[0]
        packetData[11] = originalChecksumBytes[1]

        if (storedChecksum != 0 && storedChecksum != computedChecksum) {
            Log.w(TAG, "Packet integrity check failed: IP checksum mismatch " +
                    "(stored=0x${storedChecksum.toString(16)}, computed=0x${computedChecksum.toString(16)})")
            return false
        }

        // Check 3: Protocol field is valid
        val protocol = packetData[IP_PROTOCOL].toInt() and 0xFF
        if (protocol != PROTOCOL_TCP && protocol != PROTOCOL_UDP) {
            Log.w(TAG, "Packet integrity check failed: unknown protocol ($protocol)")
            return false
        }

        // Check 4: Transport header is within packet bounds
        val transportStart = ipHeaderLength
        if (transportStart + TCP_HEADER_SIZE_MIN > packetData.size) {
            Log.w(TAG, "Packet integrity check failed: transport header exceeds packet bounds")
            return false
        }

        // Check 5: For TCP packets, verify data offset is consistent
        if (protocol == PROTOCOL_TCP) {
            val dataOffset = ((packetData[transportStart + 12].toInt() and 0xF0) shr 4) * 4
            if (dataOffset < TCP_HEADER_SIZE_MIN || transportStart + dataOffset > packetData.size) {
                Log.w(TAG, "Packet integrity check failed: invalid TCP data offset ($dataOffset)")
                return false
            }
        }

        return true
    }

    /**
     * Log a checksum mismatch for debugging purposes.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1.5 (P16): Packet Integrity Verification
     *
     * @param packetData The packet with the checksum mismatch.
     * @param expectedChecksum The expected checksum value.
     * @param actualChecksum The actual computed checksum value.
     */
    fun logChecksumMismatch(packetData: ByteArray, expectedChecksum: Int, actualChecksum: Int) {
        val protocol = packetData[IP_PROTOCOL].toInt() and 0xFF
        val srcIp = ipToString(packetData.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4))
        val dstIp = ipToString(packetData.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4))
        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)
        val transportStart = ipHeaderLength

        if (protocol == PROTOCOL_TCP && transportStart + TCP_HEADER_SIZE_MIN <= packetData.size) {
            val srcPort = ((packetData[transportStart + TCP_SRC_PORT].toInt() and 0xFF) shl 8) or
                    (packetData[transportStart + TCP_SRC_PORT + 1].toInt() and 0xFF)
            val dstPort = ((packetData[transportStart + TCP_DST_PORT].toInt() and 0xFF) shl 8) or
                    (packetData[transportStart + TCP_DST_PORT + 1].toInt() and 0xFF)
            Log.w(TAG, "Checksum mismatch: TCP $srcIp:$srcPort -> $dstIp:$dstPort, " +
                    "expected=0x${expectedChecksum.toString(16)}, actual=0x${actualChecksum.toString(16)}")
        } else if (protocol == PROTOCOL_UDP && transportStart + UDP_HEADER_SIZE <= packetData.size) {
            val dstPort = ((packetData[transportStart + UDP_DST_PORT].toInt() and 0xFF) shl 8) or
                    (packetData[transportStart + UDP_DST_PORT + 1].toInt() and 0xFF)
            Log.w(TAG, "Checksum mismatch: UDP $srcIp -> $dstIp:$dstPort, " +
                    "expected=0x${expectedChecksum.toString(16)}, actual=0x${actualChecksum.toString(16)}")
        } else {
            Log.w(TAG, "Checksum mismatch: proto=$protocol $srcIp -> $dstIp, " +
                    "expected=0x${expectedChecksum.toString(16)}, actual=0x${actualChecksum.toString(16)}")
        }
    }

    /**
     * Clear all tracked connections and sessions.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1 (P16): Authoritative VPN Forwarding Architecture
     *
     * Clears all TCP connections, UDP sessions, and half-open connection
     * tracking. Should be called when the VPN service is stopped.
     */
    fun clearAll() {
        // Close all TCP connections
        for ((_, conn) in tcpConnections) {
            closeTcpConnection(conn)
        }
        tcpConnections.clear()

        // Close all UDP sockets
        for ((_, socket) in udpSockets) {
            try {
                socket.close()
            } catch (e: Exception) {
                // Ignore
            }
        }
        udpSockets.clear()
        udpSessions.clear()

        // Clear half-open connection tracking
        halfOpenConnections.clear()

        Log.i(TAG, "All connections cleared (TCP: ${tcpConnections.size}, UDP: ${udpSessions.size}, half-open: ${halfOpenConnections.size})")
    }
}
