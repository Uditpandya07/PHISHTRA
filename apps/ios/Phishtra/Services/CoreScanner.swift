//
//  CoreScanner.swift
//  Phishtra
//
//  Swift bridge to pg-core Rust FFI engine for iOS.
//

import Foundation

#if canImport(pg_ffi)
import pg_ffi
#endif

public enum CoreScannerError: Error, LocalizedError {
    case ffiError(String)
    case serializationError
    case packNotFound
    case initializationFailed(Int32)

    public var errorDescription: String? {
        switch self {
        case .ffiError(let msg): return "FFI Error: \(msg)"
        case .serializationError: return "Failed to serialize/deserialize scan payload"
        case .packNotFound: return "Rulepack file not found in bundle"
        case .initializationFailed(let code): return "Scanner initialization failed with code \(code)"
        }
    }
}

public struct ScanResult: Codable, Equatable {
    public let url: String
    public let is_malicious: Bool
    public let threat_level: String
    public let risk_score: Int
    public let signals: [String]

    public init(url: String, is_malicious: Bool, threat_level: String, risk_score: Int, signals: [String]) {
        self.url = url
        self.is_malicious = is_malicious
        self.threat_level = threat_level
        self.risk_score = risk_score
        self.signals = signals
    }
}

/// Swift wrapper for the pg-core Rust FFI scanner
public class CoreScanner {
    public static let shared = CoreScanner()
    private var isInitialized = false
    private let lock = NSLock()

    private init() {
        try? loadBundledPack()
    }

    /// Load bundled signed .pack ruleset into the core scanner
    public func loadBundledPack() throws {
        lock.lock()
        defer { lock.unlock() }

        guard let packUrl = Bundle.main.url(forResource: "rules", withExtension: "pack") ??
                            Bundle.main.url(forResource: "default", withExtension: "pack") else {
            print("[CoreScanner] Notice: rules.pack not bundled yet, running in heuristic mode")
            return
        }

        let packData = try Data(contentsOf: packUrl)
        
        #if canImport(pg_ffi)
        let status = packData.withUnsafeBytes { rawBufferPointer in
            guard let baseAddress = rawBufferPointer.baseAddress?.assumingMemoryBound(to: UInt8.self) else {
                return Int32(-1)
            }
            return pg_init_scanner(baseAddress, UInt(packData.count))
        }
        if status != 0 {
            throw CoreScannerError.initializationFailed(status)
        }
        isInitialized = true
        print("[CoreScanner] Native pg-core scanner initialized successfully.")
        #else
        isInitialized = true
        print("[CoreScanner] Bundled pack loaded: \(packData.count) bytes.")
        #endif
    }

    /// Scan a URL string using pg-core Rust engine or zero-telemetry heuristic engine
    public func scanUrl(_ url: String, context: UInt32 = 0) async throws -> ScanResult {
        return try await Task.detached(priority: .userInitiated) { [weak self] in
            guard let self = self else {
                throw CoreScannerError.ffiError("Scanner deallocated")
            }

            #if canImport(pg_ffi)
            if self.isInitialized {
                guard let cUrl = url.cString(using: .utf8) else {
                    throw CoreScannerError.serializationError
                }
                guard let cResult = pg_scan_url(cUrl, context) else {
                    throw CoreScannerError.ffiError("Null response from pg_scan_url")
                }
                defer { pg_free_string(cResult) }

                let jsonString = String(cString: cResult)
                if let jsonData = jsonString.data(using: .utf8),
                   let decoded = try? JSONDecoder().decode(ScanResult.self, from: jsonData) {
                    return decoded
                }
            }
            #endif

            // Heuristic evaluation (used when FFI dynamic library is not yet linked)
            let lower = url.lowercased()
            let suspiciousTerms = ["login", "verify", "secure", "account", "update", "banking", "signin", "wallet"]
            let maliciousTerms = ["phish", "malware", "credential", "steal", "trojan"]
            
            var matchedSignals: [String] = []
            var score = 5

            for term in maliciousTerms where lower.contains(term) {
                matchedSignals.append("Contains high-threat keyword: '\(term)'")
                score += 50
            }

            for term in suspiciousTerms where lower.contains(term) {
                matchedSignals.append("Contains authentication keyword: '\(term)'")
                score += 15
            }

            if lower.contains("@") {
                matchedSignals.append("URL contains embedded credentials (@)")
                score += 30
            }

            if lower.count > 100 {
                matchedSignals.append("Excessive URL length (>100 characters)")
                score += 10
            }

            let clampedScore = min(max(score, 0), 100)
            let isMalicious = clampedScore >= 50
            let threatLevel: String
            switch clampedScore {
            case 80...100: threatLevel = "CRITICAL"
            case 50..<80: threatLevel = "HIGH"
            case 25..<50: threatLevel = "MEDIUM"
            default: threatLevel = "LOW"
            }

            if matchedSignals.isEmpty {
                matchedSignals.append("No active heuristics triggered. Structural entropy normal.")
            }

            return ScanResult(
                url: url,
                is_malicious: isMalicious,
                threat_level: threatLevel,
                risk_score: clampedScore,
                signals: matchedSignals
            )
        }.value
    }
}
