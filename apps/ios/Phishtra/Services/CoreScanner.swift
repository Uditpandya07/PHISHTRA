//
// CoreScanner.swift
// Phishtra
//
// Swift bridge to the pg-core Rust FFI engine. All detection runs in Rust;
// this file only marshals strings across the C ABI and maps the result for UI.
//

import Foundation

#if canImport(pg_ffi)
import pg_ffi
#endif

public enum CoreScannerError: Error, LocalizedError {
    case ffiError(String)
    case serializationError
    case initializationFailed(Int32)
    case rulesLoadFailed(Int32)
    case scannerUnavailable

    public var errorDescription: String? {
        switch self {
        case .ffiError(let msg):
            return "FFI Error: \(msg)"
        case .serializationError:
            return "Failed to serialize/deserialize scan payload"
        case .initializationFailed(let code):
            return "Scanner initialization failed with code \(code)"
        case .rulesLoadFailed(let code):
            return "Rule pack load failed with code \(code)"
        case .scannerUnavailable:
            return "Detection core is not available"
        }
    }
}

public struct UserRulesReport: Codable, Equatable {
    public let applied: Int
    public let skipped: [Int]

    public init(applied: Int, skipped: [Int]) {
        self.applied = applied
        self.skipped = skipped
    }
}

/// UI-facing result, derived from the Rust `ScanResult` JSON.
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

// MARK: - Wire format (mirrors pg_core::models::ScanResult)
private struct CoreReason: Decodable {
    let reason_code: String
    let description: String
}

private struct CoreDecision: Decodable {
    let risk_level: String
    let numeric_score: Double
    let action: String
    let reasons: [CoreReason]
}

private struct CoreScanResult: Decodable {
    let decision: CoreDecision
    let rule_match_count: Int
}

private struct CoreErrorPayload: Decodable {
    let error: String
    let error_type: String?
}

/// Swift wrapper for the pg-core Rust FFI scanner.
public class CoreScanner {
    public static let shared = CoreScanner()
    private var isInitialized = false
    private let lock = NSLock()

    private init() {
        try? loadBundledPack()
    }

    /// Initialise the native scanner, then load bundled rules if present.
    /// Order matters: `pg_init_scanner()` resets the scanner, so rules load after.
    public func loadBundledPack() throws {
        lock.lock()
        defer { lock.unlock() }

        #if canImport(pg_ffi)
        let initStatus = pg_init_scanner()
        guard initStatus == 0 else {
            throw CoreScannerError.initializationFailed(initStatus)
        }
        isInitialized = true
        if let savedFloors = UserDefaults.standard.string(forKey: "phishtra_pack_version_floors"),
           !savedFloors.isEmpty {
            _ = savedFloors.withCString { pg_seed_pack_versions($0) }
        }

        guard let rulesUrl = Bundle.main.url(forResource: "rules", withExtension: "json")
                ?? Bundle.main.url(forResource: "default", withExtension: "json")
                ?? Bundle.main.url(forResource: "base-rules", withExtension: "json") else {
            print("[CoreScanner] Notice: no bundled rules JSON; running with feature scoring only")
            return
        }

        let rulesJson = try String(contentsOf: rulesUrl, encoding: .utf8)
        let loadStatus = rulesJson.withCString { pg_load_rules_json($0) }
        guard loadStatus == 0 else {
            throw CoreScannerError.rulesLoadFailed(loadStatus)
        }
        print("[CoreScanner] pg-core initialised with bundled rules.")
        #else
        throw CoreScannerError.scannerUnavailable
        #endif
    }

    /// Apply an over-the-air cryptographically signed rule pack update.
    public func applySignedPack(_ packData: Data, pubkeyHex: String) throws {
        lock.lock()
        defer { lock.unlock() }

        #if canImport(pg_ffi)
        guard isInitialized else {
            throw CoreScannerError.scannerUnavailable
        }

        let status = packData.withUnsafeBytes { rawBuffer in
            let ptr = rawBuffer.bindMemory(to: UInt8.self).baseAddress!
            return pubkeyHex.withCString { pk in
                pg_apply_signed_pack(ptr, rawBuffer.count, pk)
            }
        }

        guard status == 0 else {
            throw CoreScannerError.rulesLoadFailed(status)
        }
        if let ptr = pg_get_pack_versions() {
            let floorsJson = String(cString: ptr)
            pg_free_string(ptr)
            UserDefaults.standard.set(floorsJson, forKey: "phishtra_pack_version_floors")
        }
        print("[CoreScanner] Successfully applied verified signed rulepack.")
        #else
        throw CoreScannerError.scannerUnavailable
        #endif
    }

    /// Replace the user allow/block lists. `json` is an array of
    /// `{"domain","action":"allow"|"block","match":"subdomains"|"exact"}`
    /// (`match` defaults to "subdomains"). Invalid individual entries are
    /// skipped and their 0-based indexes are returned in `UserRulesReport.skipped`.
    @discardableResult
    public func setUserRules(_ json: String) throws -> UserRulesReport {
        lock.lock()
        defer { lock.unlock() }

        #if canImport(pg_ffi)
        guard isInitialized else {
            throw CoreScannerError.scannerUnavailable
        }
        guard let cResult = json.withCString({ pg_set_user_rules($0) }) else {
            throw CoreScannerError.ffiError("Null response from pg_set_user_rules")
        }
        defer { pg_free_string(cResult) }

        let data = Data(String(cString: cResult).utf8)
        let decoder = JSONDecoder()

        if let err = try? decoder.decode(CoreErrorPayload.self, from: data) {
            throw CoreScannerError.ffiError(err.error)
        }

        do {
            return try decoder.decode(UserRulesReport.self, from: data)
        } catch {
            throw CoreScannerError.serializationError
        }
        #else
        throw CoreScannerError.scannerUnavailable
        #endif
    }

    /// Scan a URL through the Rust engine. Throws if the engine is unavailable;
    /// there is deliberately no Swift-side fallback scorer.
    public func scanUrl(_ url: String, context: UInt8 = 0) async throws -> ScanResult {
        return try await Task.detached(priority: .userInitiated) { [self] in
            try self.scanSync(url, context: context)
        }.value
    }

    private func scanSync(_ url: String, context: UInt8) throws -> ScanResult {
        #if canImport(pg_ffi)
        lock.lock()
        let ready = isInitialized
        lock.unlock()

        guard ready else {
            throw CoreScannerError.scannerUnavailable
        }

        guard let cResult = pg_scan_url(url, context) else {
            throw CoreScannerError.ffiError("Null response from pg_scan_url")
        }
        defer { pg_free_string(cResult) }

        let data = Data(String(cString: cResult).utf8)
        let decoder = JSONDecoder()

        if let err = try? decoder.decode(CoreErrorPayload.self, from: data) {
            throw CoreScannerError.ffiError(err.error)
        }

        let core: CoreScanResult
        do {
            core = try decoder.decode(CoreScanResult.self, from: data)
        } catch {
            throw CoreScannerError.serializationError
        }

        let level = core.decision.risk_level
        return ScanResult(
            url: url,
            is_malicious: level == "High" || level == "Critical",
            threat_level: level.uppercased(),
            risk_score: Int((core.decision.numeric_score * 100).rounded()),
            signals: core.decision.reasons.map { $0.description }
        )
        #else
        throw CoreScannerError.scannerUnavailable
        #endif
    }
}
