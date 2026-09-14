// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "Phishtra",
    platforms: [
        .iOS(.v16),
        .macOS(.v13)
    ],
    products: [
        .library(
            name: "PhishtraCore",
            targets: ["PhishtraCore"]
        ),
        .library(
            name: "PhishtraExtensions",
            targets: ["PhishtraExtensions"]
        )
    ],
    dependencies: [],
    targets: [
        .target(
            name: "pg_ffi",
            path: "Phishtra/Bridging",
            publicHeadersPath: "."
        ),
        .target(
            name: "PhishtraCore",
            dependencies: ["pg_ffi"],
            path: "Phishtra/Services"
        ),
        .target(
            name: "PhishtraExtensions",
            dependencies: ["PhishtraCore"],
            path: "MessageFilterExtension"
        )
    ]
)
