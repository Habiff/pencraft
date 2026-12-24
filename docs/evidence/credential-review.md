# P5 credential and provider review

Date: 2026-12-24. Private candidate tree on `candidate/2.2.0` (baseline
`463ddd7`, merge of `main` `287478c` and v2.1.3 `7902362`). Linux sandbox.
Installed Windows/macOS keychain behavior was **not** tested.

## Verdict

- New API keys, OAuth tokens and the Cloud session token are written only through `safeStorage` (`enc:` prefix). If secure storage is unavailable the write throws; nothing is saved in plaintext.
- Legacy base64 (`b64:`) secrets were previously decoded forever and never upgraded. A one-time, atomic, fail-closed migration now upgrades the three secret fields in `settings.json` when secure storage is available. If the keychain is locked or encryption fails, the file is left byte-for-byte unchanged.
- No secret values are logged by the migration, the Cloud client or the reviewed provider paths. Cloud error logging was tightened in the same change (see [cloud-test-evidence.md](cloud-test-evidence.md)).

## Source map

| Location | Role |
| --- | --- |
| `desktop/electron/main.ts:177-200` | `makeCrypto()`: `canEncrypt()` exposes `safeStorage.isEncryptionAvailable()`; `encrypt()` throws when unavailable and returns `enc:<base64>`; `decrypt()` refuses `enc:` values when storage is locked and keeps a read-only legacy `b64:` fallback. |
| `desktop/electron/main.ts:549-563` | Before `new Store(...)`, calls `migrateLegacySecrets(<userData>/settings.json, crypto)`; logs only counts or a generic warning. Boot continues regardless. |
| `desktop/electron/main.ts:2462` | Cloud sign-in fails closed when secure storage is unavailable. |
| `desktop/electron/main.ts:2448-2466` | Cloud session token is stored in the encrypted custom-provider slot for `<origin>/v1`; switching to Cloud refuses if a different stored endpoint/key exists; account calls require the saved endpoint to match. |
| `desktop/electron/credential-migration.ts:39-155` | `isLegacySecret`, strict `decodeLegacySecret`, atomic write (`openSync` 0600 + `writeSync` + `fsyncSync` + `renameSync`), and `migrateLegacySecrets`. Only `custom.apiKeyEnc`, `account.accessTokenEnc`, `account.refreshTokenEnc` are touched. |
| `desktop/electron/engine/store.ts:471-499, 525-563` | Store encrypts/decrypts custom keys and account tokens through the `KeyCrypto` interface; decrypt failures return an empty key (store fails closed at use). `store.ts` belongs to another lane and was reviewed, not changed. |
| `desktop/electron/cloud.ts:5-62` | Cloud client: strict HTTPS origin, PKCE verifier/challenge, polls `/auth/session`, validates account JSON, opens Checkout only for `https://checkout.stripe.com` URLs. No logging. |
| `desktop/electron/engine/ai-auth.ts` | GitHub device flow + Copilot token, Claude and ChatGPT OAuth PKCE, refresh (`refreshAccountTokens`, L526), error detail helper (`readErrorDetail`, L116). No `console.*` calls; provider error text is trimmed to 180 chars for UI messages, not logs. |
| `desktop/electron/engine/llm.ts` | Provider requests send the chosen key/token only in the `Authorization` (or `x-api-key`) header; error details are trimmed for UI messages; no `console.*` calls. |
| `desktop/electron/extension-bridge.ts:27, 78, 174-207, 249-290` | Read-only review: loopback-only server, per-install token compared with `timingSafeEqual`, 128 KiB max message/fragment, single active client (new connection drops the old one). The token travels in the WebSocket query string (`ws://127.0.0.1:<port>/ws?token=…`). |
| `desktop/electron/engine/store.ts:290-360` | Read-only review: corrupt `settings.json` is renamed to `.broken` and a fresh file is created; temp+rename save pattern. |

## Migration behavior

1. Reads `settings.json` only if it exists. Missing, unreadable, non-JSON, null, array or scalar content returns `unreadable` and rewrites nothing.
2. Finds string values starting with `b64:` in exactly `custom.apiKeyEnc`, `account.accessTokenEnc` and `account.refreshTokenEnc`. Other fields that happen to start with `b64:` are untouched.
3. Each value is decoded strictly (base64 alphabet, length, canonical re-encode, non-empty UTF-8). Malformed values are counted as `skipped` and left as-is; valid siblings still migrate.
4. If no valid legacy values are found: `none` (or `skipped` for malformed only). No encryption call.
5. If `cipher.canEncrypt()` is false or throws: `skipped`, no rewrite.
6. All values are encrypted in memory first. If any encryption fails or returns the input unchanged, `error` is returned and the file is untouched (no partial migration, no temp file).
7. Encrypted values replace the legacy ones, then the whole JSON is written to `settings.json.migrate.tmp` with mode `0600`, flushed with `fsyncSync`, and atomically renamed over `settings.json`. Any write/rename error removes the temp file and leaves the original in place.
8. The result contains only `status`, `migrated` and `skipped`. No value, prefix or hash of a secret is returned or logged. On success `main.ts` logs only `Upgraded N saved credential(s) to secure storage.`

`makeCrypto().decrypt()` still reads `b64:` as a fallback so a user with a locked keychain can keep working; the next successful startup with an available keychain migrates the file. New secrets can never be written as `b64:` because `encrypt()` only produces `enc:` or throws.

## Test evidence

Command (from `desktop/`):

```sh
npx esbuild scripts/check-credentials.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-credentials.mjs
node scripts/.check-credentials.mjs
# 12 passed, 0 failed
```

Covered cases: strict legacy decode (valid, empty, bad alphabet, bad length, over-padded, wrapped prefix); missing file; non-legacy data untouched without re-encryption; mixed legacy+encrypted upgrade of all three fields with owner-only mode, no temp file, no plaintext/b64 left in secret fields, preserved unrelated fields, second run is a no-op; keychain unavailable and `canEncrypt` throwing both leave bytes identical; malformed entries skipped while valid ones migrate; malformed-only returns `skipped`; encryption failure partway leaves no partial write; an unwrapped cipher result fails closed; corrupt JSON / array / null / string / empty file are reported `unreadable` and unchanged; migration result and logs contain no canary or secret.

On the same tree: `cd desktop && npm run typecheck` and `npm run build` both
exit 0. Cloud logging tests (`tests/security/cloud-logging.test.mjs`, 3 pass)
and the desktop Cloud client checks (5 pass) are listed in
[tests/security/README.md](../../tests/security/README.md).

## Gaps and recommendations (outside this lane's files)

1. **Store-level endpoint binding (defense in depth).** `Store.saveCustom()` in `store.ts` keeps a previously stored key when the caller passes `useStoredKey: true`, regardless of endpoint. Every current caller in `main.ts` (`ai:save-custom`, `ai:test-custom`, `cloud:account`) checks that the endpoint matches, and tests could not find a bypass in those handlers. Still, checking the endpoint inside `Store.saveCustom()` would make the guarantee local. Not changed here because `store.ts` belongs to the adaptive-intelligence lane.
2. **Extension bridge token in the query string.** The local bridge authenticates with `timingSafeEqual` and binds to `127.0.0.1`, with a 128 KiB frame cap. The token is visible in the WebSocket URL (browser network tools, any local process inspecting loopback metadata). Moving it to a header or `Sec-WebSocket-Protocol` value would remove that exposure but needs a coordinated extension and bridge protocol change. Source review only; not changed here.
3. **Provider error text in UI.** `ai-auth.ts` and `llm.ts` trim provider error details to 180/200 chars and show them to the user. They do not write logs. Provider messages are external text; if a provider echoes request data in an error, that text can appear in the app's error UI. Low risk; consider allow-listed messages for OAuth failures later.
4. **Keychain behavior per OS.** Windows DPAPI and macOS Keychain are the shipped targets. Electron's `safeStorage` on Linux (where `basic_text` may be reported available without a real keyring) was not tested and is not a shipped platform. The sandbox has no keychain-backed Electron run; installed-app verification is open.
5. **Pre-existing legacy residue.** Migration overwrites `settings.json` atomically, but old copies on backups, filesystem snapshots or freed disk blocks are outside application control. Users who never reopen the app on a keychain-capable desktop keep the fallback; the fallback should be removed in a later release after a migration period.
6. **OAuth scope/endpoints.** `ai-auth.ts` uses public CLI client IDs for Copilot/Claude/ChatGPT; README already notes these are not formally documented for third-party apps. No live sign-in, token refresh, revoke or wrong-account test was run here (no real credentials or external communication).
7. **Main-process Cloud sign-in compare.** `cloud:account` compares `JSON.stringify(store.getCustomSecret())` before/after sign-in to detect a settings change during the network wait. It stays in memory and is not logged, but a change-detection token/version would avoid serialising secrets at all. Cosmetic/hardening suggestion for the owning lane.

## Not verified

- Real Windows DPAPI / macOS Keychain encrypt, decrypt, locked-keychain and migration runs (no Windows/macOS host here).
- Real GitHub Copilot, Claude or ChatGPT sign-in, refresh, revoke, wrong-account, cancel.
- Real Cloud sign-in with a deployed Worker (mocked only; see cloud evidence).
- Installed desktop UI behavior (Electron window not launched in this sandbox).
