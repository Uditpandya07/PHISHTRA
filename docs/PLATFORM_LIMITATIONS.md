# Platform Limitations

This document summarizes product limits that must be reflected in engineering and user-facing copy.

## Browser

- Browser extensions can inspect browser navigations and page links where extension permissions allow.
- Manifest V3 limits some blocking behavior and rule capacity.
- Browser extensions cannot inspect links inside unrelated native apps.

## Android

- Notification scanning requires explicit notification access permission.
- The app cannot universally intercept every click inside every app without invasive approaches.
- Accessibility-based interception is out of scope for V1 unless separately approved.
- Local VPN/DNS can block domains but cannot inspect full HTTPS paths without decryption.

## iOS

- Apps cannot read private WhatsApp, Telegram, Signal, or iMessage content.
- SMS/MMS filtering is limited by Apple's frameworks and sender/app conditions.
- Safari protection is limited to Safari extension/content blocker capabilities.
- Network Extension features may require entitlements and App Store approval.

## Desktop

- Full URL visibility is strongest inside browsers through extension integration.
- Arbitrary app HTTPS inspection would require TLS interception, which is out of scope for V1.
- Clipboard scanning must be explicit opt-in.

