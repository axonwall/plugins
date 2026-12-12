# Changelog

Per-plugin changelog. Record version bumps here: what changed in the
plugin's own integration, and what moved with it. The version in
`plugin.json#version` is the version of the plugin's own integration
(independent per-plugin semver); upstream-app versions stay inside the
manifest as today.

## 1.1.0

- Capability program Phase 3 (slices 3.1-3.4, plugins-repo half).
  Manifest: `provides: ["mail"]`, Dovecot package/unit added for
  auth-only SASL.
- Compiler now emits `master.cf` (submission 587 / smtps 465
  listeners) and `smtpPort` drives the Postfix listener, not only
  the nft rule (latent-bug fix).
- SASL submission via auth-only Dovecot `auth_bind` against the
  active directory backend (binding supplied by the daemon; both
  OpenLDAP and FreeIPA DIT shapes), sender-login maps with
  `reject_sender_login_mismatch`, TLS-required submission.
  Fail-closed: no directory binding, no submission listener; no
  sender logins, no authenticated sending.
- Rspamd DKIM signing config (selector rotation), relayhost/
  smart-host with daemon-persisted credential (referenced by name,
  forces outbound TLS `encrypt`), TLS cert/key path wiring.
- Mail DNS record declarations (MX/SPF/DKIM/DMARC/autoconfig/
  submission SRV); DKIM TXT only with a real daemon-generated key.
- Compiler tests added (`compile/mail-gateway.test.ts`).
- Monorepo half still required: DesiredState schema growth with
  these field names, daemon binding/secret/DKIM-key supply, file
  writing (incl. `postmap` for hash maps, 0600 `sasl_passwd`),
  zone-scoped nft for 25/465/587, ACME cert wiring, console
  surface. Live Postfix/Dovecot/Rspamd behaviour unverified.

## 1.0.0

- Initial move into `axonwall/plugins` (Batch 1, fourth of the "nft four").
  Manifest copied verbatim from the monorepo definitions (TS
  `PluginManifestSchema` entry and Go `PluginDefinition`, monorepo main
  `2fd504e5cf1e` — the two agree on every field), plus provenance `source`
  (official, `axonwall/plugins`).
- `compile/` moved verbatim from
  `packages/axonwall_lib/src/compile/mail-gateway/` (index only — no
  per-plugin test file exists in the monorepo; the four nft-four compilers
  are tested together in `compile/phase_b_and_ovpn.test.ts`, which stays
  in the monorepo).
- `config.schema.json` is a copy/re-export of `MailGatewayConfigSchema`;
  the DesiredState key `mailGateway` stays in the monorepo schema.
- No dedicated console page exists for `/services/mail-gateway` in the
  monorepo (verified live); no UI moves in this PR.
