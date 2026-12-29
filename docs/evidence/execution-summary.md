# Rollback and release immutability

This is source rollback guidance, not evidence of a Windows install, macOS
build/install, published release, or production rollback.

The previous release tag and assets stay immutable. Do not move, replace,
delete, or reuse them while preparing a candidate or recovering from a failed
deployment.

## Frozen source rollback

- Preserve the last accepted source commit as a frozen candidate; do not retag it.
- Restore that exact frozen commit in a new branch or isolated worktree,
  preserving its commit and tree identity.
- Rebuild and validate restored source before any deployment decision. A source
  rollback does not roll back an already-deployed production system.
- The desktop updater offers only newer versions; it does not downgrade an
  installed app. Reinstalling an older build is a separate operator decision
  with its own evidence, not an automatic updater path.
- For Cloud, follow `cloud/README.md`: apply migrations in filename order and
  perform the documented operator reconciliation for purchases created before
  migration `0002`. Never rewrite prior migration files.
- Release publication, asset changes, public-site changes, installed acceptance
  and production rollback remain separately authorized actions. None is claimed
  by this note.