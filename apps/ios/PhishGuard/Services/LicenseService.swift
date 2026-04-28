//
//  LicenseService.swift
//  PhishGuard
//
//  S6_75-T5, T6, T7, T8: License enforcement gate, activation,
//  regeneration, and state indicators for iOS.
//

import Foundation

// MARK: - License State

enum LicenseState: String {
    case unlicensed = "Unlicensed"
    case trialActive = "TrialActive"
    case trialExpired = "TrialExpired"
    case licensed = "Licensed"
    case expired = "Expired"
    case invalid = "Invalid"

    func canScan() -> Bool { self == .trialActive || self == .licensed }
    func isLocked() -> Bool { !canScan() }

    func displayLabel() -> String {
        switch self {
        case .unlicensed: return "Unlicensed"
        case .trialActive: return "Trial Active"
        case .trialExpired: return "Trial Expired"
        case .licensed: return "Licensed"
        case .expired: return "Expired"
        case .invalid: return "Invalid"
        }
    }
}

// MARK: - Data Models

struct LicenseValidationResult: Codable {
    let state: LicenseState
    let daysRemaining: Int
    let productTier: String?
    let message: String
}

struct ActivationResult: Codable {
    let success: Bool
    let licenseKey: String
    let productTier: String
    let state: LicenseState
    let daysRemaining: Int
    let message: String
}

struct RegenerateResult: Codable {
    let success: Bool
    let newLicenseKey: String?
    let message: String
}

// MARK: - Errors

enum LicenseError: Error, LocalizedError {
    case networkError(String)
    case invalidResponse
    case noLicenseKey
    case activationFailed(String)

    var errorDescription: String? {
        switch self {
        case .networkError(let msg): return "Network error: \(msg)"
        case .invalidResponse: return "Invalid server response"
        case .noLicenseKey: return "No license key stored"
        case .activationFailed(let msg): return msg
        }
    }
}

// MARK: - License Service

final class LicenseService {

    static let shared = LicenseService()

    private let baseURL = "https://license.phishguard.dev"
    private let cacheTTL: TimeInterval = 60 * 60 // 1 hour
    private let trialDurationDays = 30
    private let defaults = UserDefaults.standard

    private init() {}

    // MARK: - Device Fingerprint

    private func getOrCreateDeviceFingerprint() -> String {
        let key = "phishguard_device_fingerprint"
        if let fp = defaults.string(forKey: key) { return fp }
        let fp = UUID().uuidString
        defaults.set(fp, forKey: key)
        return fp
    }

    // MARK: - Cache

    private func cachedResult() -> LicenseValidationResult? {
        guard let data = defaults.data(forKey: "phishguard_cached_result"),
              let result = try? JSONDecoder().decode(LicenseValidationResult.self, from: data) else {
            return nil
        }
        let timestamp = defaults.double(forKey: "phishguard_cache_timestamp")
        guard Date().timeIntervalSince1970 - timestamp < cacheTTL else {
            clearCache()
            return nil
        }
        return result
    }

    private func setCachedResult(_ result: LicenseValidationResult) {
        if let data = try? JSONEncoder().encode(result) {
            defaults.set(data, forKey: "phishguard_cached_result")
            defaults.set(Date().timeIntervalSince1970, forKey: "phishguard_cache_timestamp")
        }
    }

    func clearCache() {
        defaults.removeObject(forKey: "phishguard_cached_result")
        defaults.removeObject(forKey: "phishguard_cache_timestamp")
    }

    // MARK: - Stored License Key

    private var storedLicenseKey: String? {
        get { defaults.string(forKey: "phishguard_license_key") }
        set { defaults.set(newValue, forKey: "phishguard_license_key") }
    }

    func removeStoredLicenseKey() {
        defaults.removeObject(forKey: "phishguard_license_key")
    }

    // MARK: - Trial State

    private func checkTrialState() -> LicenseValidationResult {
        var trialStart = defaults.double(forKey: "phishguard_trial_start_timestamp")
        if trialStart == 0 {
            trialStart = Date().timeIntervalSince1970
            defaults.set(trialStart, forKey: "phishguard_trial_start_timestamp")
        }

        let elapsedDays = (Date().timeIntervalSince1970 - trialStart) / (24 * 60 * 60)
        if elapsedDays >= Double(trialDurationDays) {
            return LicenseValidationResult(
                state: .trialExpired,
                daysRemaining: 0,
                productTier: nil,
                message: "Your 30-day free trial has ended. Please purchase a license to continue using PhishGuard."
            )
        }

        let remaining = max(0, trialDurationDays - Int(elapsedDays))
        return LicenseValidationResult(
            state: .trialActive,
            daysRemaining: remaining,
            productTier: nil,
            message: "You have \(remaining) day(s) remaining in your free trial."
        )
    }

    // MARK: - API Helper

    private func apiPost(path: String, body: [String: Any]) async throws -> [String: Any] {
        guard let url = URL(string: "\(baseURL)\(path)") else {
            throw LicenseError.invalidResponse
        }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 15
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse,
              (200...299).contains(httpResponse.statusCode) else {
            throw LicenseError.invalidResponse
        }

        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw LicenseError.invalidResponse
        }
        return json
    }

    // MARK: - Validation

    /// T5: Check scan allowed — enforcement gate.
    func checkScanAllowed() async -> (canScan: Bool, state: LicenseState, result: LicenseValidationResult) {
        let result = await validateLicense()
        return (result.state.canScan(), result.state, result)
    }

    func validateLicense() async -> LicenseValidationResult {
        // Fast path: check cache
        if let cached = cachedResult() { return cached }

        guard let key = storedLicenseKey else {
            return checkTrialState()
        }

        // Slow path: contact licensing service
        do {
            let fp = getOrCreateDeviceFingerprint()
            let json = try await apiPost(
                path: "/api/v1/licenses/validate",
                body: [
                    "license_key": key,
                    "device_fingerprint": fp
                ]
            )
            let result = LicenseValidationResult(
                state: parseState(json["state"] as? String ?? "invalid"),
                daysRemaining: json["days_remaining"] as? Int ?? 0,
                productTier: json["product_tier"] as? String,
                message: json["message"] as? String ?? ""
            )
            setCachedResult(result)
            return result
        } catch {
            // Fall back to stale cache or trial
            return checkTrialState()
        }
    }

    // MARK: - Activation

    /// T6: Activate a license key.
    func activateLicense(licenseKey: String) async -> ActivationResult {
        let fp = getOrCreateDeviceFingerprint()

        do {
            let json = try await apiPost(
                path: "/api/v1/licenses/activate",
                body: [
                    "license_key": licenseKey,
                    "device_fingerprint": fp
                ]
            )

            let result = ActivationResult(
                success: json["success"] as? Bool ?? false,
                licenseKey: json["license_key"] as? String ?? licenseKey,
                productTier: json["product_tier"] as? String ?? "",
                state: parseState(json["state"] as? String ?? "invalid"),
                daysRemaining: json["days_remaining"] as? Int ?? 0,
                message: json["message"] as? String ?? ""
            )

            if result.success {
                storedLicenseKey = licenseKey
                setCachedResult(LicenseValidationResult(
                    state: result.state,
                    daysRemaining: result.daysRemaining,
                    productTier: result.productTier,
                    message: result.message
                ))
            }

            return result
        } catch {
            return ActivationResult(
                success: false,
                licenseKey: licenseKey,
                productTier: "",
                state: .invalid,
                daysRemaining: 0,
                message: error.localizedDescription
            )
        }
    }

    // MARK: - Regeneration

    /// T7: Regenerate a lost license key.
    func regenerateLicense(email: String) async -> RegenerateResult {
        do {
            let json = try await apiPost(
                path: "/api/v1/licenses/regenerate",
                body: ["email": email]
            )

            let result = RegenerateResult(
                success: json["success"] as? Bool ?? false,
                newLicenseKey: json["new_license_key"] as? String,
                message: json["message"] as? String ?? ""
            )

            if result.success, let newKey = result.newLicenseKey {
                storedLicenseKey = newKey
                clearCache()
            }

            return result
        } catch {
            return RegenerateResult(
                success: false,
                newLicenseKey: nil,
                message: error.localizedDescription
            )
        }
    }

    // MARK: - Helpers

    private func parseState(_ raw: String) -> LicenseState {
        LicenseState(rawValue: raw) ?? .invalid
    }
}
