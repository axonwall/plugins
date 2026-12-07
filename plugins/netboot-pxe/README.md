# Netboot / PXE

TFTP and HTTP network boot server for PXE/iPXE OS provisioning on LAN
segments. The plugin configures `tftpd-hpa` to serve boot files from a
directory on the appliance; DHCP must point clients at it (the DHCP
`next-server` / boot-file options live in the appliance's DHCP config, not
here).

## Install

Enable the plugin from the console (**Appliance Roles & Plugin Store**) or
with `axonwallctl`. The daemon installs the `tftpd-hpa` distro package
(`tftp-hpa` on Alpine/Arch — see `packages` in `plugin.json`), enables the
`tftpd-hpa` systemd unit, and writes `/etc/default/tftpd-hpa` from your
DesiredState config.

The plugin is disabled by default (`defaultEnabled: false`).

## Configuration

The plugin's DesiredState section is `netbootPxe` (the section schema lives
in the monorepo's `DesiredStateSchema` until config schemas are federated —
see `config.schema.json` for the copy). Options:

| Option | Default | Purpose |
| ------ | ------- | ------- |
| `enabled` | `false` | Enable the plugin (writes the tftpd-hpa defaults file; disabled writes nothing). |
| `tftpPort` | `69` | UDP port the TFTP server listens on. |
| `rootDir` | `/srv/tftp` | TFTP root directory serving boot files (`TFTP_DIRECTORY`). |
| `listenInterface` | `lan` | Interface the server is associated with (informational; the daemon binds `0.0.0.0`). |

## Ports

| Port | Protocol | Purpose |
| ---- | -------- | ------- |
| `tftpPort` (default 69) | UDP | TFTP — clients fetch boot files here. |

## Troubleshooting

- **No config file written:** the plugin only compiles when `enabled` is true
  and the plugin itself is enabled; check both.
- **Clients never boot:** verify DHCP hands out this box as the next-server
  with the right boot file name, and that the boot files exist under
  `rootDir` (default `/srv/tftp`).
- **TFTP timeouts:** TFTP is UDP — check the firewall allows UDP 69 to the
  appliance from the client segment, and that `tftpd-hpa` is running
  (`systemctl status tftpd-hpa`).
- **Permission errors:** files under `rootDir` must be world-readable; the
  server runs as the `tftp` user with `--secure` (chrooted to `rootDir`).
