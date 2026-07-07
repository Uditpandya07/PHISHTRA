//
//  ResultView.swift
//  Phishtra
//

import SwiftUI

struct ResultView: View {
    let result: ScanResult
    @Environment(\.dismiss) var dismiss
    @State private var showOverrideAlert = false

    var isHighRisk: Bool {
        return result.is_malicious || result.risk_score >= 70
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Color("Background").ignoresSafeArea()
                    .background(Color(white: 0.05))

                VStack(spacing: 24) {
                    
                    // Animated Shield Icon
                    Image(systemName: isHighRisk ? "shield.lefthalf.filled.trianglebadge.exclamationmark" : "shield.checkerboard")
                        .font(.system(size: 80))
                        .foregroundColor(isHighRisk ? .red : .green)
                        .symbolEffect(.bounce.up, options: .repeating)
                        .padding(.top, 40)
                    
                    Text(isHighRisk ? "High Risk Detected" : "Safe Link")
                        .font(.title.weight(.bold))
                        .foregroundColor(isHighRisk ? .red : .green)

                    Text(result.url)
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                        .padding(.horizontal)

                    // Explanation Card
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Risk Score: \(result.risk_score)/100")
                            .font(.headline)
                        
                        Text("Signals Detected:")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(.secondary)

                        ForEach(result.signals, id: \.self) { signal in
                            HStack {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundColor(.red)
                                Text(signal)
                                    .font(.footnote)
                            }
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(.ultraThinMaterial)
                    .cornerRadius(16)
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(isHighRisk ? Color.red.opacity(0.3) : Color.green.opacity(0.3), lineWidth: 1)
                    )
                    .padding(.horizontal)
                    
                    Spacer()

                    // Action Buttons
                    VStack(spacing: 16) {
                        Button("Go Back (Recommended)") {
                            dismiss()
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.orange)
                        .controlSize(.large)
                        .frame(maxWidth: .infinity)
                        
                        if isHighRisk {
                            Button("Continue Anyway") {
                                showOverrideAlert = true
                            }
                            .buttonStyle(.borderless)
                            .foregroundColor(.red)
                            .alert("Are you sure?", isPresented: $showOverrideAlert) {
                                Button("Cancel", role: .cancel) { }
                                Button("Continue", role: .destructive) {
                                    // Handle override
                                    dismiss()
                                }
                            } message: {
                                Text("This site is highly likely to be malicious. Continuing may compromise your data.")
                            }
                        }
                        
                        HStack {
                            Button("Allow Domain") {
                                // Add to allowlist
                            }
                            .buttonStyle(.bordered)
                            
                            Button("Block Domain") {
                                // Add to blocklist
                            }
                            .buttonStyle(.bordered)
                            .tint(.red)
                        }
                    }
                    .padding()
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") {
                        dismiss()
                    }
                }
            }
        }
    }
}

#Preview {
    ResultView(result: ScanResult(
        url: "https://secure-login-update.example.com",
        is_malicious: true,
        threat_level: "High",
        risk_score: 95,
        signals: ["Domain spoofing detected", "Recently registered domain"]
    ))
}
