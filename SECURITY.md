# Security policy

## Supported versions

Security fixes go into the latest published release. At this time that is **2.0.x**.

## Report a vulnerability privately

Please do **not** open a public issue for a security problem.

Use GitHub's private vulnerability reporting: open the [Security tab](https://github.com/Habiff/pencraft/security) and choose **Report a vulnerability**. Include:

- the affected version and your operating system (Windows or macOS);
- steps to reproduce, or a small proof of concept;
- what an attacker could do;
- any suggested fix.

You should get a first answer within a few days. There is no bug bounty program, and no payment is promised.

## Scope

In scope:

- the Electron app (window isolation, IPC channels, preload bridge, local data and key storage);
- the UI Automation sidecar (`pencraft-uia.exe`) and its stdin/stdout protocol;
- the extension bridge on `127.0.0.1` (token check, WebSocket handling, dictionary and check requests);
- the browser extension (Shadow DOM overlay, token storage, message handling, fix insertion);
- the built-in updater (release source checks, download host checks, SHA-256 verification, installer handoff);
- the installer and the packaging configuration.

Out of scope for this policy:

- text that you send to a third-party AI provider after you connect it yourself;
- model files or runtimes that you download yourself outside Pencraft's pinned Light AI download;
- issues that need an attacker to already control your computer account or browser profile.

## What Pencraft does to reduce risk

- Renderer windows run with `contextIsolation` on, `nodeIntegration` off and a narrow typed preload API.
- The extension bridge binds only to `127.0.0.1`, requires a per-install token and closes the live socket when the token is changed.
- API keys are encrypted with Electron `safeStorage` (Windows DPAPI, macOS Keychain) when available.
- The updater accepts downloads only from GitHub hosts, requires the release checksum asset and deletes the file if its SHA-256 does not match.
- No telemetry, no account and no Pencraft server exist.

## Payment and deployment credentials

Keep Stripe secret keys, webhook signing secrets, OAuth client secrets, session secrets and provider tokens in the deployment secret store. Use separate test and production credentials. Never place them in desktop builds, browser scripts, public environment variables, screenshots, issues or logs. Treat every client as untrusted. Verify webhook signatures against the raw request body and issue credits once per verified checkout using server-side amounts and account mappings.

If a credential is exposed, revoke or rotate it at the provider immediately. Review usage and webhook deliveries, replace the affected deployment binding, and verify the replacement. Removing the file from the latest commit does not invalidate a credential.
