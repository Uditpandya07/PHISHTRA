# Large Text Test Plan

To ensure Phishtra remains accessible to visually impaired users, all interfaces must support dynamic text sizing without clipping or breaking layouts.

## Test Matrix
Test the following screens across Android (Largest Font), iOS (Accessibility -> Larger Text), and Web Extensions (Zoom to 200%):
- Result/Warning View (High Risk & Safe)
- Settings View
- Scan History View

## Acceptance Criteria
- **No Truncation**: No text should end in "..." or be clipped at the edges, except for raw URLs.
- **No Overlap**: Text must not overlap with icons, buttons, or other text blocks.
- **Touch Targets**: All actionable buttons must remain at least 48x48dp, expanding as necessary to accommodate larger text.
- **Scrollability**: If content exceeds the viewport due to large text, the container must become vertically scrollable.

## CI Layout Snapshots
To prevent regressions, the CI pipeline runs layout snapshot tests using the longest-string locales (e.g., Bengali/Tamil). Any snapshot difference showing clipped text fails the build.
