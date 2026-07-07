//
//  HistoryView.swift
//  Phishtra
//

import SwiftUI

struct HistoryItem: Identifiable {
    let id = UUID()
    let url: String
    let riskLevel: String
    let timestamp: Date
}

struct HistoryView: View {
    @State private var history: [HistoryItem] = [
        HistoryItem(url: "https://example.com/safe", riskLevel: "Low", timestamp: Date()),
        HistoryItem(url: "https://secure-login.bad.com", riskLevel: "High", timestamp: Date().addingTimeInterval(-3600))
    ]

    var body: some View {
        NavigationStack {
            List {
                ForEach(history) { item in
                    HStack {
                        Image(systemName: item.riskLevel == "High" ? "exclamationmark.triangle.fill" : "checkmark.shield.fill")
                            .foregroundColor(item.riskLevel == "High" ? .red : .green)
                        
                        VStack(alignment: .leading) {
                            Text(item.url)
                                .font(.body)
                                .lineLimit(1)
                                .truncationMode(.tail)
                            Text(item.timestamp, style: .time)
                                .font(.caption)
                                .foregroundColor(.secondary)
                        }
                    }
                }
                .onDelete(perform: deleteItems)
            }
            .navigationTitle("Scan History")
            .refreshable {
                // Reload history
            }
            .overlay {
                if history.isEmpty {
                    VStack(spacing: 16) {
                        Image(systemName: "clock.badge.exclamationmark")
                            .font(.system(size: 48))
                            .foregroundColor(.gray)
                        Text("No recent scans")
                            .font(.headline)
                            .foregroundColor(.secondary)
                    }
                }
            }
        }
    }

    private func deleteItems(at offsets: IndexSet) {
        history.remove(atOffsets: offsets)
    }
}

#Preview {
    HistoryView()
}
