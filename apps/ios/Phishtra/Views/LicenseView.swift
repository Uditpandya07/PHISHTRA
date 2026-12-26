//
//  LicenseView.swift
//  Phishtra
//
//  S6_75-T5, T6, T7, T8: License enforcement gate, activation screen,
//  regeneration flow, and license state badge for iOS.
//

import SwiftUI

// MARK: - Constants

/// Threshold in days below which we show a nearing-expiry warning banner.
private let expiryWarningThresholdDays = 7

// MARK: - License Badge

/// T8: A small badge displaying the current license state.
struct LicenseBadge: View {
    let state: LicenseState
    let daysRemaining: Int

    var backgroundColor: Color {
        switch state {
        case .licensed: return .green
        case .trialActive: return .blue
        case .unlicensed, .trialExpired, .expired: return .orange
        case .invalid: return .red
        }
    }

    var body: some View {
        HStack(spacing: 4) {
            Text(state.displayLabel())
                .font(.caption2.bold())
                .foregroundColor(.white)

            if state == .trialActive || state == .licensed {
                Text("\(daysRemaining)d")
                    .font(.caption2)
                    .foregroundColor(.white.opacity(0.8))
                    .padding(.horizontal, 4)
                    .background(Color.white.opacity(0.2))
                    .cornerRadius(4)
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(backgroundColor)
        .cornerRadius(12)
    }
}

// MARK: - License Warning Banner

/// T8: Warning banner displayed when the license is expired or nearing expiry.
///
/// Three cases:
/// 1. Expired / Trial expired -> prominent red/orange banner with action CTA
/// 2. Invalid -> red banner prompting user to check their key
/// 3. Nearing expiry (<= 7 days) -> subtle amber banner reminding user to renew
struct LicenseWarningBanner: View {
    let state: LicenseState
    let daysRemaining: Int
    var onActivate: (() -> Void)?
    var onBuy: (() -> Void)?

    var body: some View {
        // ── Case 1: Expired / Trial expired ──────────────────────────────
        if state == .trialExpired || state == .expired {
            let isTrial = state == .trialExpired
            HStack(spacing: 8) {
                Text(isTrial ? "\u{23F0}" : "\u{1F534}")
                    .font(.title3)

                Text(isTrial
                    ? "Your free trial has ended. Activate now."
                    : "Your license has expired. Renew now.")
                    .font(.caption)
                    .foregroundColor(Color(red: 0.6, green: 0.11, blue: 0.11))
                    .frame(maxWidth: .infinity, alignment: .leading)

                if isTrial, let onActivate {
                    Button("Activate", action: onActivate)
                        .font(.caption.bold())
                        .foregroundColor(Color(red: 0.6, green: 0.11, blue: 0.11))
                } else if !isTrial, let onBuy {
                    Button("Buy", action: onBuy)
                        .font(.caption.bold())
                        .foregroundColor(Color(red: 0.6, green: 0.11, blue: 0.11))
                }
            }
            .padding(12)
            .background(Color(red: 1.0, green: 0.95, blue: 0.95))
            .cornerRadius(8)
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            return
        }

        // ── Case 2: Invalid license ──────────────────────────────────────
        if state == .invalid {
            HStack(spacing: 8) {
                Text("\u{26A0}\u{FE0F}")
                    .font(.title3)

                Text("Your license key is invalid. Check your key or activate a new one.")
                    .font(.caption)
                    .foregroundColor(Color(red: 0.6, green: 0.11, blue: 0.11))
                    .frame(maxWidth: .infinity, alignment: .leading)

                if let onActivate {
                    Button("Activate", action: onActivate)
                        .font(.caption.bold())
                        .foregroundColor(Color(red: 0.6, green: 0.11, blue: 0.11))
                }
            }
            .padding(12)
            .background(Color(red: 1.0, green: 0.95, blue: 0.95))
            .cornerRadius(8)
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            return
        }

        // ── Case 3: Nearing expiry (<= 7 days) ───────────────────────────
        if (state == .trialActive || state == .licensed)
            && daysRemaining > 0 && daysRemaining <= expiryWarningThresholdDays {
            let isTrial = state == .trialActive
            HStack(spacing: 8) {
                Text(isTrial ? "\u{23F3}" : "\u{1F7E1}")
                    .font(.title3)

                Text(isTrial
                    ? "Your free trial ends in \(daysRemaining) day\(daysRemaining == 1 ? "" : "s"). Purchase to keep scanning."
                    : "Your license expires in \(daysRemaining) day\(daysRemaining == 1 ? "" : "s"). Renew to avoid interruption.")
                    .font(.caption)
                    .foregroundColor(Color(red: 0.57, green: 0.25, blue: 0.05))
                    .frame(maxWidth: .infinity, alignment: .leading)

                if let onBuy {
                    Button("Renew", action: onBuy)
                        .font(.caption.bold())
                        .foregroundColor(Color(red: 0.57, green: 0.25, blue: 0.05))
                }
            }
            .padding(12)
            .background(Color(red: 1.0, green: 0.98, blue: 0.92))
            .cornerRadius(8)
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            return
        }

        // ── No banner needed ─────────────────────────────────────────────
        EmptyView()
    }
}

// MARK: - License View Model

@MainActor
final class LicenseViewModel: ObservableObject {

    @Published var isLoading = true
    @Published var canScan = false
    @Published var state: LicenseState = .unlicensed
    @Published var validationResult: LicenseValidationResult?
    @Published var errorMessage: String?
    @Published var showingSheet: LicenseSheet?

    private let service = LicenseService.shared

    enum LicenseSheet: Identifiable {
        case activation
        case regeneration
        var id: Self { self }
    }

    /// T5: Check if the user can scan (enforcement gate).
    func checkScanAllowed() async {
        isLoading = true
        errorMessage = nil
        let result = await service.checkScanAllowed()
        canScan = result.canScan
        state = result.state
        validationResult = result.result
        isLoading = false
    }

    /// T6: Activate a license key.
    func activateLicense(key: String) async {
        isLoading = true
        errorMessage = nil
        let result = await service.activateLicense(licenseKey: key)
        isLoading = false
        if result.success {
            canScan = result.state.canScan()
            state = result.state
            validationResult = LicenseValidationResult(
                state: result.state,
                daysRemaining: result.daysRemaining,
                productTier: result.productTier,
                message: result.message
            )
            showingSheet = nil
        } else {
            errorMessage = result.message
        }
    }

    /// T7: Regenerate a lost license key.
    func regenerateLicense(email: String) async {
        isLoading = true
        errorMessage = nil
        let result = await service.regenerateLicense(email: email)
        isLoading = false
        if result.success {
            showingSheet = nil
            await checkScanAllowed()
        } else {
            errorMessage = result.message
        }
    }

    /// T6: Open the pricing page. The website needs the "#": without it, the page is not found.
    func buyLicense() {
        guard let url = URL(string: "https://phishtra.amplify.app/#/pricing") else { return }
        #if os(iOS)
        UIApplication.shared.open(url)
        #endif
    }
}

// MARK: - License Overview

/// Main license status view shown in the settings or scanner screen.
/// Provides T5 gate info, T6 activation entry, T7 regeneration entry, T8 badge.
struct LicenseOverview: View {
    @StateObject private var viewModel = LicenseViewModel()

    var body: some View {
        Group {
            if viewModel.isLoading {
                HStack {
                    ProgressView()
                        .scaleEffect(0.8)
                    Text("Checking license…")
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                }
            } else {
                VStack(spacing: 8) {
                    // T8: License state badge row
                    HStack {
                        if let result = viewModel.validationResult {
                            LicenseBadge(
                                state: viewModel.state,
                                daysRemaining: result.daysRemaining
                            )
                        }
                        Spacer()
                    }

                    // T8: Warning banner for expired / nearing-expiry
                    if let result = viewModel.validationResult {
                        LicenseWarningBanner(
                            state: viewModel.state,
                            daysRemaining: result.daysRemaining,
                            onActivate: { viewModel.showingSheet = .activation },
                            onBuy: { viewModel.buyLicense() }
                        )
                    }

                    // Status message
                    if let result = viewModel.validationResult {
                        Text(result.message)
                            .font(.subheadline)
                            .foregroundColor(.secondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    // T5: Locked state — show activation CTA
                    if !viewModel.canScan {
                        HStack(spacing: 12) {
                            // T6: Activate button
                            Button("Activate License") {
                                viewModel.showingSheet = .activation
                            }
                            .buttonStyle(.borderedProminent)
                            .controlSize(.small)

                            Button("Buy License") {
                                viewModel.buyLicense()
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)

                            // T7: Regenerate link
                            Button("Lost Key?") {
                                viewModel.showingSheet = .regeneration
                            }
                            .buttonStyle(.borderless)
                            .controlSize(.small)
                        }
                    }

                    // Error message
                    if let error = viewModel.errorMessage {
                        Text(error)
                            .font(.caption)
                            .foregroundColor(.red)
                    }
                }
                .padding()
                .background(Color(.systemGray6))
                .cornerRadius(12)
            }
        }
        .sheet(item: $viewModel.showingSheet) { sheet in
            switch sheet {
            case .activation:
                ActivationView(viewModel: viewModel)
            case .regeneration:
                RegenerationView(viewModel: viewModel)
            }
        }
        .task { await viewModel.checkScanAllowed() }
    }
}

// MARK: - Activation Screen

/// T6: Screen for entering a license key to activate.
struct ActivationView: View {
    @ObservedObject var viewModel: LicenseViewModel
    @State private var licenseKey = ""

    var body: some View {
        NavigationStack {
            Form {
                Section(header: Text("Activate License")) {
                    TextField("License key", text: $licenseKey)
                        .autocapitalization(.none)
                        .disableAutocorrection(true)

                    Button("Activate") {
                        Task { await viewModel.activateLicense(key: licenseKey) }
                    }
                    .disabled(licenseKey.trimmingCharacters(in: .whitespaces).isEmpty || viewModel.isLoading)
                }
            }
            .navigationTitle("Activate")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { viewModel.showingSheet = nil }
                }
            }
            .overlay {
                if viewModel.isLoading { ProgressView() }
            }
        }
    }
}

// MARK: - Regeneration Screen

/// T7: Screen for regenerating a lost license key via email.
struct RegenerationView: View {
    @ObservedObject var viewModel: LicenseViewModel
    @State private var email = ""

    var body: some View {
        NavigationStack {
            Form {
                Section(
                    header: Text("Lost Your License Key?"),
                    footer: Text("Enter the email you used to purchase Phishtra. A new key will be issued.")
                ) {
                    TextField("Purchase email", text: $email)
                        .keyboardType(.emailAddress)
                        .autocapitalization(.none)
                        .disableAutocorrection(true)

                    Button("Regenerate Key") {
                        Task { await viewModel.regenerateLicense(email: email) }
                    }
                    .disabled(!email.contains("@") || viewModel.isLoading)
                }
            }
            .navigationTitle("Regenerate")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { viewModel.showingSheet = nil }
                }
            }
            .overlay {
                if viewModel.isLoading { ProgressView() }
            }
        }
    }
}

// MARK: - Preview

#Preview {
    VStack(spacing: 20) {
        LicenseBadge(state: .trialActive, daysRemaining: 12)
        LicenseBadge(state: .licensed, daysRemaining: 25)
        LicenseBadge(state: .trialExpired, daysRemaining: 0)
        LicenseBadge(state: .unlicensed, daysRemaining: 0)
        LicenseOverview()
    }
    .padding()
}
