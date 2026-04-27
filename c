{
  "$schema": "https://json-schema.org/draft-07/schema#",
  "title": "PhishGuard AI Signed Update Manifest",
  "description": "Schema for signed update pack manifests used by the pg-update crate. Every pack distributed to clients must include this manifest with a valid Ed25519 signature.",
  "type": "object",
  "required": [
    "manifest_version",
    "pack_type",
    "author",
    "created_at",
    "compatibility",
    "min_core_version",
    "checksums",
    "signature"
  ],
  "properties": {
    "manifest_version": {
      "description": "Schema version of this manifest format.",
      "type": "string",
      "pattern": "^\\d+\\.\\d+\\.\\d+$",
      "examples": ["1.0.0"]
    },
    "pack_type": {
      "description": "The type of content this pack carries.",
      "type": "string",
      "enum": ["rule", "model", "policy", "localization"]
    },
    "author": {
      "description": "Human-readable name of the author or organisation that created this pack.",
      "type": "string",
      "minLength": 1,
      "examples": ["PhishGuard Security Team"]
    },
    "created_at": {
      "description": "ISO-8601 timestamp of when this manifest was created.",
      "type": "string",
      "format": "date-time",
      "examples": ["2026-04-27T12:00:00Z"]
    },
    "compatibility": {
      "description": "App version compatibility range for this pack.",
      "type": "object",
      "required": ["min_app_version", "min_core_version"],
      "properties": {
        "min_app_version": {
          "description": "Minimum app version that can consume this pack (inclusive).",
          "type": "string",
          "pattern": "^\\d+\\.\\d+\\.\\d+$",
          "examples": ["1.0.0"]
        },
        "max_app_version": {
          "description": "Maximum app version that can consume this pack (inclusive). Omitted means no upper bound.",
          "type": "string",
          "pattern": "^\\d+\\.\\d+\\.\\d+$",
          "examples": ["2.0.0"]
        },
        "min_core_version": {
          "description": "Minimum core engine semver required to load this pack.",
          "type": "string",
          "pattern": "^\\d+\\.\\d+\\.\\d+$",
          "examples": ["1.0.0"]
        }
      },
      "additionalProperties": false
    },
    "min_core_version": {
      "description": "The minimum core engine semver required (duplicated from compatibility for top-level visibility).",
      "type": "string",
      "pattern": "^\\d+\\.\\d+\\.\\d+$",
      "examples": ["1.0.0"]
    },
    "checksums": {
      "description": "SHA-256 checksums for all resources included in this pack.",
      "type": "array",
      "items": {
        "type": "object",
        "required": ["path", "sha256"],
        "properties": {
          "path": {
            "description": "Relative file path of the resource within the pack.",
            "type": "string",
            "examples": ["rules.json", "model.onnx", "policy.json"]
          },
          "sha256": {
            "description": "Hex-encoded SHA-256 hash of the resource file content.",
            "type": "string",
            "pattern": "^[a-f0-9]{64}$",
            "examples": ["e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"]
          }
        },
        "additionalProperties": false
      },
      "minItems": 0
    },
    "signature": {
      "description": "Ed25519 signature of the canonical JSON manifest (hex-encoded, 128 hex chars = 64 bytes).",
      "type": "string",
      "pattern": "^[a-f0-9]{128}$",
      "examples": ["a1b2c3d4..."]
    },
    "signing_key_id": {
      "description": "Optional identifier of the signing key used (for key rotation tracking).",
      "type": "string",
      "examples": ["key-2026-04"]
    },
    "provenance": {
      "description": "Optional metadata about how this pack was built and reviewed.",
      "type": "object",
      "properties": {
        "source_repo": {
          "description": "URL or path to the source repository that produced this pack.",
          "type": "string",
          "examples": ["https://github.com/phishguard/rules"]
        },
        "build_commit": {
          "description": "Git commit hash at which this pack was built.",
          "type": "string",
          "examples": ["abc123def456"]
        },
        "reviewer": {
          "description": "Name or identifier of the reviewer who approved this pack.",
          "type": "string",
          "examples": ["security-team-lead"]
        }
      },
      "additionalProperties": false
    }
  },
  "additionalProperties": false
}
