#!/bin/bash
# build_xcframework.sh
# S18-T2: Builds the pg-core Rust crate into an XCFramework for iOS

set -e

# Require macOS and cargo-xcframework
if [[ "$OSTYPE" != "darwin"* ]]; then
    echo "Error: iOS XCFramework builds require macOS."
    exit 1
fi

if ! command -v cargo-xcframework &> /dev/null; then
    echo "cargo-xcframework could not be found. Please install it with:"
    echo "cargo install cargo-xcframework"
    exit 1
fi

cd "$(dirname "$0")/../crates/pg-core"

echo "Building pg-core iOS XCFramework..."
# Build for both simulator and iOS devices
cargo xcframework --lib --target aarch64-apple-ios --target x86_64-apple-ios --target aarch64-apple-ios-sim

# Copy the generated XCFramework to the iOS app directory
mkdir -p ../../apps/ios/Phishtra/Frameworks
cp -r target/xcframework/pg_core.xcframework ../../apps/ios/Phishtra/Frameworks/

echo "Build complete. XCFramework copied to apps/ios/Phishtra/Frameworks/"
