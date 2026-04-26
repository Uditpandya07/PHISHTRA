# Threat Model

## Status

Placeholder for Sprint 0. Detailed threat modeling will expand as core parser, rule engine, update packs, browser integration, and mobile services are implemented.

## Initial Threats

- Brand impersonation.
- Typosquatting.
- Homograph and punycode deception.
- Credential collection pages.
- OTP/UPI/payment fraud.
- Malware and ransomware download links.
- Malicious shorteners and redirectors.
- Malicious or compromised update packs.
- Privacy leakage through diagnostics, telemetry, or logs.

## Initial Trust Boundaries

- User device.
- Local detection core.
- Platform app shell.
- Local storage.
- Signed update channel.
- Rule/model/policy pack compiler and signing process.

