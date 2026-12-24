# Deploy Pencraft Teams

Build the Teams edition with `PENCRAFT_TEAMS_PUBLIC_KEY` set to the PEM-encoded Ed25519 **public** key. Keep the matching private key in the owner's signing system. Build the normal desktop bundle from `desktop/`, then run `npx electron-builder --win msi --x64 --publish never` on the Windows build host with the standard Windows sidecar and language assets available. The installer is `desktop/release/Pencraft-Teams-<version>-x64.msi`.

## Silent installation

Use Intune's system install context or a computer-assigned GPO package. Use your MSI's actual filename in these commands.

```powershell
msiexec.exe /i "Pencraft-Teams-2.1.0-x64.msi" /qn /norestart
msiexec.exe /x "Pencraft-Teams-2.1.0-x64.msi" /qn /norestart
```

## Managed settings

On Windows, use the 64-bit `HKLM\SOFTWARE\Policies\Pencraft` registry key. On macOS, deploy a device-scope configuration profile for the `com.pencraft.desktop` preference domain. Pencraft reads `/Library/Managed Preferences/com.pencraft.desktop.plist`. Restart Pencraft after applying policy changes.

| Setting | Windows type | macOS type | Value |
| --- | --- | --- | --- |
| `TeamsLicense` | `REG_SZ` | String | Organization's signed key. A machine key takes precedence over manual activation. |
| `AiProvider` | `REG_SZ` | String | `offline` for built-in checks, `light` for local Light AI, `custom` for a configured custom provider, or `account` for a signed-in provider. Install the Light AI model before locking to `light`. |
| `TelemetryFree` | `REG_DWORD` | Boolean | `1` or `true` prevents collection of new local writing activity counters. `0` or `false` permits them. Configure `AiProvider` separately to control where AI requests go. |
| `StyleGuideUrl` | `REG_SZ` | String | Absolute local path or HTTPS URL to the team's JSON guide. A managed guide takes precedence over a user-supplied guide. |
| `DisableUpdater` | `REG_DWORD` | Boolean | `1` or `true` disables the in-app updater. Use this when IT distributes upgrades. |

## Offline activation and shared guide

Issue a signed key to an organization through `licenses@habiff.si`. The format is `<base64url(payload)>.<base64url(signature)>`, with the 64-byte Ed25519 signature made over the raw UTF-8 JSON payload. The payload fields are `organization` (name string), `seats` (positive integer), and `expiresAt` (UTC ISO 8601 timestamp). Paste the key in Settings or deploy it as `TeamsLicense`. The desktop verifies it locally and applies Teams features until expiration. The seat count is license metadata for IT deployment.

Supply a guide through policy or the manual activation form. The guide loads at app startup and manual activation. HTTPS endpoints must serve the file directly, and guides are limited to 256 KiB. The checker flags terms and literal phrases, and accepts dictionary words during spell checking.

```json
{
  "dictionary": ["Habiff"],
  "bannedTerms": ["synergize"],
  "preferredTerms": [{ "from": "client", "to": "customer" }],
  "brandVoiceRules": [{ "from": "please be advised", "to": "here's what to know", "note": "Use direct, conversational language." }]
}
```
