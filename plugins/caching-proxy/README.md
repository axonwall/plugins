# Caching Proxy

Forward and transparent HTTP/HTTPS caching proxy with ACL filtering powered
by Squid. Clients on the allowed subnets can use the proxy explicitly (port
3128) or, in transparent mode, have their HTTP traffic intercepted to it.

## Install

Enable the plugin from the console (**Appliance Roles & Plugin Store**) or
with `axonwallctl`. The daemon installs the `squid` distro package (see
`packages` in `plugin.json`), enables the `squid` systemd unit, and writes
`/etc/squid/squid.conf` from your DesiredState config.

The plugin is disabled by default (`defaultEnabled: false`).

## Configuration

The plugin's DesiredState section is `cachingProxy` (the section schema
lives in the monorepo's `DesiredStateSchema` until config schemas are
federated — see `config.schema.json` for the copy). Options:

| Option | Default | Purpose |
| ------ | ------- | ------- |
| `enabled` | `false` | Enable the plugin (writes the Squid config; disabled writes nothing). |
| `listenPort` | `3128` | Port Squid listens on. |
| `transparent` | `false` | Transparent (intercept) mode: Squid also listens on the intercept port and accepts redirected traffic. |
| `allowedSubnets` | `["10.0.0.0/8", "192.168.0.0/16"]` | CIDR subnets allowed to use the proxy (`localnet` ACL). |
| `cacheSizeMb` | `1024` | On-disk cache size in MiB (Squid `cache_dir`, `/var/spool/squid`; 64–102400). |

## Ports

| Port | Protocol | Purpose |
| ---- | -------- | ------- |
| `listenPort` (default 3128) | TCP | Explicit proxy port clients connect to. |
| 3129 (transparent mode only) | TCP | Intercept port Squid listens on for redirected traffic. |

In transparent mode the firewall must redirect client HTTP traffic to the
intercept port; the plugin itself only writes the Squid configuration.

## Troubleshooting

- **No config file written:** the plugin only compiles when `enabled` is true
  and the plugin itself is enabled; check both.
- **Clients get "Access Denied":** the client subnet must be in
  `allowedSubnets` (the `localnet` ACL); `localhost` is always allowed.
- **Transparent mode does nothing:** confirm the firewall redirect rule sends
  traffic to the intercept port and that `transparent` is true.
- **Cache directory errors on start:** check `/var/spool/squid` exists and is
  writable by the `proxy` user, and that `cacheSizeMb` fits the disk.
