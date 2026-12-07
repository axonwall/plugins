/**
 * Tests for the example plugin's compiler hook.
 *
 * Vitest-style, like the rest of the monorepo's compile tests. This
 * file runs in the monorepo's vitest suite when the plugin is consumed
 * (the monorepo runs vitest over the compile dirs); it does not run in
 * this repo's CI, which has no TypeScript toolchain. Keep it passing
 * there: a hook that returns the wrong rules is a firewall bug.
 */
import { describe, expect, it } from 'vitest';
import { examplePluginHook } from './index.js';

describe('examplePluginHook', () => {
  it('emits nothing when the plugin is disabled', () => {
    const state = { examplePlugin: { enabled: false } } as never;
    expect(examplePluginHook.compileNftRules?.(state)).toEqual({ sets: [], rules: [] });
    expect(examplePluginHook.compileFiles?.(state)).toEqual({ files: [] });
  });

  it('emits nothing when the plugin has no config section', () => {
    const state = {} as never;
    expect(examplePluginHook.compileNftRules?.(state)).toEqual({ sets: [], rules: [] });
    expect(examplePluginHook.compileFiles?.(state)).toEqual({ files: [] });
  });

  it('is registered under its plugin id', () => {
    expect(examplePluginHook.pluginId).toBe('example-plugin');
  });
});
