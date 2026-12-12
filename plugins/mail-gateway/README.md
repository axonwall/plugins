# Mail Gateway

SMTP relay, anti-spam filtering, authenticated submission, and DKIM
signing gateway powered by Postfix, Rspamd, Redis, and auth-only
Dovecot. Postfix accepts and relays mail for the configured domains
and networks; Rspamd (when enabled) scores messages via the Postfix
milter interface and DKIM-signs authenticated/local mail.

This plugin provides the `mail` capability in the lightweight tier.
It has **no mailboxes** — no IMAP, no local delivery store. In the
enterprise tier it stays as the edge MX filtering gateway in front of
the mailbox stack, so queue absorption and the single Rspamd policy
survive a cluster outage.

## Install

Enable the plugin from the console (**Appliance Roles & Plugin Store**) or
with `axonwallctl`. The daemon installs the `postfix`, `rspamd`,
`redis-server`, and `dovecot-core` distro packages (`redis` / `dovecot`
on Alpine/Arch — see `packages` in `plugin.json`), enables the
`postfix`, `rspamd`, `redis-server`, and `dovecot` systemd units, and
writes `/etc/postfix/main.cf` and `/etc/postfix/master.cf` (plus
Dovecot/Rspamd config when those features are on) from your
DesiredState config.

The plugin is disabled by default (`defaultEnabled: false`).

## Submission, SASL, and sender logins

With `submissionEnabled` (587) and/or `smtpsEnabled` (465), users
authenticate with their directory credentials: Dovecot runs auth-only
(no IMAP/POP3 listeners, no mailboxes) and `auth_bind`s against the
active directory backend — OpenLDAP in the lightweight tier, FreeIPA
in the enterprise tier, one mechanism both ways. Submission requires
TLS, and `senderLogins` declares which addresses each login may send
as; anything else is rejected (`reject_sender_login_mismatch`), so an
authenticated account cannot spoof another sender.

Fail-closed rules: submission listeners are not emitted at all until
the daemon supplies a valid directory binding, and with no
`senderLogins` entries authenticated sending is blocked until logins
are declared. There are no default credentials anywhere in this
plugin; the relay credential is a daemon-persisted secret referenced
by name (`relaySecretRef`), never a DesiredState value.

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
| `smtpPort` | `25` | SMTP listen port. Drives the Postfix listener and the firewall rule. |
| `submissionEnabled` | `false` | Submission listener with SASL auth (TLS required). |
| `submissionPort` | `587` | Submission port. |
| `smtpsEnabled` | `false` | Implicit-TLS submission listener with SASL auth. |
| `smtpsPort` | `465` | SMTPS port. |
| `senderLogins` | `[]` | `[{login, addresses}]` — addresses each authenticated login may send as. |
| `dkimEnabled` | `false` | Rspamd DKIM signing (requires `rspamdEnabled`). |
| `dkimSelector` | `axonwall` | DKIM selector; rotation is by selector. |
| `relayhost` | `""` | Smart-host relay hostname; empty is direct delivery. |
| `relayPort` | `587` | Relay port. |
| `relayUsername` | `""` | Relay AUTH username. |
| `relaySecretRef` | `""` | Name of the daemon-persisted relay secret (never the value). |
| `tlsCertPath` / `tlsKeyPath` | `""` | TLS cert/key for submission and MX TLS (ACME wiring is monorepo-side). |
| `outboundTlsSecurityLevel` | `may` | Outbound TLS policy; a credentialed relayhost forces `encrypt`. |
| `spfValue` | `v=spf1 mx -all` | SPF record the plugin declares for DNS. |
| `dmarcPolicy` | `none` | DMARC policy the plugin declares for DNS. |

The plugin also declares the DNS records it owns (MX, SPF, DKIM TXT,
DMARC, autoconfig, submission SRV) for whichever DNS backend is
active; the DKIM TXT appears only once the daemon has generated the
key — never a placeholder.

## Ports

| Port | Protocol | Purpose |
| ---- | -------- | ------- |
| `smtpPort` (default 25) | TCP | SMTP — inbound mail and relay. |
| `submissionPort` (default 587, when enabled) | TCP | Authenticated submission, STARTTLS required. |
| `smtpsPort` (default 465, when enabled) | TCP | Authenticated submission, implicit TLS. |
| 11332 (loopback, when Rspamd is enabled) | TCP | Rspamd milter — Postfix hands messages to Rspamd here. |

## Troubleshooting

- **No config file written:** the plugin only compiles when `enabled` is true
  and the plugin itself is enabled; check both.
- **Mail rejected as relay access denied:** the sending host must be in
  `mynetworks`, or the recipient domain in `relayDomains`.
- **Submission port not listening:** submission is fail-closed — it needs
  a working directory backend binding. Check the compile warnings and
  that the directory plugin is enabled and healthy.
- **Authenticated mail rejected as sender login mismatch:** the From
  address is not declared for that login in `senderLogins`.
- **Rspamd not filtering:** check `rspamdEnabled` is true, that the `rspamd`
  and `redis-server` units are running, and that Rspamd is listening on
  `127.0.0.1:11332` (`rspamadm configtest`).
- **DKIM not signing:** DKIM needs `rspamdEnabled` and a daemon-generated
  key for the selector; check the compile warnings.
- **Postfix won't start:** run `postconf -n` to review the generated
  `main.cf`, `postconf -M` for `master.cf`, and `postfix check` for
  syntax errors; verify `myhostname` resolves.
