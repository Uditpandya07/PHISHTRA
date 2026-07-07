//
//  ScanResultView.swift
//  Phishtra
//

import SwiftUI

struct ScanResult: Codable {
    let url: String
    let is_malicious: Bool
    let threat_level: String
    let risk_score: Int
    let signals: [String]
}

struct ScanResultView: View {
    let result: ScanResult

    var body: some View {
        VStack(spacing: 16) {
            HStack(spacing: 12) {
                Image(systemName: result.is_malicious ? "exclamationmark.triangle.fill" : "checkmark.shield.fill")
                    .font(.system(size: 32))
                    .foregroundColor(result.is_malicious ? .red : .green)
                
                VStack(alignment: .leading) {
                    Text(result.threat_level.uppercased())
                        .font(.headline)
                        .foregroundColor(result.is_malicious ? .red : .green)
                    Text("Risk Score: \(result.risk_score)/100")
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                }
                Spacer()
            }
            .padding(.bottom, 8)

            if !result.signals.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Matched Signals:")
                        .font(.caption.weight(.bold))
                        .foregroundColor(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    
                    ForEach(result.signals, id: \.self) { signal in
                        HStack {
                            Image(systemName: "circle.fill")
                                .font(.system(size: 6))
                                .foregroundColor(.orange)
                            Text(signal)
                                .font(.footnote)
                        }
                    }
                }
            }
        }
        .padding()
        .background(Color(white: 0.15))
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(result.is_malicious ? Color.red.opacity(0.3) : Color.green.opacity(0.3), lineWidth: 1)
        )
    }
}
