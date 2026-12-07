/**
 * Example plugin compiler hook (template).
 *
 * This is the plugin's DesiredState -> config compiler: it contributes
 * nft rules and config files to the nft compiler through the hook
 * registry (monorepo `packages/axonwall_lib/src/compile/nft/plugin-hooks.ts`,
 * merged in PR #263). The nft compiler calls the hooks, never the plugin
 * modules directly — so this file is the only place that knows how this
 * plugin compiles.
 *
 * Hook shape (NftPluginHook): { pluginId, source, compileNftRules?,
 * compileFiles?, compileBundle? }. Most plugins need only the first
 * two; compileBundle is the escape hatch for plugins whose compiled
 * output also feeds core-shared files (ipsec xfrm commands, virt vxlan
 * commands). The hook's functions take the whole DesiredState plus an
 * optional NftHookContext (interface map, listener scope, merged
 * HAProxy config); they do not assume a single manifest root or repo.
 *
 * Types: when this plugin is consumed by the monorepo, import the real
 * types from @axonwall/lib and delete the local structural stand-ins
 * below:
 *   import type {
 *     NftPluginHook, NftRulesContribution, NftHookFiles, NftHookContext,
 *     DesiredState,
 *   } from '@axonwall/lib';
 * The monorepo's NftPluginHook type is the authority — this file must
 * satisfy it. The local stand-ins exist only so the template reads
 * without a dependency on @axonwall/lib in this repo.
 */

// --- Local structural stand-ins (delete when consuming via @axonwall/lib) ---
type DesiredState = Record<string, unknown> & {
  // The plugin's own config section. Until config schemas are federated,
  // the section lives in the monorepo's DesiredStateSchema under this key.
  examplePlugin?: { enabled?: boolean };
};

interface NftRulesContribution {
  sets: string[];
  rules: string[];
  allowPorts?: Array<{ dev: string; port: number; safeZoneName: string }>;
}

interface CompileFile {
  path: string;
  content: string;
  fileMode: number;
}

interface NftHookFiles {
  files: CompileFile[];
  reloadServices?: string[];
  warnings?: string[];
}

interface NftHookContext {
  warnings?: string[];
  ifDeviceMap?: Map<string, string>;
  lanExpr?: string;
}

interface NftPluginHook {
  pluginId: string;
  source: { repo: string; url?: string; ref?: string; official: boolean };
  compileNftRules?: (state: DesiredState, ctx?: NftHookContext) => NftRulesContribution;
  compileFiles?: (state: DesiredState, ctx?: NftHookContext) => NftHookFiles;
}
// --- End of stand-ins ---

const EMPTY_NFT: NftRulesContribution = { sets: [], rules: [] };
const EMPTY_FILES: NftHookFiles = { files: [] };

function isEnabled(state: DesiredState): boolean {
  return state.examplePlugin?.enabled === true;
}

/**
 * The plugin's hook, registered against its source root by the
 * composition root (plugin-hooks.ts in the monorepo). `source` is
 * stamped by the root the hook was read from — official first, then
 * customs in registration order — and the registry is first-wins per
 * id, so a later hook for the same id is shadowed, never silently
 * replacing this one.
 */
export const examplePluginHook: NftPluginHook = {
  pluginId: 'example-plugin',
  source: { repo: 'axonwall/plugins', official: true },
  compileNftRules(state, _ctx) {
    if (!isEnabled(state)) return EMPTY_NFT;
    // Emit this plugin's nft rules here: sets are `set` definition
    // lines for the table's sets section; rules are rule lines for the
    // filter chains (the caller decides placement). All lines are bare
    // (no leading indentation); the caller indents.
    return { sets: [], rules: [] };
  },
  compileFiles(state, _ctx) {
    if (!isEnabled(state)) return EMPTY_FILES;
    // Emit this plugin's config files here, with their paths, contents,
    // and file modes, plus the services to reload after writing them.
    return { files: [], reloadServices: [] };
  },
};
