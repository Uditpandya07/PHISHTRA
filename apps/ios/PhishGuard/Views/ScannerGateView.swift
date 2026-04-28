//
//  ScannerGateView.swift
//  PhishGuard
//
//  S6_75-T5: Wraps the scanner behind a license enforcement gate.
//  If the user is unlicensed, shows a locked state with activation CTA.
//  If within trial or licensed, shows the actual scanner content.
//

import SwiftUI

/// Wraps scanner content behind a license gate.
/// Shows a locked overlay if the user has no active license or trial.
struct ScannerGateView<Content: View>: View {

    @StateObject private var viewModel = LicenseViewModel()
    @ViewBuilder let content: Content

    var body: some View {
        Group {
            if viewModel.isLoading {
                VStack(spacing: 12) {
                    ProgressView()
                        .scaleEffect(1.5)
                    Text("Checking license…")
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                }
            } else if viewModel.canScan {
                // Scanner content with badge and warning banner
                VStack(spacing: 0) {
                    // T8: License badge at the top
                    HStack {
                        Spacer()
                        if let result = viewModel.validationResult {
                            LicenseBadge(
                                state: viewModel.state,
                                daysRemaining: result.daysRemaining
                            )
                        }
                    }
                    .padding(.horizontal)
                    .padding(.top, 4)

                    // T8: Warning banner for expired / nearing-expiry
                    if let result = viewModel.validationResult {
                        LicenseWarningBanner(
                            state: viewModel.state,
                            daysRemaining: result.daysRemaining,
                            onActivate: { viewModel.showingSheet = .activation },
                            onBuy: { viewModel.buyLicense() }
                        )
                    }

                    content
                }
            } else {
                // T5: Locked state
                LicenseLockedView(viewModel: viewModel)
            }
        }
        .task { await viewModel.checkScanAllowed() }
    }
}

/// Full-screen locked overlay shown when the user has no valid license or trial.
struct LicenseLockedView: View {
    @ObservedObject var viewModel: LicenseViewModel

    var body: some View {
        VStack(spacing: 20) {
            Spacer()

            Image(systemName: "lock.shield")
                .font(.system(size: 64))
                .foregroundColor(.orange)

            Text("Scanner Locked")
                .font(.title2.bold())

            if let result = viewModel.validationResult {
                Text(result.message)
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
            }

            VStack(spacing: 12) {
                // T6: Activate button
                Button("Activate License") {
                    viewModel.showingSheet = .activation
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)

                // T6: Buy button
                Button("Buy License") {
                    viewModel.buyLicense()
                }
                .buttonStyle(.bordered)
                .controlSize(.large)

                // T7: Regenerate link
                Button("Lost your license key?") {
                    viewModel.showingSheet = .regeneration
                }
                .buttonStyle(.borderless)
                .font(.footnote)
            }
            .padding(.horizontal, 32)

            if let error = viewModel.errorMessage {
                Text(error)
                    .font(.caption)
                    .foregroundColor(.red)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal)
            }

            Spacer()
        }
        .sheet(item: $viewModel.showingSheet) { sheet in
            switch sheet {
            case .activation:
                ActivationView(viewModel: viewModel)
            case .regeneration:
                RegenerationView(viewModel: viewModel)
            }
        }
    }
}

#Preview {
    ScannerGateView {
        Text("Scanner content here")
    }
}
