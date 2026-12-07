# Mail Gateway

Enterprise SMTP relay and anti-spam filtering gateway powered by Postfix,
Rspamd, and Redis. Postfix accepts and relays mail for the configured
domains and networks; Rspamd (when enabled) scores messages via the
Postfix milter interface.

## Install

Enable the plugin from the console (**Appliance Roles & Plugin Store**) or
with `axonwallctl`. The daemon installs the `postfix`, `rspamd`, and
`redis-server` distro packages (`redis` on Alpine/Arch — see `packages` in
`plugin.json`), enables the `postfix`, `rspamd`, and `redis-server` systemd
units, and writes `/etc/postfix/main.cf` from your DesiredState config.

The plugin is disabled by default (`defaultEnabled: false`).

## Configuration

The plugin's DesiredState section is `mailGateway` (the section schema lives
in the monorepo's `DesiredStateSchema` until config schemas are federated —
see `config.schema.json` for the copy). Options:

| Option | Default | Purpose |
| ------ | ------- | ------- |
| `enabled` | `false` | Enable the plugin (writes the Postfix config; disabled writes nothing). |
| `myhostname` | `mail.axonwall.local` | Hostname Postfix announces itself as (`myhostname`). |
| `mydomain` | `axonwall.local` | Local mail domain (`mydomain`). |
| `relayDomains` | `[]` | Domains this gateway accepts mail for as a relay (`relay_domains`). |
| `mynetworks` | `["127.0.0.0/8", "10.0.0.0/8"]` | Networks allowed to relay mail (`mynetworks`). |
| `rspamdEnabled` | `true` | Enable Rspamd filtering (Postfix milters to `127.0.0.1:11332`). |
| `smtpPort` | `25` | SMTP listen port. |

## Ports

| Port | Protocol | Purpose |
| ---- | -------- | ------- |
| `smtpPort` (default 25) | TCP | SMTP — inbound mail and relay. |
| 11332 (loopback, when Rspamd is enabled) | TCP | Rspamd milter — Postfix hands messages to Rspamd here. |

## Troubleshooting

- **No config file written:** the plugin only compiles when `enabled` is true
  and the plugin itself is enabled; check both.
- **Mail rejected as relay access denied:** the sending host must be in
  `mynetworks`, or the recipient domain in `relayDomains`.
- **Rspamd not filtering:** check `rspamdEnabled` is true, that the `rspamd`
  and `redis-server` units are running, and that Rspamd is listening on
  `127.0.0.1:11332` (`rspamadm configtest`).
- **Postfix won't start:** run `postconf -n` to review the generated
  `main.cf` and `postfix check` for syntax errors; verify `myhostname`
  resolves.
