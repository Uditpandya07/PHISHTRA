//
//  ScannerView.swift
//  Phishtra
//

import SwiftUI

struct ScannerView: View {
    @State private var urlInput: String = ""
    @State private var isScanning = false
    @State private var scanResult: ScanResult? = nil
    @State private var errorMessage: String? = nil

    var body: some View {
        NavigationStack {
            ZStack {
                // Background
                Color("Background").ignoresSafeArea()
                    .background(Color(white: 0.05))

                VStack(spacing: 24) {
                    Text("Proactive Scanner")
                        .font(.largeTitle.weight(.bold))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.top)

                    // Input Card
                    VStack(spacing: 16) {
                        TextField("Enter URL to scan", text: $urlInput)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .disableAutocorrection(true)
                            .padding()
                            .background(Color(white: 0.15))
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(Color.white.opacity(0.1), lineWidth: 1)
                            )

                        Button(action: performScan) {
                            HStack {
                                if isScanning {
                                    ProgressView()
                                        .tint(.white)
                                } else {
                                    Image(systemName: "magnifyingglass")
                                    Text("Scan URL")
                                }
                            }
                            .frame(maxWidth: .infinity)
                            .padding()
                            .background(urlInput.isEmpty ? Color.gray : Color.orange)
                            .foregroundColor(.white)
                            .cornerRadius(12)
                            .shadow(color: .orange.opacity(0.3), radius: 8, y: 4)
                        }
                        .disabled(urlInput.isEmpty || isScanning)
                    }
                    .padding()
                    .background(.ultraThinMaterial)
                    .cornerRadius(16)
                    .shadow(color: .black.opacity(0.2), radius: 10, y: 5)

                    if let error = errorMessage {
                        Text(error)
                            .foregroundColor(.red)
                            .font(.subheadline)
                    }

                    if let result = scanResult {
                        ScanResultView(result: result)
                            .transition(.opacity.combined(with: .move(edge: .bottom)))
                    }

                    Spacer()
                }
                .padding()
            }
            .navigationBarHidden(true)
        }
    }

    private func performScan() {
        guard !urlInput.isEmpty, let url = URL(string: urlInput) else {
            errorMessage = "Please enter a valid URL."
            return
        }
        
        errorMessage = nil
        isScanning = true
        scanResult = nil

        // S18-T3: Call CoreScanner.scanUrl() on background thread
        Task {
            do {
                let result = try await CoreScanner.shared.scanUrl(url.absoluteString)
                await MainActor.run {
                    withAnimation(.spring(response: 0.4, dampingFraction: 0.7)) {
                        self.scanResult = result
                        self.isScanning = false
                    }
                }
            } catch {
                await MainActor.run {
                    self.errorMessage = "Scan failed: \(error.localizedDescription)"
                    self.isScanning = false
                }
            }
        }
    }
}

#Preview {
    ScannerView()
}
