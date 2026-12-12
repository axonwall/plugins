# Changelog

Per-plugin changelog. Record version bumps here: what changed in the
plugin's own integration, and what moved with it. The version in
`plugin.json#version` is the version of the plugin's own integration
(independent per-plugin semver); upstream-app versions stay inside the
manifest as today.

## 0.1.0

- Initial `dns-authority` plugin (capability program Phase 1, slices
  1.4-1.6, plugins-repo half): manifest with `provides:
  ["dns-authority"]`, `defaultEnabled: false`, BIND9 + Kea D2 packages.
- Compiler: authoritative-only `named.conf` on side port 5354
  (recursion refused; Unbound stays client-facing), static zones from
  DesiredState plus other plugins' record declarations, dynamic
  subdomain + reverse zones seeded once and journalled separately so
  regeneration never overwrites DHCP-registered names, TSIG from
  daemon-persisted secrets (fail-closed without one: no update-policy,
  no Kea D2 config), AXFR/NOTIFY secondary policy, Kea D2 config
  generation.
- Naming policy enforced in the compiler: `.local` zones are refused
  (real subdomain or `home.arpa` only).
- Monorepo half still required before this is live: `dnsAuthority`
  DesiredState section, Unbound forward/stub to the side port, daemon
  TSIG generation/persistence + seed-write-if-absent + serial
  persistence, Kea DHCP `dhcp-ddns` enablement, console surface.
  Live BIND/Kea/AppArmor behaviour is unverified until then.
