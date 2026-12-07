# Contributing

## Review bar

The same bar as the monorepo:

- **Tests.** Every plugin ships its compiler tests and a manifest test
  (`tests/manifest.test.ts`); every change to the validator ships a
  test in `scripts/validate-catalog.test.mjs`. CI runs the catalog
  validator and the validator tests on every PR.
- **No secrets.** Never commit tokens, keys, passwords, private
  endpoints, or credentials of any kind. A secret in a plugin manifest
  is a secret in every appliance that installs the plugin.
- **Real sha256 pins.** Every `binaries[]` entry needs a real 64-hex
  sha256 digest. `SHA256_TODO_*` markers are rejected by
  `scripts/validate-catalog.mjs` and by the daemon at load time — the
  daemon fails closed on them, so a catalog entry carrying one can
  never install. Resolve the hash from the upstream release before
  opening the PR.

## Adding a plugin

1. Scaffold it: `scripts/new-plugin.sh <plugin-id>`. The id must match
   `^[a-z0-9-]+$` and must not start with `core-` (core plugins stay in
   the monorepo and can never be provided by any repo in this catalog).
2. Fill in `plugin.json` (every field is validated against
   `catalog.schema.json` — unknown fields are rejected, so a typo fails
   loudly), `README.md`, and `CHANGELOG.md`.
3. Write the compiler in `compile/` (see `docs/plugin-contract.md` §3
   for the hook interface) and its tests. Add `daemon/` only if the
   plugin has bespoke daemon logic, and `ui/` only if it owns UI beyond
   the generic plugins page.
4. Run `node scripts/validate-catalog.mjs` — it validates every
   `plugin.json` and regenerates `catalog.json`. Commit the regenerated
   `catalog.json` with your change; CI fails if it is out of sync.
5. Open a PR. One plugin per PR; Batch 1 moves the "nft four"
   (`reverse-proxy-waf`, `caching-proxy`, `netboot-pxe`,
   `mail-gateway`) in that order.

## Changing the contract

Changes to `catalog.schema.json`, `scripts/validate-catalog.mjs`, or
`docs/plugin-contract.md` change the contract every plugin must
satisfy. They need the same review as a monorepo contract change:
update the schema, the validator, the template, and the contract doc
together, and say in the PR body what the monorepo side needs (the
drift gate in `scripts/check-sync.mjs` and the Go manifest reader must
keep agreeing with the schema — the three copies are the thing the
gate exists to catch).

## Versioning

Each plugin versions independently with semver in
`plugin.json#version` — the version of the plugin's own integration.
Bump it with the plugin's own changes and record the bump in the
plugin's `CHANGELOG.md`. The monorepo pins this repo as a whole, so a
monorepo release implicitly pins every plugin version.
