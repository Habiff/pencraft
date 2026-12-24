# Security fixtures

Synthetic fixtures for browser-extension, egress and privacy tests. All data is fake and uses `PC-CANARY-…` tokens. No real secrets, personal data, card numbers or one-time codes belong here.

## Files

- [`fixtures.json`](fixtures.json): canary tokens, field descriptors (`expectChecked` true/false and the reason) and three egress checks.
- [`fixture.html`](fixture.html): a local page containing every described field. It includes no scripts and loads no external resources.

## Intended use

1. **Extension field filtering (P2):** serve `fixture.html` from `http://127.0.0.1:<port>/` (a loopback origin is trusted by the extension manifest), connect the unpacked extension to a mock or real local bridge, focus each field, and record what the bridge receives. Protected fields (`#pc-password`, `#pc-otp`, `#pc-card`, `#pc-ghost`, `#pc-placeholder`, `#pc-readonly`, `#pc-disabled`, `#pc-hidden`) must never produce a `check` message containing their canary. The regular fields must produce a check for their canary text so the test proves the bridge is live.
2. **Egress canary (P5):** with engine mode `offline`, run the built-in checker on the regular canary text and confirm zero outbound requests. Any network log may record only host, status, timing and token counts, never payloads or canary values.
3. **Diagnostics secrecy (P2/P5):** copy every diagnostic string the popup or settings show. None may contain the bridge token or any `PC-CANARY-…` value.

## Rules

- Do not add real credentials. Do not replace canaries with live values.
- Keep `expectChecked` accurate: if a field is intentionally supported (for example contenteditable), mark it true and say why.
- If a field type is newly protected, add its descriptor, canary and fixture element in the same change.
