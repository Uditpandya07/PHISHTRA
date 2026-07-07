# Screen Reader Test Plan

To ensure Phishtra is fully accessible to visually impaired users, all interfaces must be fully navigable and comprehensible using native screen readers.

## Supported Screen Readers
- **Android**: TalkBack
- **iOS**: VoiceOver
- **Desktop/Web**: NVDA (Windows) / VoiceOver (macOS)

## Acceptance Criteria
- **Focus Order**: Elements must receive focus in a logical, linear order (top-to-bottom, left-to-right).
- **Content Descriptions**: All icons (e.g., the animated shield) must have content descriptions or `aria-labels` describing their meaning (e.g., "Dangerous risk shield").
- **State Announcements**: Toggles in the Settings view must announce their current state ("Enabled" or "Disabled").
- **Override Flow Navigation**: The critical "Continue Anyway" override flow on high-risk pages must be fully navigable via screen reader gestures without getting trapped in a focus loop.
- **Action Context**: Buttons must clearly state what they do (e.g., "Go Back to previous app" rather than just "Go Back").
