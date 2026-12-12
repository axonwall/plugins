/**
 * Tests for the dns-authority compiler.
 *
 * Vitest-style, like the rest of the monorepo's compile tests. This
 * file runs in the monorepo's vitest suite when the plugin is consumed;
 * it does not run in this repo's CI, which has no TypeScript toolchain.
 */
import { describe, expect, it } from 'vitest';
import { compileDnsAuthority, dnsAuthorityHook } from './index.js';

const TSIG_SECRET = Buffer.from('0123456789abcdef0123456789abcdef').toString('base64');

const baseConfig = {
  enabled: true,
  zones: [
    {
      name: 'home.arpa',
      records: [
        { name: 'router', type: 'A', value: '192.168.10.1' },
        { name: '@', type: 'MX', value: '10 mail.home.arpa' },
      ],
    },
  ],
  reverseZones: ['10.168.192.in-addr.arpa'],
};

describe('compileDnsAuthority', () => {
  it('emits nothing when disabled or unconfigured', () => {
    expect(compileDnsAuthority(undefined)).toBeNull();
    expect(compileDnsAuthority({ enabled: false })).toBeNull();
  });

  it('is authoritative-only on the side port', () => {
    const compiled = compileDnsAuthority(baseConfig, { serial: 7 });
    expect(compiled?.namedConf).toContain('listen-on port 5354');
    expect(compiled?.namedConf).toContain('recursion no;');
    expect(compiled?.namedConf).toContain('allow-recursion { none; };');
    expect(compiled?.namedConf).toContain('allow-transfer { none; };');
  });

  it('renders static zones from DesiredState plus record declarations', () => {
    const compiled = compileDnsAuthority(baseConfig, {
      serial: 2026121201,
      tsigSecret: TSIG_SECRET,
      declarations: [
        { name: '_dmarc.home.arpa', type: 'TXT', value: 'v=DMARC1; p=none', owner: 'mail-gateway' },
      ],
    });
    const zone = compiled?.staticZoneFiles.find((f) => f.path.endsWith('db.home.arpa'));
    expect(zone?.content).toContain('2026121201');
    expect(zone?.content).toContain('router 3600 IN A 192.168.10.1');
    expect(zone?.content).toContain('@ 3600 IN MX 10 mail.home.arpa.');
    expect(zone?.content).toContain('_dmarc 3600 IN TXT "v=DMARC1; p=none"');
    expect(compiled?.warnings).toEqual([]);
  });

  it('refuses .local zones (naming policy)', () => {
    const compiled = compileDnsAuthority({ enabled: true, zones: [{ name: 'axonwall.local' }] }, { serial: 1 });
    expect(compiled?.staticZones).toEqual([]);
    expect(compiled?.warnings.some((w) => w.includes('.local'))).toBe(true);
  });

  it('seeds dynamic zones separately and never regenerates them', () => {
    const compiled = compileDnsAuthority(baseConfig, { serial: 7, tsigSecret: TSIG_SECRET });
    expect(compiled?.dynamicZones).toEqual(['dhcp.home.arpa', '10.168.192.in-addr.arpa']);
    expect(compiled?.seedZoneFiles.map((f) => f.path)).toEqual([
      '/var/lib/bind/axonwall/dynamic/db.dhcp.home.arpa',
      '/var/lib/bind/axonwall/dynamic/db.10.168.192.in-addr.arpa',
    ]);
    expect(compiled?.staticZoneFiles.some((f) => f.path.includes('/dynamic/'))).toBe(false);
    expect(compiled?.namedConf).toContain('journal "/var/lib/bind/axonwall/dynamic/db.dhcp.home.arpa.jnl";');
    expect(compiled?.namedConf).toContain('update-policy { grant "axonwall-ddns" zonesub ANY; };');
  });

  it('is fail-closed without a daemon-persisted TSIG secret', () => {
    const compiled = compileDnsAuthority(baseConfig, { serial: 7 });
    expect(compiled?.namedConf).not.toContain('update-policy');
    expect(compiled?.namedConf).not.toContain('secret "');
    expect(compiled?.keaDdnsConf).toBeNull();
    expect(compiled?.warnings.some((w) => w.includes('fail-closed'))).toBe(true);
  });

  it('generates Kea D2 config pointing at the side port with TSIG', () => {
    const compiled = compileDnsAuthority(baseConfig, { serial: 7, tsigSecret: TSIG_SECRET });
    const kea = JSON.parse(compiled?.keaDdnsConf ?? '{}');
    expect(kea.DhcpDdns['tsig-keys'][0].name).toBe('axonwall-ddns');
    expect(kea.DhcpDdns['forward-ddns']['ddns-domains'][0].name).toBe('dhcp.home.arpa.');
    expect(kea.DhcpDdns['forward-ddns']['ddns-domains'][0]['dns-servers'][0].port).toBe(5354);
    expect(kea.DhcpDdns['reverse-ddns']['ddns-domains'][0].name).toBe('10.168.192.in-addr.arpa.');
  });

  it('applies AXFR/NOTIFY secondary policy', () => {
    const compiled = compileDnsAuthority(
      { ...baseConfig, secondaryServers: ['192.168.10.2'] },
      { serial: 7, tsigSecret: TSIG_SECRET },
    );
    expect(compiled?.namedConf).toContain('allow-transfer { key "axonwall-ddns"; 192.168.10.2; };');
    expect(compiled?.namedConf).toContain('also-notify { 192.168.10.2; };');
  });

  it('rejects injection-shaped record values', () => {
    const compiled = compileDnsAuthority(
      {
        enabled: true,
        zones: [{ name: 'home.arpa', records: [{ name: 'evil', type: 'A', value: '192.168.10.1; }; zone "x" {' }] }],
      },
      { serial: 7 },
    );
    expect(compiled?.staticZoneFiles[0].content).not.toContain('evil');
    expect(compiled?.warnings.some((w) => w.includes('invalid value'))).toBe(true);
  });

  it('keeps the first owner on a record-ownership conflict', () => {
    const compiled = compileDnsAuthority(baseConfig, {
      serial: 7,
      declarations: [{ name: 'router.home.arpa', type: 'A', value: '192.168.10.99', owner: 'other-plugin' }],
    });
    const zone = compiled?.staticZoneFiles[0].content ?? '';
    expect(zone).toContain('192.168.10.1');
    expect(zone).not.toContain('192.168.10.99');
    expect(compiled?.warnings.some((w) => w.includes('declared by both'))).toBe(true);
  });
});

describe('dnsAuthorityHook', () => {
  it('is registered under its plugin id and opens no nft ports by default', () => {
    expect(dnsAuthorityHook.pluginId).toBe('dns-authority');
    expect(dnsAuthorityHook.compileNftRules?.({})).toEqual({ sets: [], rules: [] });
  });

  it('emits regenerable files only (no dynamic seeds, no secrets)', () => {
    const files = dnsAuthorityHook.compileFiles?.({ dnsAuthority: baseConfig });
    expect(files?.files.map((f) => f.path)).toEqual([
      '/etc/bind/named.conf',
      '/var/lib/bind/axonwall/zones/db.home.arpa',
    ]);
    expect(files?.files.some((f) => f.content.includes('secret "'))).toBe(false);
  });
});
