//
//  SettingsView.swift
//  Phishtra
//

import SwiftUI

struct SettingsView: View {
    @State private var protectionEnabled = true
    @State private var notificationsEnabled = true
    @State private var defaultToQRScanner = false
    @State private var showClearHistoryAlert = false

    var body: some View {
        NavigationStack {
            Form {
                Section(header: Text("Protection")) {
                    Toggle("Enable Phishtra", isOn: $protectionEnabled)
                        .tint(.orange)
                    Toggle("Notification Scanner", isOn: $notificationsEnabled)
                        .tint(.orange)
                    Toggle("Default to QR Scanner", isOn: $defaultToQRScanner)
                        .tint(.orange)
                }
                
                Section {
                    Button(role: .destructive, action: {
                        showClearHistoryAlert = true
                    }) {
                        Text("Clear Scan History")
                    }
                    .alert("Clear History", isPresented: $showClearHistoryAlert) {
                        Button("Cancel", role: .cancel) { }
                        Button("Clear", role: .destructive) {
                            // Clear history logic
                        }
                    } message: {
                        Text("Are you sure you want to delete all local scan history? This action cannot be undone.")
                    }
                }
                
                Section(header: Text("About")) {
                    HStack {
                        Text("Version")
                        Spacer()
                        Text("1.0.0 Beta")
                            .foregroundColor(.secondary)
                    }
                    HStack {
                        Text("Engine")
                        Spacer()
                        Text("Rust pg-core")
                            .foregroundColor(.secondary)
                    }
                }
            }
            .navigationTitle("Settings")
        }
    }
}

#Preview {
    SettingsView()
}
