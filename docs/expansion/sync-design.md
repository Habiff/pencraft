# Optional encrypted multi-device sync: design

Status: **design only.** No sync code, server endpoint, key management or
prototype exists in this candidate. The current local workspace
(`desktop/src/renderer/lib/workspace.ts`, key `pencraft.write.workspace.v1`) and
settings stay on one device.

## Goals and non-goals

Goals:

- Optional, user-chosen sync of local documents and selected settings between
  devices the user owns.
- End-to-end encryption: the sync provider cannot read documents, titles, tags,
  snapshots or settings.
- No account or server required for the core app or for offline checks.
- Clear recovery, device revocation, export and delete controls.
- Local-first behaviour: every device keeps a complete local copy and works
  offline.

Non-goals for a first version:

- Real-time collaborative editing (two people typing in one document at once).
- Sharing documents with other people, links or public publishing.
- Syncing API keys, OAuth tokens, the extension bridge token or Cloud session
  tokens. Secrets stay device-local unless a separate, explicit sealed-secret
  design is approved later.
- Automatic upload by default. Sync is off until the user sets it up.

## What can sync

| Item | First version | Notes |
| --- | --- | --- |
| Documents (title, tags, content, timestamps) | Yes, opt-in per workspace/library or all documents | The active content is the user's text; encrypted as a whole |
| Snapshot history | Optional, default off or limited | Snapshots duplicate text; syncing them increases size. Let the user choose count or exclude |
| Writing log / provenance ledger | Optional, default off | Counts and events, no document text today; still sensitive |
| Settings: dictionary, style guide, voice profile, snippets, adaptive entries | Optional, selected groups | Personal dictionary and style guide are useful across devices; voice sample is text and should be clearly included |
| Cloud/AI credentials and tokens | Never in v1 | Keep in OS keystore per device |
| Extension bridge token, device IDs, sync keys | Never | Sync keys may be wrapped for recovery, never uploaded in plaintext |

## Threat model

| Threat | Mitigation | Residual risk |
| --- | --- | --- |
| Compromised or curious sync server/storage operator | Client-side encryption (AEAD) before upload; server stores opaque blobs and minimal metadata | Metadata (account, device IDs, blob sizes, timestamps, change frequency) is visible; pad sizes if needed |
| Network attacker | TLS plus end-to-end AEAD; server responses authenticated by content keys | None for confidentiality if keys stay secret; traffic analysis remains |
| Lost or stolen device | Device revocation (server blocks token; other devices rotate the content key); local device lock/OS keystore | Already-synced plaintext on the lost device is exposed if the device is unlocked |
| Stolen recovery key | Recovery key grants full read access | Document it like a password; store in a password manager; show last-used device list |
| Weak passphrase | High-cost KDF (Argon2id) with salt and clear strength feedback; allow random key instead | Passphrase guessing remains possible offline |
| Malicious server replay or rollback | Per-device sequence numbers, signed/authenticated change headers, vector clocks, detect stale epoch | Server can still withhold updates (availability attack); show "last synced" and warn on stale state |
| Server rollback to old keys after revoke | Key version/epoch in authenticated envelopes; devices refuse envelopes from revoked key epochs | Compromised device with old keys could still decrypt old data it already has |
| Sync of secrets by mistake | Allowlist of synced types; never include credentials/tokens; tests assert exclusion | Users could paste secrets into a document; sync cannot prevent that |
| Supply-chain or server code compromise | Minimise server scope (store/download blobs only), signed releases, no server-side decryption code | Server auth still gates availability |

End-to-end encryption does not protect data on a compromised device or protect
against a user who shares their own recovery key. It is not a compliance
certification (no SOC 2, ISO 27001 or similar exists).

## Architecture options

### Option A: user-owned folder sync (recommended first)

- The user picks a folder already synced by iCloud Drive, OneDrive, Dropbox,
  Google Drive, Syncthing, a NAS or git (encrypted files only). Pencraft
  writes encrypted container files there; the sync provider never sees
  plaintext.
- No Pencraft server, no account, no hosting cost, works offline. The desktop
  main process reads/writes the chosen folder.
- Limits: conflict handling is harder (file-level conflicts), the provider
  controls availability and versioning, mobile access is not available, and
  some providers do not sync hidden/locked files reliably. Pencraft must write
  atomically (temp file + rename) and detect provider conflict copies.
- This fits the privacy promise and is the lowest-risk prototype.

### Option B: Pencraft sync service (later, optional)

- A small service (for example Cloudflare Worker + D1 + object storage) stores
  only opaque encrypted envelopes keyed by random IDs, plus account/device
  auth metadata.
- Auth can reuse GitHub sign-in (existing Cloud flow) or another OIDC provider;
  auth is for storage authorisation and quota only. No document decryption on
  the server.
- Needed for easy pairing, push-style change feeds and large histories; costs
  money and creates a new trust surface. Must stay optional and separate from
  the MIT core.

### Option C: local-network peer sync (research only)

- Devices on the same network exchange encrypted changes directly. Good for
  privacy, poor for devices that are rarely on the same network. Defer.

Recommendation: prototype Option A with a clean sync engine abstraction so
Option B can reuse the same envelope format, conflict logic and tests.

## Data format and conflict handling

- **Envelope:** version byte, random object ID, key epoch, nonce, AEAD
  ciphertext, and authenticated associated data (object type, version, device
  ID, sequence). Use a well-reviewed library (for example libsodium/`sodium-
  native` in Electron main, or WebCrypto with AES-256-GCM if the library is
  too heavy; decide after review). Never invent a cipher.
- **Object model:**
  - Document object per document with `id`, `updatedAt`, `deviceId`,
    `sequence`, encrypted payload (`title`, `tags`, `content`).
  - Immutable snapshot blobs keyed by ciphertext hash, referenced from the
    document change.
  - Tombstones for deletes with a retention window (for example 30 days),
    encrypted content removed and keys rotated for deleted data where
    possible.
  - Settings objects per setting group.
- **Change log:** each device appends signed/authenticated change records to a
  per-device log; a small encrypted head file lists device sequences and key
  epoch (vector clock). Merge = fetch missing records per device sequence.
- **Text conflicts:** do not silently last-writer-wins. For the first version:
  1. If only one device changed a document since the last common version,
     apply it.
  2. If two devices changed disjoint line ranges, attempt a deterministic
     3-way merge against the common ancestor.
  3. If changes overlap, keep both: save the remote version as a named
     snapshot ("Conflict copy from <device> <time>") and keep the local text;
     show a clear banner and let the user compare/restore. No data is dropped
     silently.
- **Snapshots and tombstones:** snapshots are immutable; restore creates a new
  document version referencing a snapshot.
- **Atomic writes:** always write temp + fsync/rename; recover from partial
  files; keep the local copy authoritative until sync acknowledges.
- **Size limits:** cap document size (workspace already caps 100,000 chars per
  edit) and blob size; visibly warn on quota. No hidden truncation.

## Key management

- **Master key:** random 256-bit generated on the first device (or derived
  from a strong passphrase with Argon2id). Never sent to the server.
- **Key hierarchy:** master → per-purpose keys (document content, metadata,
  setting groups) with HKDF and key epochs for rotation.
- **Device enrollment:** new device shows a QR code or short-code flow from an
  existing device; the master key is transferred inside an authenticated
  ECDH channel (X25519) with a short authentication string compared on both
  screens. Alternatively, the user enters the recovery key.
- **Recovery key:** 24-word or base32 human-readable random key plus optional
  passphrase-wrapped copy. Test restoring on a clean profile before upload.
- **Device list and revoke:** each device has an ID and key pair; revoking
  removes its server token (Option B) or marks its log as untrusted (Option A)
  and rotates keys for future changes. Old data on other devices stays
  readable by the revoked device unless content is re-encrypted and old blobs
  are deleted (crypto-shredding). State this limit clearly.
- **Export:** plaintext JSON/ZIP backup (existing workspace backup) plus an
  encrypted archive; deletion from sync storage is explicit and verified.
- **No key escrow:** if every device and the recovery key are lost, the data
  cannot be recovered. Say so during setup.

## Lifecycle and UX

1. **Enable:** Settings → Sync → "Sync with an encrypted folder" (Option A).
   Pick folder, set/confirm recovery key, choose what to sync (documents on by
   default; snapshots/settings off or explicit). Show exactly what leaves the
   device.
2. **Status:** last successful sync, pending changes, folder path, conflicts,
   errors and a pause switch. No sync when paused.
3. **Conflicts:** banner on the document with compare/keep choices; never
   silently overwrite.
4. **New device:** restore from folder or recovery key; verify decryption with
   a short phrase; import may take a moment.
5. **Lost device:** revoke in the device list, rotate keys, review last sync
   time.
6. **Turn off / delete:** delete remote encrypted files (folder or server
   copy), keep or delete local data, rotate/forget keys. Confirm clearly.
7. **Uninstall:** local data remains unless the user removes it; sync files in
   the chosen folder remain until deleted.

## Interaction with the current workspace

- Keep `pencraft.write.workspace.v1` as the local source of truth. The sync
  engine reads/writes through the workspace API; it does not replace
  localStorage with a remote-first store.
- Add stable document IDs (already present in the workspace schema) and a
  per-document version/device sequence. The existing `.broken` backup and
  migration path stay intact.
- Enabling sync must not rewrite the existing legacy draft or backup files.
  Turning sync off must leave local documents unchanged.
- Plaintext export/import in the workspace stays plaintext by explicit user
  action; synced files are always encrypted envelopes.

## Staged prototype plan

| Stage | Scope | Tests / proof | Gate |
| --- | --- | --- | --- |
| 0. Spec and crypto module | Envelope format, key derivation, AEAD helpers, in-memory sync engine pure functions | Known-answer tests, tamper/replay/rollback tests, property tests for merge/conflicts; independent review | Design reviewed; crypto library chosen with maintenance evidence |
| 1. Folder transport (Option A) | Electron main: choose folder, atomic encrypted write/read, locking, conflict-copy detection; Settings/UI; recovery-key flow | Two Electron profiles on one Linux machine with a shared folder; offline edits on both; conflict cases; crash/power-loss simulation; revoke; export/delete | 2-device prototype works; no plaintext in the folder; recovery succeeds from clean profile |
| 2. Real devices | Two Windows/macOS machines; provider conflict behaviour (OneDrive/Dropbox/iCloud) | Real sync-provider tests with synthetic docs; large doc caps; error recovery | Provider edge cases documented; usable without help in 5-user task test |
| 3. Optional service (Option B) | Opaque blob service, GitHub OIDC auth, device list, quota, change feed | Isolated test environment, no production; auth/session/abuse tests; egress checks | Only if folder sync proves demand and users need push/accounts |

No server, deployment or credential is needed for stages 0–2. Stage 3 needs
owner approval for hosting, auth scopes, privacy terms and costs.

## Open questions

- Should settings (dictionary, style rules, adaptive entries) sync by default
  when documents sync, or only by explicit choice?
- Should snapshot history sync, and for how long?
- Which transport goes first for real users: folder, or a Pencraft service?
- Recovery model: recovery key only, or passphrase-wrapped key with KDF
  parameters to choose?
- What is the deletion policy when a device is revoked but other copies exist?
