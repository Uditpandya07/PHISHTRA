# DNS and Proxy Blocking Feasibility Study

**Goal**: Analyze the feasibility of implementing proactive URL and domain blocking at the local network level to provide system-wide protection beyond the browser extension and clipboard scanner.

## 1. Hosts File Modification

**Mechanism**: Modify the `C:\Windows\System32\drivers\etc\hosts` file to redirect malicious domains to `127.0.0.1` or `0.0.0.0`.

**Pros**:
- Supported natively by the OS.
- Zero performance overhead for the application once the file is written.
- Applies system-wide to all browsers and applications.

**Cons**:
- **Admin Rights**: Requires elevated Administrator privileges to modify the file, which prevents silent updates by a standard user process.
- **Scalability**: The Windows DNS client service (Dnscache) can become unresponsive or consume high CPU when parsing hosts files with hundreds of thousands of entries.
- **Limitations**: Only blocks by domain. Cannot block specific paths (e.g., `google.com/malicious-path` vs `google.com`). Phishing attacks frequently use compromised legitimate domains where domain-level blocking causes unacceptable collateral damage.

## 2. Local DNS Proxy Service

**Mechanism**: Run a lightweight local DNS server (e.g., binding to `127.0.0.1:53`) and configure the system network adapters to use it as the primary DNS resolver.

**Pros**:
- Finer control over DNS resolution.
- Can handle millions of blocked domains efficiently.
- Can dynamically sync blocklists without requiring admin privileges (after initial network adapter configuration).

**Cons**:
- **VPN Conflicts**: Corporate VPNs or third-party security software (e.g., Cisco AnyConnect) often forcefully override DNS settings to route traffic through their own tunnels. This creates an endless race condition over network adapter settings.
- **DoH bypass**: Modern browsers (Chrome, Edge, Firefox) increasingly use DNS-over-HTTPS (DoH) by default, bypassing local OS-level DNS resolvers entirely.
- **Limitations**: Like the hosts file, it is limited to domain-level blocking and cannot inspect URL paths.

## 3. PAC File Configuration (Proxy Auto-Configuration)

**Mechanism**: Configure Windows Internet Options to use a local `.pac` script that instructs the OS to route traffic for malicious URLs to a blackhole proxy, or to route traffic through a local proxy server we provide.

**Pros**:
- Does not require admin privileges for standard user profiles.
- Can inspect full URLs (including paths) for HTTP traffic.

**Cons**:
- **HTTPS Limitation**: PAC scripts and proxies cannot inspect the full URL path of HTTPS traffic (only the domain) unless we perform full TLS interception (installing a local root CA). TLS interception is highly intrusive, breaks certificate pinning, and poses a significant security risk if not implemented perfectly.
- **Inconsistent Support**: Many modern applications ignore the system PAC file.

## 4. Windows Filtering Platform (WFP) Driver

**Mechanism**: Develop a kernel-mode WFP callout driver to inspect and filter network traffic at the socket or packet level.

**Pros**:
- The most robust and un-bypassable method.
- Captures all traffic, regardless of VPNs or custom DNS settings.

**Cons**:
- **Complexity & Risk**: Requires kernel driver development in C/C++. A bug in a kernel driver causes a Blue Screen of Death (BSOD), severely impacting system stability.
- **Code Signing**: Kernel drivers must be signed with an Extended Validation (EV) certificate and cross-signed by the Microsoft Hardware Dev Center, a rigorous and expensive process.
- **HTTPS Limitation**: Still cannot inspect HTTPS payload (URL paths) without TLS interception.

## 5. Recommendation for Desktop MVP

Given the constraints of an offline-first, consumer-focused anti-phishing product:

**Recommendation: Do not proceed with system-wide DNS or Proxy blocking for the MVP.**

**Rationale**:
1. Phishing relies heavily on granular URL paths (e.g., `notion.so/user-workspace` or `firebaseapp.com/phishing-page`). Blocking the entire domain (`notion.so`) is unacceptable.
2. The only way to inspect HTTPS paths system-wide is TLS interception, which is out of scope for a consumer MVP due to privacy concerns and technical complexity.
3. The current approach (Browser Extension for granular URL inspection + Desktop Clipboard Scanner for out-of-browser links) provides the best balance of security, stability, and privacy without requiring kernel drivers or complex network configuration.

**Future Consideration**: If we want to offer domain-level blocking in the future (e.g., blocking known malware C2 infrastructure), a lightweight **Local DNS Proxy** is the most viable approach, but we must account for DoH bypass in browsers.
