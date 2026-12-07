# Changelog

Per-plugin changelog. Record version bumps here: what changed in the
plugin's own integration, and what moved with it. The version in
`plugin.json#version` is the version of the plugin's own integration
(independent per-plugin semver); upstream-app versions stay inside the
manifest as today.

## 1.0.0

- Initial move into `axonwall/plugins` (Batch 1, first of the "nft four").
  Manifest copied verbatim from the monorepo definitions (TS
  `PluginManifestSchema` entry and Go `PluginDefinition`, monorepo main
  `2fd504e5cf1e` — the two agree on every field), plus provenance `source`
  (official, `axonwall/plugins`).
- `compile/` moved verbatim from
  `packages/axonwall_lib/src/compile/reverse-proxy-waf/` (index only — no
  per-plugin test file exists in the monorepo; the four nft-four compilers
  are tested together in `compile/phase_b_and_ovpn.test.ts`, which stays
  in the monorepo).
- `config.schema.json` is a copy/re-export of `ReverseProxyWafConfigSchema`;
  the DesiredState key `reverseProxyWaf` stays in the monorepo schema.
- No dedicated console page exists for `/services/reverse-proxy-waf` in
  the monorepo (verified live); no UI moves in this PR.
