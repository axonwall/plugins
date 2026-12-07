/**
 * Manifest test for the example plugin (template).
 *
 * Vitest-style, like the monorepo's plugin tests. This file runs in the
 * monorepo's vitest suite when the plugin is consumed; the same check
 * (this plugin.json validates against catalog.schema.json) is also run
 * in this repo's CI by scripts/validate-catalog.mjs, which has no
 * TypeScript dependency. Keep both green: a manifest that fails either
 * one blocks the plugin from moving.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const manifestPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin.json');

describe('example-plugin manifest', () => {
  it('is valid JSON with the required fields', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    expect(manifest.id).toBe('example-plugin');
    expect(typeof manifest.name).toBe('string');
    expect(manifest.name.length).toBeGreaterThan(0);
    expect(typeof manifest.version).toBe('string');
    expect(manifest.version.length).toBeGreaterThan(0);
    expect(/^[a-z0-9-]+$/.test(manifest.id)).toBe(true);
  });

  it('is not a core plugin', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    expect(manifest.id.startsWith('core-')).toBe(false);
    expect(manifest.category).not.toBe('core_role');
  });

  it('has no SHA256_TODO_* markers in bundled binaries', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    for (const entry of manifest.binaries ?? []) {
      expect(entry.sha256).not.toMatch(/^SHA256_TODO_/);
      expect(entry.sha256).toMatch(/^[0-9a-fA-F]{64}$/);
    }
  });
});
