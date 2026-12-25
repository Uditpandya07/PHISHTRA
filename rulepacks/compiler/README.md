# Rule Pack Compiler

Compiler source and scripts will live here. The compiler will convert reviewed source rules into compact local packs.

## Signing key

`build-rulepacks.py` signs with the Ed25519 private key in `PHISHTRA_SIGNING_KEY_HEX` and stops if it is missing or malformed. Generate the key once, store it in a secret manager and never commit it:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

The compiler prints the matching public key. Clients verify packs against that value, for example `PACK_PUBLIC_KEY_HEX` when building the browser extension.

For a local test build, pass `--dev-key`. That key is public, so never ship a pack signed with it.

Run the tests with `pytest rulepacks/compiler`.

