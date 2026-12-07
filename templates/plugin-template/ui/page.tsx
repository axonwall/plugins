/**
 * Example plugin console page (template).
 *
 * Most plugins need no file here at all: the generic plugins page
 * (Appliance Roles & Plugin Store) renders the catalog, and enable /
 * disable goes through the daemon action. Add a page here ONLY if the
 * plugin owns UI beyond that page — a settings screen, a status
 * dashboard, per-plugin API routes.
 *
 * Under build-time consumption (Path A) this page is compiled into the
 * console like any official plugin's page, and checkPluginApiGuard('…')
 * works for the plugin's id because the build knows it. Under runtime
 * consumption (Path B, manifest-only) a plugin has no UI pages and no
 * API routes — its configuration is edited only through the generic
 * plugin card. Do not attempt to load UI at runtime: the Next.js bundle
 * is a static export and there is no route loader.
 *
 * This stub renders a placeholder. Replace it with the plugin's real
 * page, or delete the whole ui/ directory if the plugin needs no page.
 */

export default function ExamplePluginPage() {
  return (
    <main>
      <h1>Example Plugin</h1>
      <p>
        This is the example plugin&apos;s console page. Replace it with the
        plugin&apos;s real settings or status UI, or delete the ui/
        directory if the plugin needs no page of its own.
      </p>
    </main>
  );
}
