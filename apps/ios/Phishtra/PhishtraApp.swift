//
//  PhishtraApp.swift
//  Phishtra
//

import SwiftUI

@main
struct PhishtraApp: App {
    // S18-T1: Scaffold iOS app with tab-based navigation
    var body: some Scene {
        WindowGroup {
            TabView {
                ScannerGateView {
                    ScannerView()
                }
                .tabItem {
                    Label("Scanner", systemImage: "shield.checkerboard")
                }

                HistoryView()
                    .tabItem {
                        Label("History", systemImage: "clock.fill")
                    }

                SettingsView()
                    .tabItem {
                        Label("Settings", systemImage: "gearshape.fill")
                    }
            }
            .tint(.orange)
        }
    }
}
