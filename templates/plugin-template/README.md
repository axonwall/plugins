# Example Plugin

An example plugin. Replace this file with the plugin's user-facing
documentation: what it does, how to install and configure it, which
ports it listens on, and how to troubleshoot it.

## Install

Enable the plugin from the console (**Appliance Roles & Plugin Store**)
or with `axonwallctl`. The daemon installs the plugin's distro
packages (see `packages` in `plugin.json`), verifies any bundled
binaries against their sha256 pins, enables its systemd units, and
writes the config files its compiler produces.

## Configuration

The plugin's DesiredState section is `<plugin-id>` (the section schema
lives in the monorepo's `DesiredStateSchema` until config schemas are
federated — see `docs/plugin-contract.md`). Document every option here.

## Ports

| Port | Protocol | Purpose |
| ---- | -------- | ------- |
| —    | —        | (list the plugin's listener ports, or delete this table) |

## Troubleshooting

- (common failure 1 and how to fix it)
- (common failure 2 and how to fix it)
