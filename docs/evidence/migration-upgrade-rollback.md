# Migration, upgrade and rollback evidence (candidate 2.2.0)

Date: 2026-12-25. Branch: `candidate/2.2.0`. Source commit:
`e42f5f764c4d005b1bcba2d1b5a0e92fd94558f9` plus uncommitted work: the new files
under `tests/migration/` and the defect fixes in section 5 (hashes below). Environment: Linux sandbox, Node.js
**v24.22.1**, esbuild **0.28.2**, `node:sqlite` with SQLite **3.53.4**.
No Electron process, no Windows install, no keychain, no Cloudflare account and
no network were used.

Labels: **VERIFIED** = actually executed here and passed; **SYNTHETIC HARNESS**
= real product source code executed with test doubles (in-memory storage, fake
cipher, SQLite standing in for D1, mocked fetch); **SOURCE ONLY** = read in the
source, not executed; **NOT TESTED**; **BLOCKED** = needs hardware, accounts or
keys that this sandbox does not have.

## How to run

```sh
node tests/migration/run.mjs
```

The runner bundles the four TypeScript test files with the repo's esbuild into a
temp folder (no repo artifacts), runs each file with `node --test`, and prints a
summary. Individual files:

- `node --test tests/migration/cloud-migrations.test.mjs`
- `node --test tests/migration/installer-config.test.mjs`
- the other four are TypeScript and are run through `tests/migration/run.mjs`.

## Result

**6 of 6 files passed; 44 checks passed, 0 failed, 0 skipped.**

| File | Checks | Result | What it executes |
| --- | --- | --- | --- |
| `tests/migration/workspace-upgrade.test.ts` | 14 | **VERIFIED** (SYNTHETIC HARNESS) | Real `desktop/src/renderer/lib/workspace.ts` with an in-memory `StorageLike` |
| `tests/migration/settings-upgrade.test.ts` | 9 | **VERIFIED** (SYNTHETIC HARNESS) | Real `Store`, `migrateLegacySecrets`, `pause`/`writing` sanitizers and `catalog.ts`; fake cipher stands in for Electron `safeStorage`; real temp files |
| `tests/migration/updater-upgrade.test.ts` | 7 | **VERIFIED** (SYNTHETIC HARNESS) | Real `desktop/electron/updater.ts` with mocked GitHub fetch |
| `tests/migration/rollback-v213.test.ts` | 1 | **VERIFIED** (SYNTHETIC HARNESS) | Real v2.1.3 `Store` **extracted from git tag `v2.1.3`** and run against a 2.2.0 settings file |
| `tests/migration/cloud-migrations.test.mjs` | 8 | **VERIFIED** (SYNTHETIC HARNESS) | Real SQL migration files, real `cloud/worker.mjs` + `cloud/stripe.mjs`, and the real v2.1.3 Worker/stripe extracted from git tag with a local Stripe fetch stub |
| `tests/migration/installer-config.test.mjs` | 5 | **VERIFIED** (SOURCE ONLY assertions) | Reads `desktop/electron-builder.yml`, `main.ts`, `updater.ts`, `cloud/README.md`, v2.1.3 tag files |

## 1. Workspace draft migration (old single draft -> document library)

Source: `desktop/src/renderer/lib/workspace.ts`, `WriteTab.tsx`.

| Check | Result |
| --- | --- |
| v2.1.x `pencraft.write.draft.v1` becomes one document titled “My draft”, tag `migrated`, content exact (newlines, emoji), context key untouched, workspace saved under `pencraft.write.workspace.v1` | **VERIFIED** (synthetic storage) |
| The raw legacy draft key is kept unchanged as the rollback copy; a second load does not migrate again or duplicate the document | **VERIFIED** |
| Legacy draft longer than `MAX_STORED_CHARS` (1,000,000) is cut to 1,000,000 in the library while the **full** text stays in the legacy key; draft at exactly 1,000,000 migrates without loss | **VERIFIED** |
| Whitespace-only legacy draft is not migrated and stays untouched | **VERIFIED** |
| Corrupt workspace JSON: raw `.broken` backup kept, legacy draft recovered into a fresh library; a corrupt backup failure still opens a library and only reports a workspace write error | **VERIFIED** |
| Workspace JSON with an unknown future version (`version: 2`) or a partially invalid document list: raw `.broken` backup kept, only valid documents load, active id repaired | **VERIFIED** |
| Stored document of 150,000 chars (between the 100,000 editor limit and the 1,000,000 storage cap) loads intact | **VERIFIED** |
| Stored document over 1,000,000 chars: content is cut to 1,000,000 and the full raw workspace value is kept in the `.broken` backup (finding 1 fixed) | **VERIFIED** |
| Empty saved workspace (`docs: []`) plus a legacy draft key: no re-migration; a blank document opens, the saved workspace is rewritten with the blank document, and the old draft stays only in the legacy key (finding 2 fixed) | **VERIFIED** |
| Backup export/import round-trip keeps `migratedLegacy`/`migrationNote`; plain old draft text, future versions and >1,000,000-char documents are rejected; a 150,000-char document imports | **VERIFIED** |
| Editing in 2.2.0 writes the active text back to the legacy key (`writeLegacyDraftBackup`), so a v2.1.x downgrade still sees the last active document | **VERIFIED** (helper + call sites `WriteTab.tsx:244,252,326-519`) |
| Storage read failure opens an in-memory workspace and reports the error | **VERIFIED** |
| Delete-last in the UI creates a blank document (`WriteTab.tsx:397-400`), so the UI never saves a zero-document library | **SOURCE ONLY** (read; logic reproduced in test without React) |

### Findings — resolved in this pass

1. **FIXED (was LOW) — stored document over 1,000,000 chars was truncated with no `.broken` backup.**
   `loadWorkspace` now takes the raw `.broken` backup when any source document
   has `content.length > MAX_STORED_CHARS`, in addition to the existing
   dropped-document path. Test updated; the raw value stays at the workspace key
   as well, and the loaded document is still cut to 1,000,000 chars.
2. **FIXED (was LOW) — an empty saved workspace plus a kept legacy key re-migrated the legacy draft.**
   A valid saved workspace key is now authoritative even when it holds zero
   documents: `loadWorkspace` opens a blank document in a fresh library and does
   not copy `pencraft.write.draft.v1` again. The legacy key is left untouched.
   Test updated. Normal UI (100,000-char limit) and backup import (rejects
   > 1,000,000 chars) cannot produce the oversize case; only external storage
   edits can.

## 2. Settings upgrade and secret migration (v2.1.0, v2.1.3 -> 2.2.0)

Source: `desktop/electron/credential-migration.ts`, `engine/store.ts`,
`main.ts:170-215,571-605`, `pause.ts`, `shared/writing.ts`.

| Check | Result |
| --- | --- |
| v2.1.0-style `settings.json` with three `b64:` secrets (custom API key, account access and refresh tokens): `migrateLegacySecrets` returns `{status:'migrated', migrated:3}`, writes `enc:` values, leaves no plaintext canary, keeps every non-secret field, tightens file mode to `0600`; a second run is `none` | **VERIFIED** (fake cipher, real files) |
| v2.1.3-style file with `enc:` secrets: no migration write, file bytes identical, Store decrypts the API key | **VERIFIED** |
| Keychain unavailable (`safeStorage` locked): migration returns `skipped`, file bytes identical, legacy `b64:` secrets still read (read-only fallback in `makeCrypto`); after unlock the same file migrates | **VERIFIED** |
| Keychain locked at read: `enc:` secret returns empty but ciphertext stays on disk and returns after unlock | **VERIFIED** |
| Legacy `b64:` decode matches the read fallback: non-canonical base64 such as `b64:YWJj=` migrates to `enc:` (value `abc`), while empty (`b64:`) or non-alphabet values (`b64:!!!!`, `b64:!!!not-base64!!!`) are skipped and stay untouched; valid fields still migrate (finding 3 fixed) | **VERIFIED** |
| Store fills new 2.2.0 defaults: `adaptive {enabled:false, entries:[]}`, `pausedUntil {}`; old `pausedApps` is trimmed, lowercased and de-duplicated; old writing preferences, dictionary, history, insights, extension token and engine mode survive | **VERIFIED** |
| Unknown language ids are kept by `Store` and removed at startup by `main.ts:593-596` (`CATALOG_BY_ID`); `'xx-unknown'` is not in the real catalog, `en`/`de` are | **VERIFIED** (predicate from `main.ts` reproduced with the real catalog) |
| Invalid extension token (`not-a-valid-token`) is replaced by a 48-hex token; a valid 48-hex token is kept | **VERIFIED** |
| Corrupt `settings.json`: unchanged bytes kept at `settings.json.broken`, clean defaults saved, token regenerated | **VERIFIED** |
| 2.2.0 round-trip keeps adaptive entries and active timed pauses; an expired pause is dropped on load | **VERIFIED** |
| `engineMode: 'custom'` with no custom provider is kept by `Store.load` and corrected at startup by `main.ts:597-603` (and the settings IPC at `main.ts:2182`) | **SOURCE ONLY** for the `main.ts` correction; Store behavior verified |

### Findings — resolved in this pass

3. **FIXED (was INFO) — non-canonical `b64:` secret was skipped by migration but still decoded on read.**
   `decodeLegacySecret` now decodes with the same `Buffer.from(payload, 'base64')`
   call as the read fallback in `makeCrypto`, after a base64-alphabet check. A
   readable value such as `b64:YWJj=` is therefore upgraded to `enc:` and the two
   paths agree. Payloads with characters outside the base64 alphabet or that
   decode to no text are still skipped and left untouched, so malformed junk is
   not re-encrypted. Documented residual: for such junk, the read fallback still
   decodes whatever `Buffer.from` accepts, as before.
4. **FIXED (was LOW) — a second corrupt `settings.json` overwrote the first `.broken` copy.**
   `Store.load` now archives an existing `.broken` file to `.broken.1`,
   `.broken.2`, ... (next free slot) before renaming the newest corrupt file to
   `.broken`. Test covers three corrupt files in a row.

## 3. Cloud D1 migrations (0001 -> 0002) and rollback

Source: `cloud/migrations/0001_cloud.sql`, `0002_billing_reversals.sql`,
`cloud/stripe.mjs`, `cloud/worker.mjs`, `cloud/README.md`.

| Check | Result |
| --- | --- |
| Apply `0002` on a populated `0001` database (accounts, paid and unpaid purchases, settled and unsettled completions, session, login, rate limit): every existing row and balance is unchanged; `0001` triggers still work; `0002` adds 3 nullable columns, index `purchases_payment_intent` and trigger `purchase_reversed`; old rows have NULL in the new columns | **VERIFIED** (SQLite in memory, migrates via real SQL files) |
| `purchase_reversed` subtracts credits once on `reversed_at` NULL -> value when `paid_at` is set; extra writes, kind changes and NULL reset do nothing; setting `reversed_at` on an unpaid purchase writes the marker but subtracts nothing (finding 6 fixed) | **VERIFIED** |
| Re-running `0002` fails with `duplicate column name` and changes nothing; a half-applied transaction rolls back cleanly; applying `0002` with no `0001` fails with `no such table: purchases` | **VERIFIED** |
| New Worker + `0001`-only DB: checkout-session fulfillment returns a generic 500 (`Pencraft Cloud could not process the request`), no SQL text in logs, no credits granted, `paid_at` stays NULL | **VERIFIED** (SYNTHETIC HARNESS) |
| New Worker on migrated DB: signed `checkout.session.completed` stores the PaymentIntent, grants credits once; replay and async duplicate do not grant again; full refund reverses once; dispute after refund and repeated refund do nothing | **VERIFIED** (SYNTHETIC HARNESS) |
| Down migration (`DROP TRIGGER`, `DROP INDEX`, `DROP COLUMN` x3) restores the exact `0001` columns, keeps rows and balances, and `0002` can be applied again afterwards | **VERIFIED** (SQLite 3.53.4; D1 SQLite version may differ) |
| Real v2.1.3 Worker/stripe code (from git tag) runs against the migrated `0002` schema: checkout creates a purchase, signed webhook pays it once, `GET /v1/account` returns 500 credits; old code never writes the new columns | **VERIFIED** (SYNTHETIC HARNESS, Stripe fetch stub) |
| D1 itself, Wrangler migration tracking (`d1_migrations`), D1 time travel/backup | **NOT TESTED / BLOCKED** (no Cloudflare account; SQLite stands in for D1) |

### Findings — resolved in this pass

5. **FIXED (was LOW) — migration comment promised a backfill that the Worker does not do.**
   Chose the documentation fix: the `0002_billing_reversals.sql` header now says
   pre-0002 purchases keep a NULL payment intent, a later
   `checkout.session.completed` replay does not backfill it (fulfillment only
   matches `paid_at IS NULL`), and refunds/disputes for those purchases stay
   manual, matching `cloud/stripe.mjs` and `cloud/README.md`. The README also
   states that `0002` does not backfill pre-0002 purchases. Worker code is
   unchanged; a pre-0002 purchase still gets no automatic refund reversal.
6. **FIXED (was INFO) — `purchase_reversed` had no `paid_at` guard.**
   The `CREATE TRIGGER purchase_reversed` condition now includes
   `AND NEW.paid_at IS NOT NULL`, so an unpaid purchase never lowers the account
   balance. The migration text is otherwise unchanged (same columns, index and
   trigger name), so apply/rollback order and one-shot behavior stay the same.
   `tests/migration/cloud-migrations.test.mjs` now expects 0 change for an
   unpaid row (it previously expected -300).

### Cloud deploy/rollback order (from the tests)

1. Apply `0002_billing_reversals.sql` to D1 **before** deploying the 2.2.0
   Worker; a new Worker on a `0001`-only database fails fulfillment with a 500
   and grants nothing (Stripe retries; no credits are lost, but purchases stall
   until the migration lands).
2. Rolling back the Worker to v2.1.3 while keeping the `0002` schema is safe
   (verified with the real old Worker): new columns are nullable and ignored.
   PaymentIntent storage and automatic refunds stop until the new Worker
   returns.
3. Rolling back the schema is optional; if needed use the down SQL from
   `tests/migration/cloud-migrations.test.mjs` (`DOWN_0002`) inside a
   transaction after exporting purchases with reversal state. Dropping
   `reversed_at` discards the reversal marker while the credit subtraction
   stays in `accounts`.
4. The SQLite down migration ran on SQLite 3.53.4; Cloudflare D1 should be
   checked for `DROP COLUMN` support before using it. D1 backup/time travel was
   not tested.

## 4. Installer, app upgrade and rollback (source review + updater harness)

Source: `desktop/electron-builder.yml`, `desktop/electron/main.ts`,
`desktop/electron/updater.ts`, `desktop/package.json`, `package-lock.json`.

| Check | Result |
| --- | --- |
| Version `2.2.0` agrees in root `package.json`, `desktop/package.json` and both version fields of `desktop/package-lock.json`; Electron `45.8.2`, electron-builder `26.18.0` | **VERIFIED** (read) |
| NSIS is assisted (`oneClick: false`), per-user (`perMachine: false`), lets the user pick the folder, keeps shortcuts and data (`deleteAppDataOnUninstall: false`), runs the app after install, uses `Pencraft-Setup.exe`; `appId: com.pencraft.desktop` with no custom `guid` (electron-builder derives a stable upgrade identity); no custom NSIS include script; the compiled sidecar `pencraft-uia.exe` and `win-helper.ps1` are packed | **SOURCE ONLY** |
| User data is outside the install folder (`app.getPath('userData')` for `settings.json`, Store, languages, teams, bubble positions; renderer `localStorage` belongs to the Electron profile), so upgrades and uninstalls keep it | **SOURCE ONLY** (code read; no Electron run) |
| Updater check: 2.1.3 sees 2.2.0 as `available` with `Pencraft-Setup.exe` and `.sha256`; 2.2.0 sees 2.1.3 as `up-to-date` (no downgrade offered); missing installer, installer on a non-GitHub host, or a non-GitHub checksum URL are never auto-downloaded; macOS gets a manual release-page message | **VERIFIED** (mocked GitHub fetch) |
| Updater download: matching SHA-256 and size -> `ready` with the file on disk; checksum mismatch deletes the file and reports an error; `install()` refuses outside the installed Windows app | **VERIFIED** (mocked fetch, synthetic file) |
| Real v2.1.3 `Store` (from the tag) reads a 2.2.0 settings file: decrypts the `enc:` secret, keeps engine mode and dictionary, ignores the new fields, and its next save removes `adaptive` and `pausedUntil` from disk; re-upgrading to 2.2.0 keeps secret and dictionary but adaptive learning entries and timed pauses are gone (defaults return) | **VERIFIED** (real old Store code, fake cipher) |
| Real NSIS install, in-place upgrade from v2.1.0/v2.1.3 to 2.2.0, uninstall keeping data, shortcuts, registry identity, Windows code signing/notarization | **NOT TESTED / BLOCKED** (Linux sandbox, no Windows host, no signing keys) |
| Real Electron `safeStorage`/keychain, Electron `localStorage` migration, macOS update/install | **NOT TESTED / BLOCKED** |

### Desktop rollback notes (verified at code level)

- Installing v2.1.3 over 2.2.0 keeps `settings.json`, the workspace key and the
  legacy draft key in `userData`; the old app reads `pencraft.write.draft.v1`
  (kept current with the active document) and ignores `pencraft.write.workspace.v1`
  without deleting it, so upgrading again restores the full library.
- On rollback to v2.1.3, adaptive learning entries and timed pauses are dropped
  at the next old-app save; API keys and signed-in tokens (`enc:`) keep working
  on the same machine and keychain, and old `b64:` entries stay readable too.
- Because the updater never offers an older version, a rollback is a manual
  reinstall of the older `Pencraft-Setup.exe`. Back up the workspace first
  (Write tab → Backup all) if multiple documents must survive the downgrade.

## Files added by this lane

| File | SHA-256 |
| --- | --- |
| `tests/migration/workspace-upgrade.test.ts` | `0f636d572304ac09424044094cbbd3c0ff7e808c3cbab4098c8a11610e5a2ac0` |
| `tests/migration/settings-upgrade.test.ts` | `d52fa42dc4cd8591e079f9cfbf9c578abc806c87322d0e98b843abcd5a47c5c5` |
| `tests/migration/updater-upgrade.test.ts` | `ed84385f056a29167d6aa03f62ad70ba434bca31869c7add7d30148756200ca0` |
| `tests/migration/rollback-v213.test.ts` | `6a3cb21d65b8cc3f6aa18a631fddedf9e5d65a93a757be4ac9ebb3e002f45df8` |
| `tests/migration/cloud-migrations.test.mjs` | `8b0d8763ba32d4006aec1c26b063a44086d731d1c0cb90e5541cde8df7c451f5` |
| `tests/migration/installer-config.test.mjs` | `da7fc013af9d59bae6982fd5d71eca51e76f4602875755b040ffc63d918c58d8` |
| `tests/migration/run.mjs` | `09ab7083c3a790ba0459166b2b596348b4831f7a7606bbe1a4519cf391646c38` |
| `docs/evidence/migration-upgrade-rollback.md` | this file |

## 5. Defect fixes applied after the first lane report

Uncommitted source changes (branch `candidate/2.2.0`, on top of `e42f5f7`):

| File | SHA-256 | Fix |
| --- | --- | --- |
| `cloud/migrations/0002_billing_reversals.sql` | `565a25418f37689ea99845843aec64e3a4ecfcac06fbfa88235dee1e302b590b` | Comment now matches real pre-0002 behavior; trigger adds `NEW.paid_at IS NOT NULL` (findings 5, 6) |
| `desktop/src/renderer/lib/workspace.ts` | `03f954a69cb07d8186cf2425267c57046b49edcb141ac6fd5dbb905a4259edfd` | `.broken` backup on storage-cap truncation; no re-migration over a saved workspace key (findings 1, 2) |
| `desktop/electron/engine/store.ts` | `2a7f5c8b10f01200283b499e0715cf8d97011373bcf15a77a33ba223788cc3e7` | Keep older corrupt settings as `.broken.1`, `.broken.2`, ... (finding 4) |
| `desktop/electron/credential-migration.ts` | `b4ed8b5d05565efcb38a57b9d4a663bc3f8820ffaf4a48614e20e9b2444387bb` | Lenient `b64:` decode matches the read fallback; junk still skipped (finding 3) |
| `desktop/scripts/check-credentials.ts` | `42107ea24e5c92e130ee60d5ebae412ebd7227480e1ddfef29ac194c86d4302d` | Assertions for the new decode behavior |
| `cloud/README.md` | `27c70afee62dc65d0bff77f46cb1eed5150ed51ee09ef3205fef958d9dfc9516` | States no pre-0002 backfill and the trigger `paid_at` rule |

Verification after the fixes (Linux sandbox, same environment):

| Command | Result |
| --- | --- |
| `node tests/migration/run.mjs` | exit 0 — 6 of 6 files, 44 checks passed, 0 failed, 0 skipped |
| `node --test cloud/stripe.test.mjs cloud/worker.test.mjs` | exit 0 — 22 of 22 tests passed |
| `node tests/cloud-testmode/run.mjs` | exit 0 — 46 of 46 checks passed, 0 findings (F2 now a documented limit) |
| bundled `desktop/scripts/check-credentials.ts` | 12 passed, 0 failed |
| bundled `desktop/scripts/check-workspace.ts` | 133 passed, 0 failed |
| `cd desktop && npx tsc --noEmit` | exit 0 |

Findings 1–6 are fixed in source. Still not tested: real D1 application of the
edited `0002` (SQLite stands in), real Electron `localStorage`/`safeStorage`,
and real Windows/macOS install or upgrade. The edited `0002` is not idempotent
(same as before): re-running it still fails on duplicate columns.
