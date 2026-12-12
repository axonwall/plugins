# DNS Authority

Authoritative-only BIND9 DNS for internal zones, with Kea D2 dynamic
updates for DHCP hostnames. This plugin provides the `dns-authority`
capability in the lightweight tier: BIND answers for your internal
zones on a side port, and Unbound stays the client-facing resolver —
filtering, DoT forwarding, and DNSSEC validation are unchanged, and
clients never query BIND directly.

## Install

Enable the plugin from the console (**Appliance Roles & Plugin Store**)
or with `axonwallctl`. The daemon installs the `bind9` and
`kea-dhcp-ddns-server` distro packages (`bind` / `kea` on Alpine and
Arch — see `packages` in `plugin.json`), enables the `bind9` and
`kea-dhcp-ddns-server` systemd units, and writes `/etc/bind/named.conf`
plus zone files under `/var/lib/bind/axonwall/` from your DesiredState
config.

The plugin is disabled by default (`defaultEnabled: false`).

## How it fits together

- **Static zones** are regenerated from DesiredState (`dnsAuthority`
  section) plus DNS records other plugins declare they own (mail
  MX/SPF/DKIM/DMARC, identity SRV records, and so on). Regeneration
  never touches dynamic data.
- **Dynamic subdomain** (`dhcp.<zone>` by default) and **reverse
  zones** are journalled by BIND and updated by Kea D2 over RFC 2136
  with a TSIG key the daemon generates and persists. Lease hostnames
  register there; the compiler only seeds these zones once.
- **Naming:** zone names must be a real subdomain or `home.arpa`,
  never `.local` — `.local` collides with mDNS and cannot become an
  enterprise identity realm later. The compiler refuses `.local`
  zones.
- **Secondaries:** list secondary server IPs to allow AXFR (TSIG-keyed
  when a key exists) and NOTIFY. In the enterprise tier the host BIND
  stays as secondary of the identity zone, so internal DNS survives a
  cluster outage.
- **Fail-closed DDNS:** without the daemon-persisted TSIG secret, no
  update policy is emitted and no Kea D2 config is produced. There is
  no default TSIG secret.

## Configuration

The plugin's DesiredState section is `dnsAuthority` (the section schema
lives in the monorepo's `DesiredStateSchema` until config schemas are
federated — see `config.schema.json` for the copy). Options:

| Option | Default | Purpose |
| ------ | ------- | ------- |
| `enabled` | `false` | Enable the plugin (disabled writes nothing). |
| `listenPort` | `5354` | BIND side port; Unbound forwards internal zones here. |
| `zones` | `[]` | Static zones with records (`A`, `AAAA`, `CNAME`, `MX`, `NS`, `PTR`, `SRV`, `TXT`, `CAA`). |
| `dynamicSubdomain` | `dhcp` | Label of the dynamic subdomain under every static zone; empty disables DDNS forward zones. |
| `reverseZones` | `[]` | Reverse zones served as dynamic zones for PTR registration. |
| `tsigKeyName` | `axonwall-ddns` | TSIG key name (the secret is daemon-generated, never in DesiredState). |
| `allowQueryNetworks` | `[]` | Extra CIDRs allowed to query, beyond localhost/localnets. |
| `secondaryServers` | `[]` | Secondary IPs for AXFR + NOTIFY. |
| `defaultTtl` | `3600` | Default record TTL. |

## Ports

| Port | Protocol | Purpose |
| ---- | -------- | ------- |
| `listenPort` (default 5354) | UDP/TCP | Authoritative answers. Intended for Unbound (loopback), secondaries, and TSIG-signed updates — not for direct client queries. |
| 53001 (loopback) | UDP | Kea D2 name-change requests from the DHCP server. |

## Troubleshooting

- **Internal names don't resolve:** check the plugin and
  `dnsAuthority.enabled` are both on, `bind9` is running, and Unbound
  is forwarding the zone to the side port. Query BIND directly to
  isolate: `dig @127.0.0.1 -p 5354 <name>`.
- **Recursion refused:** by design. BIND here is authoritative-only;
  recursive resolution is Unbound's job on port 53.
- **DHCP hostnames not registering:** check `kea-dhcp-ddns-server` is
  running and the dynamic zone exists; DDNS is fail-closed until the
  daemon has generated and persisted the TSIG secret.
- **Zone rejected:** `.local` zones and malformed record values are
  refused by the compiler with a warning naming the zone/record;
  check the compile warnings before debugging BIND.
- **Config syntax:** `named-checkconf` and
  `named-checkzone <zone> /var/lib/bind/axonwall/zones/db.<zone>`.
