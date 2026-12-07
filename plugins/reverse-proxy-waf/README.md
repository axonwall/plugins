# Reverse Proxy & WAF

High-performance Nginx reverse proxy with ModSecurity/NAXSI-style WAF and TLS
termination. Each configured upstream is a site nginx serves: it listens on
the site's port, terminates TLS with a certificate from
`/etc/axonwall/certs/`, applies WAF filtering, and proxies to the upstream.

## Install

Enable the plugin from the console (**Appliance Roles & Plugin Store**) or
with `axonwallctl`. The daemon installs the `nginx` distro package (see
`packages` in `plugin.json`), enables the `nginx` systemd unit, and writes
`/etc/nginx/conf.d/axonwall-waf.conf` from your DesiredState config.

The plugin is disabled by default (`defaultEnabled: false`).

## Configuration

The plugin's DesiredState section is `reverseProxyWaf` (the section schema
lives in the monorepo's `DesiredStateSchema` until config schemas are
federated — see `config.schema.json` for the copy). Options:

| Option | Default | Purpose |
| ------ | ------- | ------- |
| `enabled` | `false` | Enable the plugin (writes the nginx config; disabled writes nothing). |
| `upstreams` | `[]` | Sites to proxy. Each entry: `serverName` (required), `upstreamUrl` (required, e.g. `http://127.0.0.1:8080`), `listenPort` (default `443`), `ssl` (default `true`), `certName` (optional certificate stem), `wafEnabled` (default `true`). |

TLS certificates are read from `/etc/axonwall/certs/<stem>.pem`, where
`<stem>` is the entry's `certName` sanitized to `[A-Za-z0-9_-]`; the reserved
stems `ca`, `hub`, and `release-signing` fall back to `axonwall-waf-default`.

## Ports

| Port | Protocol | Purpose |
| ---- | -------- | ------- |
| `listenPort` per upstream (default 443) | TCP | The site nginx serves (TLS when `ssl` is true). |

No ports are opened by the plugin itself — the firewall rules for the listen
ports come from the appliance's firewall configuration.

## Troubleshooting

- **No config file written:** the plugin only compiles when `enabled` is true
  and the plugin itself is enabled; check both.
- **nginx fails to start after a change:** check that every upstream's
  `certName` (if `ssl` is true) has a matching certificate under
  `/etc/axonwall/certs/` and that no two upstreams share a `listenPort`.
- **A request returns 403:** the WAF rule blocks URIs matching path
  traversal (`../`) or common injection patterns (`<script`,
  `union ... select`). Set `wafEnabled: false` on that upstream to disable
  filtering for the site.
- **Upstream unreachable:** verify the `upstreamUrl` host and port are
  reachable from the appliance (`curl` the URL from the box).
