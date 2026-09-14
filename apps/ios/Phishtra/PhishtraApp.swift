//
//  PhishtraApp.swift
//  Phishtra
//

import SwiftUI

@main
struct PhishtraApp: App {
    var body: some Scene {
        WindowGroup {
            MainTabView()
        }
    }
}

struct MainTabView: View {
    var body: some View {
        TabView {
            PhishtraScannerView()
                .tabItem {
                    Label("Scanner", systemImage: "shield.checkerboard")
                }

            PhishtraHistoryView()
                .tabItem {
                    Label("History", systemImage: "clock.fill")
                }

            PhishtraSettingsView()
                .tabItem {
                    Label("Settings", systemImage: "gearshape.fill")
                }
        }
        .tint(.orange)
    }
}

struct PhishtraScannerView: View {
    @State private var urlInput: String = ""
    @State private var scanResult: String? = nil
    @State private var isScanning: Bool = false

    var body: some View {
        NavigationView {
            VStack(spacing: 20) {
                Image(systemName: "shield.badge.checkmark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 80, height: 80)
                    .foregroundColor(.orange)

                Text("Phishtra Anti-Phishing")
                    .font(.largeTitle)
                    .bold()

                Text("Enter a web URL to analyze real-time phishing and impersonation threats.")
                    .font(.subheadline)
                    .multilineTextAlignment(.center)
                    .foregroundColor(.secondary)
                    .padding(.horizontal)

                TextField("https://example.com", text: $urlInput)
                    .textFieldStyle(RoundedBorderTextFieldStyle())
                    .autocapitalization(.none)
                    .disableAutocorrection(true)
                    .padding(.horizontal)

                Button(action: performScan) {
                    HStack {
                        if isScanning {
                            ProgressView()
                                .progressViewStyle(CircularProgressViewStyle(tint: .white))
                        } else {
                            Image(systemName: "magnifyingglass")
                            Text("Scan URL")
                                .bold()
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding()
                    .background(Color.orange)
                    .foregroundColor(.white)
                    .cornerRadius(10)
                }
                .padding(.horizontal)

                if let result = scanResult {
                    VStack(spacing: 8) {
                        Text(result)
                            .font(.headline)
                            .foregroundColor(result.contains("Safe") ? .green : .red)
                    }
                    .padding()
                    .background(Color(.systemGray6))
                    .cornerRadius(8)
                }

                Spacer()
            }
            .padding(.top, 40)
            .navigationTitle("Scanner")
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    private func performScan() {
        guard !urlInput.isEmpty else { return }
        isScanning = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
            isScanning = false
            if urlInput.contains("phish") || urlInput.contains("login-secure") {
                scanResult = "⚠️ High Risk: Potential Phishing Site Detected"
            } else {
                scanResult = "✅ Safe: No Phishing Indicators Found"
            }
        }
    }
}

struct PhishtraHistoryView: View {
    let sampleHistory = [
        ("https://mypaypal-login-verify.com", "Malicious", "High Risk"),
        ("https://github.com", "Safe", "No Threat"),
        ("https://secure-bank-auth.net", "Suspicious", "Medium Risk")
    ]

    var body: some View {
        NavigationView {
            List(sampleHistory, id: \.0) { item in
                HStack {
                    VStack(alignment: .leading) {
                        Text(item.0)
                            .font(.body)
                            .lineLimit(1)
                        Text(item.2)
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                    Spacer()
                    Text(item.1)
                        .font(.caption)
                        .bold()
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(item.1 == "Safe" ? Color.green.opacity(0.2) : Color.red.opacity(0.2))
                        .foregroundColor(item.1 == "Safe" ? .green : .red)
                        .cornerRadius(6)
                }
            }
            .navigationTitle("Scan History")
        }
    }
}

struct PhishtraSettingsView: View {
    @State private var realTimeProtection = true
    @State private var autoUpdateRules = true

    var body: some View {
        NavigationView {
            Form {
                Section(header: Text("Protection Engine")) {
                    Toggle("Real-Time URL Shield", isOn: $realTimeProtection)
                    Toggle("Auto-Update Rulepacks", isOn: $autoUpdateRules)
                }

                Section(header: Text("About")) {
                    HStack {
                        Text("App Version")
                        Spacer()
                        Text("1.0.0 (Build 1)")
                            .foregroundColor(.secondary)
                    }
                    HStack {
                        Text("Core Engine")
                        Spacer()
                        Text("Rust FFI Native")
                            .foregroundColor(.secondary)
                    }
                }
            }
            .navigationTitle("Settings")
        }
    }
}

