# pg-rules — Compiled Rulepack Pattern Matcher

`pg-rules` executes zero-copy pattern matching against compiled binary rulepacks (`.bin` / `.pack`). It provides high-speed domain lookup, regular expression evaluation, and cryptographic rule signature verification.

---

## 🚀 Key Features

- **Zero-Copy Serialization**: Rulepacks are mmap-ed or deserialized using `bincode` for zero-allocation lookup speed.
- **Aho-Corasick & Hash Matchers**: Evaluates multi-pattern string sets in $O(n)$ time relative to input length.
- **Brand Dictionary Index**: Contains compressed representations of top global brand domains for instant homograph detection.

---

## 🧪 Rule Compilation Workflow

```bash
# Compile raw JSON rule definitions into optimized binary rulepack
# Needs PHISHTRA_SIGNING_KEY_HEX; for a local test build, add --dev-key instead
python rulepacks/compiler/build-rulepacks.py --input rulepacks/samples --output rulepacks/compiled/default.pack
```
