# Support and Feedback Workflow

This document outlines how beta testers and users can get help, report bugs, and escalate security issues.

## 1. Beta FAQ
**Q: What data does Phishtra collect about me?**
A: None. Phishtra is built on an offline-first architecture. All URLs are evaluated directly on your device. We do not track your browsing history or send data to cloud servers.

**Q: How do I get the latest phishing rules?**
A: Phishtra periodically checks for signed updates to its regional intelligence packs. These updates only download new detection rules and never upload data.

**Q: How can I bypass a blocked page if I know it is safe?**
A: You can click the "Continue Anyway" button. This override will be logged locally on your device for your reference. You can wipe this local history at any time from the Settings tab.

## 2. Bug Reports
If you encounter a bug or a false positive, please submit an issue on our GitHub repository.
Use the `bug_report.md` issue template which guides you on how to attach privacy-preserving local logs.

## 3. Security Escalation Path
For critical security or privacy vulnerabilities, do **not** open a public issue.
Instead, email `phishtra.security@gmail.com`.
The incident will be routed to the Core Security Team, acknowledged within 24 hours, and patched in an out-of-band release if necessary.
