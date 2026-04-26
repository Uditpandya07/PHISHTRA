# Branching and Release

## Branching Model

- `main` is the stable integration branch.
- Feature work should happen on short-lived branches.
- Branch names should be descriptive, for example `s0-engineering-standards` or `s1-url-parser`.

## Pull Requests

Pull requests should be small enough to review carefully.

Every pull request must include:

- Summary.
- Linked sprint task or requirement.
- Test evidence.
- Privacy impact.
- Security impact.
- Dependency impact.

Use the repository pull request template. Do not remove the privacy, security, test, or dependency checklists.

## Issue Templates

Use the issue templates for:

- Bug reports.
- Feature requests.
- Planned sprint tasks.
- Security or privacy review requests.

## Versioning

Before the first release, version `0.x.y` is expected.

Recommended meaning:

- `0.x.0`: milestone or sprint-level release candidate.
- `0.x.y`: fixes or small changes inside a milestone.

Pack formats must carry their own schema and compatibility versions.

## Release Gates

Release candidates require:

- Tests passing.
- Golden corpus checks passing.
- License scan clean.
- No critical dependency CVEs.
- No production telemetry dependencies.
- No production URL upload paths.
- Signed pack verification passing.
- Platform permission claims reviewed.

## Artifacts

Expected future artifacts:

- Browser extension package.
- Android package.
- Desktop installer.
- iOS build.
- Signed rule/model/policy/localization packs.
- Release notes.
- Third-party notices.
