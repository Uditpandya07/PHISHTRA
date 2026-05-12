/**
 * Local HTTP sinkhole server for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 1, Task 1.3: DNS Sinkholing Implementation (P13)
 *
 * Implements a lightweight local HTTP server that serves a branded
 * "Blocked by PhishGuard" page when a browser connects to a sinkholed
 * domain (resolved to 0.0.0.0 or the configured sinkhole IP).
 *
 * The server listens on the configured sinkhole IP address (default: 0.0.0.0)
 * on port 8080 and 8443 (unprivileged), and serves a blocking page for any HTTP request.
 *
 * Features:
 * - Serves a branded HTML blocking page
 * - Configurable sinkhole IP address
 * - Lightweight single-threaded server with minimal overhead
 * - Graceful shutdown
 *
 * Privacy: No request data is logged or stored. The server only serves
 * a static HTML page and does not track any client information.
 */
package com.phishguard.vpn

import android.util.Log
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException

/**
 * Local HTTP sinkhole server that serves a "Blocked by PhishGuard" page.
 *
 * When a domain is blocked via DNS sinkhole (resolved to 0.0.0.0 or the
 * configured sinkhole IP), the browser's subsequent HTTP connection to
 * that IP will be handled by this server, which returns a branded blocking
 * page instead of a connection error.
 *
 * The server is lightweight and single-threaded, designed for minimal
 * resource usage. It only handles basic HTTP GET requests and returns
 * a static HTML page for all requests.
 *
 * @param sinkholeIp The IP address to bind the server to (default: 0.0.0.0).
 * @param httpPort The HTTP port to listen on (default: 80).
 * @param httpsPort The HTTPS port to listen on (default: 443).
 */
class SinkholeServer(
    private val sinkholeIp: InetAddress = InetAddress.getByName("0.0.0.0"),
    private val httpPort: Int = 8080,
    private val httpsPort: Int = 8443
) {
    private val TAG = "SinkholeServer"

    /** Whether the server is currently running. */
    @Volatile
    var isRunning: Boolean = false
        private set

    /** The HTTP server socket. */
    private var httpServerSocket: ServerSocket? = null

    /** The HTTPS server socket (for TLS connections that fail). */
    private var httpsServerSocket: ServerSocket? = null

    /** The server thread. */
    private var serverThread: Thread? = null

    // ── Blocking Page HTML ────────────────────────────────────────────────────

    /**
     * The HTML page served for all blocked domains.
     * This is a branded blocking page that informs the user that the
     * domain has been blocked by PhishGuard to protect against phishing.
     */
    private val blockingPageHtml: String = buildBlockingPageHtml()

    /**
     * Build the branded blocking page HTML.
     */
    private fun buildBlockingPageHtml(): String {
        return """
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Blocked by PhishGuard</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
            background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%);
            color: #e0e0e0;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            padding: 20px;
        }
        .container {
            max-width: 600px;
            text-align: center;
            padding: 40px;
            background: rgba(255, 255, 255, 0.05);
            border-radius: 16px;
            border: 1px solid rgba(255, 255, 255, 0.1);
            backdrop-filter: blur(10px);
        }
        .shield {
            width: 80px;
            height: 80px;
            margin: 0 auto 24px;
            background: #e74c3c;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 40px;
            color: white;
            box-shadow: 0 0 40px rgba(231, 76, 60, 0.3);
        }
        h1 {
            font-size: 24px;
            margin-bottom: 12px;
            color: #ffffff;
        }
        p {
            font-size: 16px;
            line-height: 1.6;
            color: #b0b0b0;
            margin-bottom: 8px;
        }
        .brand {
            margin-top: 24px;
            font-size: 14px;
            color: #666;
        }
        .brand strong {
            color: #4a9eff;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="shield">&#x26A0;</div>
        <h1>Blocked by PhishGuard</h1>
        <p>This domain has been blocked because it was identified as a potential phishing threat.</p>
        <p>PhishGuard has prevented this page from loading to protect your personal information.</p>
        <div class="brand">Protected by <strong>PhishGuard</strong></div>
    </div>
</body>
</html>
""".trimIndent()
    }

    // ── HTTP Response ─────────────────────────────────────────────────────────

    /**
     * Build a complete HTTP response with the blocking page.
     *
     * @return ByteArray containing the full HTTP response.
     */
    private fun buildHttpResponse(): ByteArray {
        val bodyBytes = blockingPageHtml.toByteArray(Charsets.UTF_8)
        val headers = buildString {
            append("HTTP/1.1 200 OK\r\n")
            append("Content-Type: text/html; charset=utf-8\r\n")
            append("Content-Length: ${bodyBytes.size}\r\n")
            append("Connection: close\r\n")
            append("X-Blocked-By: PhishGuard\r\n")
            append("Cache-Control: no-store, no-cache, must-revalidate, max-age=0\r\n")
            append("Pragma: no-cache\r\n")
            append("\r\n")
        }
        val headerBytes = headers.toByteArray(Charsets.UTF_8)
        return headerBytes + bodyBytes
    }

    // ── Server Lifecycle ──────────────────────────────────────────────────────

    /**
     * Start the sinkhole server.
     *
     * The server listens on the configured sinkhole IP address on both
     * port 80 (HTTP) and port 443 (HTTPS). For each incoming connection,
     * it serves the branded blocking page.
     *
     * The server runs on a single background thread and handles connections
     * sequentially. This is sufficient for sinkhole traffic since blocked
     * domains should receive very few connections.
     */
    fun start() {
        if (isRunning) return
        isRunning = true

        serverThread = Thread {
            try {
                // Start HTTP server on port 80
                try {
                    httpServerSocket = ServerSocket(httpPort, 10, sinkholeIp)
                    httpServerSocket?.soTimeout = 1000
                    Log.i(TAG, "HTTP sinkhole server started on ${sinkholeIp.hostAddress}:$httpPort")
                } catch (e: Exception) {
                    Log.w(TAG, "Failed to start HTTP sinkhole server on port $httpPort: ${e.message}")
                }

                // Start HTTPS server on port 443 (for connections that attempt TLS)
                try {
                    httpsServerSocket = ServerSocket(httpsPort, 10, sinkholeIp)
                    httpsServerSocket?.soTimeout = 1000
                    Log.i(TAG, "HTTPS sinkhole server started on ${sinkholeIp.hostAddress}:$httpsPort")
                } catch (e: Exception) {
                    Log.w(TAG, "Failed to start HTTPS sinkhole server on port $httpsPort: ${e.message}")
                }

                // If neither server could start, log error and stop
                if (httpServerSocket == null && httpsServerSocket == null) {
                    Log.e(TAG, "Failed to start any sinkhole server")
                    isRunning = false
                    return@Thread
                }

                // Main accept loop
                val httpResponse = buildHttpResponse()

                while (isRunning) {
                    var accepted = false

                    // Accept HTTP connections
                    httpServerSocket?.let { serverSocket ->
                        try {
                            val clientSocket = serverSocket.accept()
                            accepted = true
                            handleConnection(clientSocket, httpResponse)
                        } catch (e: SocketTimeoutException) {
                            // Timeout — check isRunning again
                        } catch (e: Exception) {
                            if (isRunning) {
                                Log.w(TAG, "HTTP accept error: ${e.message}")
                            }
                        }
                    }

                    // Accept HTTPS connections
                    httpsServerSocket?.let { serverSocket ->
                        try {
                            val clientSocket = serverSocket.accept()
                            accepted = true
                            handleConnection(clientSocket, httpResponse)
                        } catch (e: SocketTimeoutException) {
                            // Timeout — check isRunning again
                        } catch (e: Exception) {
                            if (isRunning) {
                                Log.w(TAG, "HTTPS accept error: ${e.message}")
                            }
                        }
                    }

                    // If neither server accepted a connection, sleep briefly
                    if (!accepted) {
                        try {
                            Thread.sleep(10)
                        } catch (e: InterruptedException) {
                            Thread.currentThread().interrupt()
                            break
                        }
                    }
                }
            } catch (e: Exception) {
                if (isRunning) {
                    Log.e(TAG, "Sinkhole server error: ${e.message}")
                }
            } finally {
                cleanup()
            }
        }

        serverThread?.isDaemon = true
        serverThread?.start()
        Log.i(TAG, "Sinkhole server started")
    }

    /**
     * Stop the sinkhole server.
     */
    fun stop() {
        if (!isRunning) return
        isRunning = false
        Log.i(TAG, "Stopping sinkhole server")
        cleanup()
        serverThread?.join(2000)
        serverThread = null
        Log.i(TAG, "Sinkhole server stopped")
    }

    // ── Connection Handling ───────────────────────────────────────────────────

    /**
     * Handle an incoming connection by serving the blocking page.
     *
     * Reads the HTTP request (to consume it) and sends the blocking page
     * response. The connection is closed after the response is sent.
     *
     * @param clientSocket The client socket.
     * @param httpResponse The pre-built HTTP response bytes.
     */
    private fun handleConnection(clientSocket: Socket, httpResponse: ByteArray) {
        try {
            clientSocket.soTimeout = 5000

            // Read the HTTP request (consume it, but we don't need the content)
            val reader = BufferedReader(InputStreamReader(clientSocket.getInputStream(), Charsets.UTF_8))
            var line: String?
            var lineCount = 0
            while (reader.readLine().also { line = it } != null) {
                lineCount++
                if (line.isNullOrEmpty()) {
                    break // End of headers
                }
                // Limit to prevent excessive reading
                if (lineCount > 50) break
            }

            // Send the blocking page response
            val outputStream: OutputStream = clientSocket.getOutputStream()
            outputStream.write(httpResponse)
            outputStream.flush()

            clientSocket.close()
        } catch (e: Exception) {
            // Silently ignore connection errors
            try {
                clientSocket.close()
            } catch (_: Exception) {}
        }
    }

    // ── Cleanup ───────────────────────────────────────────────────────────────

    /**
     * Clean up server resources.
     */
    private fun cleanup() {
        try {
            httpServerSocket?.close()
        } catch (e: Exception) {
            // Ignore
        }
        httpServerSocket = null

        try {
            httpsServerSocket?.close()
        } catch (e: Exception) {
            // Ignore
        }
        httpsServerSocket = null
    }
}
