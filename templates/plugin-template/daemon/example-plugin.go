// Package engine — example plugin daemon stub (template).
//
// Most plugins need no file here at all: the daemon's generic path
// (apt/apk install + systemd units + bundled binaries + LDAP, in
// PluginManager.InstallPlugin / ReconfigurePlugin) covers them, and the
// manifest declares everything it needs. Add a file here ONLY if the
// plugin has bespoke daemon logic — a dedicated engine manager, a
// per-plugin branch in ReconfigurePlugin, or a helper the generic path
// cannot express.
//
// There is no generic daemon hook interface (yet): bespoke daemon logic
// is wired by a per-plugin branch in the monorepo's ReconfigurePlugin,
// added when the plugin moves (Batch 1+). This file is where that
// plugin's daemon-owned helpers live, so the move carries them with it.
//
// Delete this file if the plugin needs no bespoke daemon logic.
package engine
