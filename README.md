# plugins

Plugins for Axonwall.

This repo holds Axonwall's plugins — one plugin per directory under
`plugins/`, each containing everything that moves with it: its manifest
(`plugin.json`), user docs, DesiredState config schema, DesiredState →
config compiler (`compile/`), bespoke daemon logic (`daemon/`, only if
the plugin needs it), and console UI (`ui/`, only if the plugin owns
UI beyond the generic plugins page). A machine-readable index,
`catalog.json`, is generated from the manifests by
`scripts/validate-catalog.mjs` — do not edit it by hand.

## What a plugin is

A plugin is declarative data plus code. There is no runtime plugin
loader or ABI: plugin definitions are compiled into the daemon binary
and the Next.js UI bundle at build time, and "installation" at runtime
means installing distro packages, downloading sha256-verified bundled
binaries, enabling systemd units, and writing the config files the
plugin's compiler produces. The full interface a plugin must satisfy
is in [docs/plugin-contract.md](docs/plugin-contract.md).

The contract was extracted in Batch 0 (monorepo PR
[axonwall/axonwall #263](https://github.com/axonwall/axonwall/pull/263),
merged 2026-12-07): a source-agnostic nft hook registry replaces the
static plugin-compiler imports, a Go manifest reader builds
`PluginDefinition` values from `plugin.json`, and a CI drift gate
asserts the TypeScript manifest and the Go definition agree. No plugin
has moved yet — Batch 1 moves the "nft four" end to end
(`reverse-proxy-waf`, `caching-proxy`, `netboot-pxe`, `mail-gateway`),
one PR per plugin, then deletes the literals.

## Layout

```
plugins/
  README.md                  # this file
  CONTRIBUTING.md            # review bar
  LICENSE                    # GPL-2.0-or-later, matching the monorepo
  catalog.json               # generated index (do not edit by hand)
  catalog.schema.json        # JSON Schema for a plugin manifest
  plugins/
    <plugin-id>/             # e.g. plugins/reverse-proxy-waf/
      plugin.json            # the manifest (the canonical definition)
      README.md              # user-facing doc
      config.schema.json     # the plugin's DesiredState section schema
      compile/               # TS DesiredState→config compiler + tests
      daemon/                # Go code, ONLY if the plugin has bespoke logic
      ui/                    # console pages, ONLY if the plugin owns UI
      tests/                 # cross-cutting tests that move with the plugin
      CHANGELOG.md           # per-plugin changelog
  packs/
    <pack-id>.json           # starter packs
  templates/
    plugin-template/         # scaffold for a new plugin
    scripts/new-plugin.sh    # `new-plugin.sh <id>` — scaffold a plugin
  scripts/
    validate-catalog.mjs     # validate every plugin.json + regenerate catalog.json
    check-sync.mjs           # (monorepo-side drift gate; lives in axonwall/axonwall)
  docs/
    plugin-contract.md       # the interface a plugin must satisfy
  .github/workflows/
    ci.yml                   # validate catalog, run validator tests
```

## How the app consumes plugins

Build-time, via a git submodule — the house pattern (the monorepo
already pins `axonwall.com` the same way). The monorepo build reads
`plugins/<id>/plugin.json` (and TS `compile/` sources) from the
submodule path. Nothing changes in the `.deb`/ISO at runtime: the
daemon binary and UI bundle still contain the plugins compiled in;
install still downloads distro packages/binaries on demand. The
submodule gitlink in the monorepo commit is the pin — a monorepo
release pins every plugin version exactly. Each plugin versions
independently with semver in `plugin.json#version` (the version of the
plugin's own integration); upstream-app versions stay inside the
manifest as today.

## Multi-source: custom plugin repos

The contract is multi-source from the start. Axonwall can track
additional plugin repos beyond this one (see the custom plugin repos
design, `~/scratch/plugins-custom-repos-design.md` in the monorepo
workspace, and `docs/plugin-contract.md` §9): every plugin carries a
`source` provenance block (repo, URL, pinned ref, official flag,
reserved verification fields); ids are a single global namespace with
official-wins by default and explicit override only; update tracking is
per-repo. This repo's tooling is source-agnostic — no hardcoded
`axonwall/plugins` URLs, no assumption that the repo is the official
one — so a custom repo can copy the template and pass validation with
zero edits to the tooling.

## Building your own plugin repo

Want to write plugins without forking this repo? Start from the worked
example: [axonwall/example_plugins](https://github.com/axonwall/example_plugins)
— a complete custom plugin repo with one real demo plugin
(`example-hello`), its catalog, schema, validator, and CI.

- [Authoring guide](https://github.com/axonwall/example_plugins/blob/main/docs/adding-a-custom-plugin-repo.md) — how to structure a custom plugin repo, the manifest fields, signing and trust, validation, update tracking, and offline.
- [SPEC.md](https://github.com/axonwall/example_plugins/blob/main/SPEC.md) — the normative specification of the custom plugin repo format.
- [docs/plugin-contract.md](docs/plugin-contract.md) — the plugin interface contract this repo's plugins satisfy.

Note: the appliance-side registration facility (DesiredState
`pluginRepos[]`, console UI, daemon polling) is designed but not yet
built — these docs describe repo-authoring, which is what you can do
today.

## Proposing a plugin

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: scaffold it with
`scripts/new-plugin.sh <id>`, fill in the manifest (every field is
validated — see `catalog.schema.json`), write the compiler and tests,
and open a PR. A plugin proposal is reviewed like monorepo code:
tests, no secrets, real sha256 pins (no `SHA256_TODO_*` markers in a
published catalog — the daemon fails closed on them).
