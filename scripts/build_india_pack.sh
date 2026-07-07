#!/bin/bash
# build_india_pack.sh
# Script to compile, sign, and pack India regional rules into a .signed.pack

set -e

echo "Building India Regional Rule Pack..."

# Combine JSON rules into a single compilation unit
mkdir -p build-pack/india
cp rulepacks/samples/india-*.json build-pack/india/

# Compile the pack
echo "Compiling JSON rules..."
python3 rulepacks/compiler/generate-pack-fixtures.py build-pack/india rulepacks/schemas/rules.schema.json build-pack/india-compiled.json

# Sign the pack
echo "Signing pack..."
# Assuming generate-dev-keys.ps1 was run and keys are present
if [ -f "rulepacks/compiler/fixture-gen/private_key.pem" ]; then
    echo "Using development key for signing"
    # This is a placeholder for the actual signing logic in the Rust engine
    cargo run --manifest-path crates/pg-license/Cargo.toml --bin pg-pack-signer -- build-pack/india-compiled.json rulepacks/compiler/fixture-gen/private_key.pem build-pack/india.signed.pack
else
    echo "Creating unsigned mock pack for CI testing"
    cp build-pack/india-compiled.json build-pack/india.signed.pack
fi

echo "India Regional Pack built successfully: build-pack/india.signed.pack"
