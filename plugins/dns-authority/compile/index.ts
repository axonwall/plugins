/**
 * dns-authority compiler: DesiredState `dnsAuthority` section -> BIND9
 * authoritative-only configuration.
 *
 * Shape (capability program Phase 1, slices 1.4-1.6): BIND9 serves
 * authoritative zones on a side port (5354 by default); Unbound stays
 * the client-facing resolver and forwards/stubs internal zones here
 * (that forwarding is compiled monorepo-side, in the Unbound compiler).
 * Static zones are regenerated from DesiredState plus record
 * declarations contributed by other plugins; the dynamic subdomain and
 * reverse zones are journalled by BIND and are NEVER regenerated --
 * this compiler only emits seed content for them, which the daemon
 * writes if (and only if) the file does not exist yet. Regenerating a
 * dynamic zone file would destroy DHCP-registered names.
 *
 * Secrets: the TSIG secret is daemon-generated and persisted; it is
 * passed in via compile options, never read from DesiredState, and
 * never defaulted. Without it, dynamic update is fail-closed: no
 * update-policy is emitted and no Kea D2 config is produced.
 *
 * Types are local structural stand-ins (decknexus/template precedent):
 * the DesiredState section schema lives in the monorepo until config
 * schemas are federated; `config.schema.json` in this plugin directory
 * is the copy of the section shape this compiler consumes.
 */

export const DNS_AUTHORITY_DEFAULT_PORT = 5354;
export const DNS_AUTHORITY_ZONE_DIR = '/var/lib/bind/axonwall/zones';
export const DNS_AUTHORITY_DYNAMIC_DIR = '/var/lib/bind/axonwall/dynamic';

export interface DnsRecordDeclaration {
  /** Zone the record belongs to; inferred by suffix match when omitted. */
  zone?: string;
  /** Record name relative to the zone ('@' for the apex), or an FQDN inside the zone. */
  name: string;
  type: string;
  value: string;
  ttl?: number;
  /** Capability/plugin that owns the record (record-declaration contract). */
  owner?: string;
  /** MX/SRV priority when not embedded in `value`. */
  priority?: number;
}

export interface DnsZoneConfig {
  name: string;
  records?: DnsRecordDeclaration[];
}

export interface DnsAuthorityConfig {
  enabled?: boolean;
  /** BIND side port. Unbound forwards internal zones here; clients never query it directly. */
  listenPort?: number;
  zones?: DnsZoneConfig[];
  /**
   * Label of the dynamic subdomain created under every static zone
   * (default 'dhcp'): lease hostnames register in
   * `<dynamicSubdomain>.<zone>` via Kea D2 / RFC 2136, journalled
   * separately from the static zone. Empty string disables it.
   */
  dynamicSubdomain?: string;
  /** Reverse zone names (e.g. '10.168.192.in-addr.arpa') served as dynamic zones. */
  reverseZones?: string[];
  /** TSIG key name for DDNS/AXFR. The secret itself is daemon-persisted, never in DesiredState. */
  tsigKeyName?: string;
  /** Extra networks allowed to query (CIDRs), beyond localhost/localnets. */
  allowQueryNetworks?: string[];
  /** Secondary server IPs: AXFR allow-transfer + NOTIFY targets. */
  secondaryServers?: string[];
  defaultTtl?: number;
  soa?: {
    mname?: string;
    rname?: string;
    refresh?: number;
    retry?: number;
    expire?: number;
    minimum?: number;
  };
}

export interface DnsAuthorityCompileOptions {
  /** Record declarations from other plugins (record-declaration contract). */
  declarations?: DnsRecordDeclaration[];
  /** Daemon-persisted TSIG secret (base64). Absent = dynamic update fail-closed. */
  tsigSecret?: string;
  /**
   * SOA serial for static zones. The daemon supplies a persisted,
   * monotonically increasing serial; the compiler is pure and cannot
   * invent one. Defaults to 1 with a warning.
   */
  serial?: number;
}

export interface CompiledDnsFile {
  path: string;
  content: string;
}

export interface CompiledDnsAuthority {
  namedConf: string;
  /** Regenerated on every compile: static zone files. */
  staticZoneFiles: CompiledDnsFile[];
  /**
   * Seed content for dynamic/reverse zones. The daemon writes these
   * ONLY when the target file does not exist; BIND's journal owns the
   * zone from then on. Never overwrite.
   */
  seedZoneFiles: CompiledDnsFile[];
  /** Kea DHCP-DDNS (D2) config, or null when DDNS is fail-closed/disabled. */
  keaDdnsConf: string | null;
  warnings: string[];
  staticZones: string[];
  dynamicZones: string[];
}

function isReverseZone(zone: string): boolean {
  return zone.endsWith('.in-addr.arpa') || zone.endsWith('.ip6.arpa');
}

const RECORD_TYPES = new Set(['A', 'AAAA', 'CNAME', 'MX', 'NS', 'PTR', 'SRV', 'TXT', 'CAA']);
const LABEL_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV6_RE = /^[0-9a-fA-F:]+$/;
const CIDR_RE = /^[0-9a-fA-F.:]+\/\d{1,3}$/;
const TSIG_SECRET_RE = /^[A-Za-z0-9+/=]+$/;

function normalizeZoneName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.$/, '');
}

/**
 * Naming policy (program D2): real subdomain or home.arpa, never
 * .local for new identity -- .local collides with mDNS and FreeIPA
 * rejects it as a realm/domain. Existing .local installs stay on the
 * resolver-only shape; this plugin refuses to serve .local zones.
 */
function zoneNameProblem(name: string): string | null {
  if (!name || !name.includes('.')) return 'zone name must be a dotted domain name';
  if (name === 'local' || name.endsWith('.local')) {
    return 'zone name must not be under .local (mDNS collision; use a real subdomain or home.arpa)';
  }
  if (name.length > 253) return 'zone name is too long';
  for (const label of name.split('.')) {
    if (!LABEL_RE.test(label) || label.length > 63) return `invalid label ${JSON.stringify(label)}`;
  }
  return null;
}

function isHostname(value: string): boolean {
  const name = normalizeZoneName(value);
  return name.length > 0 && name.split('.').every((l) => LABEL_RE.test(l) || l === '*');
}

function clampTtl(ttl: number | undefined, fallback: number): number {
  if (!Number.isInteger(ttl)) return fallback;
  return Math.min(86400, Math.max(60, ttl as number));
}

/** Render one record value, or null when the value is invalid/injection-shaped. */
function renderRecordValue(rec: DnsRecordDeclaration): string | null {
  const value = String(rec.value ?? '').trim();
  // Semicolons are zone-file comments outside quoted strings: legal in
  // TXT (SPF/DMARC), injection everywhere else.
  if (!value || /[\r\n\x00]/.test(value)) return null;
  if (rec.type.toUpperCase() !== 'TXT' && value.includes(';')) return null;
  switch (rec.type.toUpperCase()) {
    case 'A':
      return IPV4_RE.test(value) && value.split('.').every((o) => Number(o) <= 255) ? value : null;
    case 'AAAA':
      return IPV6_RE.test(value) && value.includes(':') ? value : null;
    case 'CNAME':
    case 'NS':
    case 'PTR':
      return isHostname(value) ? `${normalizeZoneName(value)}.` : null;
    case 'MX': {
      const embedded = value.match(/^(\d{1,5})\s+(\S+)$/);
      const priority = embedded ? Number(embedded[1]) : rec.priority;
      const host = embedded ? embedded[2] : value;
      if (!Number.isInteger(priority) || (priority as number) < 0 || (priority as number) > 65535) return null;
      return isHostname(host) ? `${priority} ${normalizeZoneName(host)}.` : null;
    }
    case 'SRV': {
      const parts = value.split(/\s+/);
      if (parts.length !== 4) return null;
      const [prio, weight, port, target] = parts;
      if (![prio, weight, port].every((n) => /^\d{1,5}$/.test(n) && Number(n) <= 65535)) return null;
      if (target !== '.' && !isHostname(target)) return null;
      return `${prio} ${weight} ${port} ${target === '.' ? '.' : `${normalizeZoneName(target)}.`}`;
    }
    case 'TXT': {
      // Zone-file character-string: quote and escape; split long values.
      const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const chunks: string[] = [];
      for (let i = 0; i < escaped.length; i += 200) chunks.push(`"${escaped.slice(i, i + 200)}"`);
      return chunks.length > 1 ? `( ${chunks.join(' ')} )` : chunks[0];
    }
    case 'CAA': {
      const m = value.match(/^(\d{1,3})\s+(issue|issuewild|iodef)\s+"([^"]*)"$/);
      return m ? value : null;
    }
    default:
      return null;
  }
}

function relativizeName(name: string, zone: string): string | null {
  const n = name.trim().toLowerCase().replace(/\.$/, '');
  if (n === '@' || n === zone) return '@';
  if (n.endsWith(`.${zone}`)) return n.slice(0, -(zone.length + 1));
  if (n.includes('.') && !n.startsWith('*.')) {
    // A dotted name that is not inside the zone is either a relative
    // multi-label name (valid) or a foreign FQDN (not ours to serve).
    // Treat multi-label names as relative only when they do not look
    // like they belong to another configured zone; the caller checks
    // suffix ownership before relativizing declarations.
    return n;
  }
  return n;
}

function isValidRecordName(name: string): boolean {
  if (name === '@') return true;
  const labels = name.split('.');
  return labels.every((l, i) => (l === '*' && i === 0) || LABEL_RE.test(l) || /^_[a-z0-9-]+$/.test(l));
}

interface AcceptedRecord {
  name: string;
  type: string;
  rendered: string;
  ttl: number;
  owner: string;
}

function collectZoneRecords(
  zone: string,
  declared: DnsRecordDeclaration[],
  defaultTtl: number,
  warnings: string[],
): AcceptedRecord[] {
  const accepted: AcceptedRecord[] = [];
  const seen = new Map<string, AcceptedRecord>();
  for (const rec of declared) {
    const type = String(rec.type ?? '').toUpperCase();
    const owner = rec.owner ?? 'dns-authority';
    if (!RECORD_TYPES.has(type)) {
      warnings.push(`zone ${zone}: record ${rec.name} ${type} from ${owner} rejected (unsupported type)`);
      continue;
    }
    const name = relativizeName(String(rec.name ?? ''), zone);
    if (!name || !isValidRecordName(name)) {
      warnings.push(`zone ${zone}: record name ${JSON.stringify(rec.name)} from ${owner} rejected`);
      continue;
    }
    const rendered = renderRecordValue({ ...rec, type });
    if (rendered === null) {
      warnings.push(`zone ${zone}: record ${name} ${type} from ${owner} rejected (invalid value)`);
      continue;
    }
    const key = `${name} ${type}`;
    const prior = seen.get(key);
    if (prior && prior.owner !== owner && prior.rendered !== rendered) {
      // Record-ownership conflict (program decision N9 undecided):
      // fail closed -- keep the first declaration, surface the clash,
      // never silently overwrite another capability's record.
      warnings.push(
        `zone ${zone}: record ${name} ${type} declared by both ${prior.owner} and ${owner} with different values; keeping ${prior.owner}'s`,
      );
      continue;
    }
    if (type === 'CNAME' && accepted.some((a) => a.name === name && a.type !== 'CNAME')) {
      warnings.push(`zone ${zone}: CNAME ${name} from ${owner} rejected (other records exist at that name)`);
      continue;
    }
    if (type !== 'CNAME' && accepted.some((a) => a.name === name && a.type === 'CNAME')) {
      warnings.push(`zone ${zone}: record ${name} ${type} from ${owner} rejected (CNAME exists at that name)`);
      continue;
    }
    const entry: AcceptedRecord = { name, type, rendered, ttl: clampTtl(rec.ttl, defaultTtl), owner };
    if (!prior) seen.set(key, entry);
    if (!accepted.some((a) => a.name === name && a.type === type && a.rendered === rendered)) {
      accepted.push(entry);
    }
  }
  return accepted.sort((a, b) =>
    a.name === b.name ? (a.type === b.type ? a.rendered.localeCompare(b.rendered) : a.type.localeCompare(b.type)) : a.name.localeCompare(b.name),
  );
}

function renderZoneFile(
  zone: string,
  records: AcceptedRecord[],
  serial: number,
  defaultTtl: number,
  soa: DnsAuthorityConfig['soa'],
): string {
  const mname = soa?.mname && isHostname(soa.mname) ? `${normalizeZoneName(soa.mname)}.` : `ns1.${zone}.`;
  const rname = soa?.rname && isHostname(soa.rname) ? `${normalizeZoneName(soa.rname)}.` : `hostmaster.${zone}.`;
  const lines = [
    `; Zone ${zone} - managed by Axonwall dns-authority plugin. Do not edit.`,
    `$ORIGIN ${zone}.`,
    `$TTL ${defaultTtl}`,
    `@ IN SOA ${mname} ${rname} ( ${serial} ${soa?.refresh ?? 3600} ${soa?.retry ?? 600} ${soa?.expire ?? 604800} ${soa?.minimum ?? 300} )`,
  ];
  if (!records.some((r) => r.name === '@' && r.type === 'NS')) {
    lines.push(`@ ${defaultTtl} IN NS ${mname}`);
  }
  for (const r of records) {
    lines.push(`${r.name} ${r.ttl} IN ${r.type} ${r.rendered}`);
  }
  return lines.join('\n') + '\n';
}

export function compileDnsAuthority(
  config?: DnsAuthorityConfig,
  opts: DnsAuthorityCompileOptions = {},
): CompiledDnsAuthority | null {
  if (!config || !config.enabled) return null;
  const warnings: string[] = [];
  const port =
    Number.isInteger(config.listenPort) && (config.listenPort as number) >= 1 && (config.listenPort as number) <= 65535
      ? (config.listenPort as number)
      : DNS_AUTHORITY_DEFAULT_PORT;
  const defaultTtl = clampTtl(config.defaultTtl, 3600);
  const serial = Number.isInteger(opts.serial) && (opts.serial as number) > 0 ? (opts.serial as number) : 1;
  if (serial === 1 && opts.serial === undefined) {
    warnings.push('SOA serial defaulted to 1; the daemon must supply a persisted, increasing serial');
  }
  const keyName = /^[a-z0-9-]+$/i.test(config.tsigKeyName ?? '') ? (config.tsigKeyName as string) : 'axonwall-ddns';
  const tsigSecret =
    typeof opts.tsigSecret === 'string' && TSIG_SECRET_RE.test(opts.tsigSecret) && opts.tsigSecret.length >= 24
      ? opts.tsigSecret
      : null;
  if (opts.tsigSecret !== undefined && tsigSecret === null) {
    warnings.push('TSIG secret supplied by the daemon is not valid base64 of sufficient length; dynamic update is fail-closed');
  }

  // Static zones (naming policy enforced here as well as in DesiredState
  // validation: the compiler is the last gate before named.conf).
  const staticZones: string[] = [];
  const zoneRecords = new Map<string, DnsRecordDeclaration[]>();
  for (const zoneCfg of config.zones ?? []) {
    const zone = normalizeZoneName(String(zoneCfg.name ?? ''));
    const problem = zoneNameProblem(zone);
    if (problem) {
      warnings.push(`zone ${JSON.stringify(zoneCfg.name)} rejected: ${problem}`);
      continue;
    }
    if (zoneRecords.has(zone)) {
      warnings.push(`zone ${zone} declared twice; keeping the first declaration`);
      continue;
    }
    staticZones.push(zone);
    zoneRecords.set(zone, [...(zoneCfg.records ?? [])]);
  }

  // Record declarations from other plugins, routed to their zone.
  for (const decl of opts.declarations ?? []) {
    const owner = decl.owner ?? 'unknown';
    let zone = decl.zone ? normalizeZoneName(decl.zone) : null;
    if (!zone) {
      const fqdn = normalizeZoneName(String(decl.name ?? ''));
      zone =
        staticZones
          .filter((z) => fqdn === z || fqdn.endsWith(`.${z}`))
          .sort((a, b) => b.length - a.length)[0] ?? null;
    }
    if (!zone || !zoneRecords.has(zone)) {
      warnings.push(`record declaration ${decl.name} ${decl.type} from ${owner} has no matching static zone; dropped`);
      continue;
    }
    zoneRecords.get(zone)?.push(decl);
  }

  // Dynamic zones: subdomain under every static zone + reverse zones.
  const dynamicZones: string[] = [];
  const dynamicLabel = (config.dynamicSubdomain ?? 'dhcp').trim().toLowerCase();
  if (dynamicLabel) {
    if (!LABEL_RE.test(dynamicLabel)) {
      warnings.push(`dynamicSubdomain ${JSON.stringify(config.dynamicSubdomain)} is not a valid label; dynamic subdomain disabled`);
    } else if (staticZones.length === 0) {
      warnings.push('dynamic subdomain requested but no static zone is configured; dynamic subdomain disabled');
    } else {
      for (const zone of staticZones) dynamicZones.push(`${dynamicLabel}.${zone}`);
    }
  }
  for (const raw of config.reverseZones ?? []) {
    const zone = normalizeZoneName(String(raw));
    const problem = zoneNameProblem(zone);
    if (problem) {
      warnings.push(`reverse zone ${JSON.stringify(raw)} rejected: ${problem}`);
      continue;
    }
    if (!dynamicZones.includes(zone)) dynamicZones.push(zone);
  }

  const secondaries = (config.secondaryServers ?? []).filter((ip) => IPV4_RE.test(ip) || IPV6_RE.test(ip));
  for (const ip of config.secondaryServers ?? []) {
    if (!secondaries.includes(ip)) warnings.push(`secondary server ${JSON.stringify(ip)} is not an IP address; ignored`);
  }
  const allowQuery = (config.allowQueryNetworks ?? []).filter((n) => CIDR_RE.test(n) || IPV4_RE.test(n));
  for (const n of config.allowQueryNetworks ?? []) {
    if (!allowQuery.includes(n)) warnings.push(`allowQueryNetworks entry ${JSON.stringify(n)} is not a CIDR/IP; ignored`);
  }

  const ddnsEnabled = dynamicZones.length > 0 && tsigSecret !== null;
  if (dynamicZones.length > 0 && tsigSecret === null) {
    warnings.push(
      'dynamic zones configured but no daemon-persisted TSIG secret was supplied; RFC 2136 update is fail-closed (no update-policy, no Kea D2 config)',
    );
  }

  const allowTransfer =
    secondaries.length > 0
      ? `allow-transfer { ${tsigSecret ? `key "${keyName}"; ` : ''}${secondaries.map((ip) => `${ip};`).join(' ')} };`
      : 'allow-transfer { none; };';
  const notifyLines =
    secondaries.length > 0
      ? ['notify explicit;', `also-notify { ${secondaries.map((ip) => `${ip};`).join(' ')} };`]
      : ['notify no;'];

  const conf: string[] = [
    '// /etc/bind/named.conf - managed by Axonwall dns-authority plugin. Do not edit.',
    '// Authoritative-only: recursion is refused; Unbound is the client-facing resolver',
    `// and forwards internal zones to this side port (${port}).`,
    'options {',
    `\tlisten-on port ${port} { any; };`,
    `\tlisten-on-v6 port ${port} { any; };`,
    '\trecursion no;',
    '\tallow-recursion { none; };',
    '\tallow-query-cache { none; };',
    `\tallow-query { localhost; localnets; ${allowQuery.map((n) => `${n};`).join(' ')} };`,
    '\tdnssec-validation no;',
    '\tauth-nxdomain no;',
    '\tversion "none";',
    '\thostname "none";',
    `\tdirectory "${DNS_AUTHORITY_ZONE_DIR}";`,
    '};',
    '',
  ];
  if (tsigSecret) {
    conf.push(
      `key "${keyName}" {`,
      '\talgorithm hmac-sha256;',
      `\tsecret "${tsigSecret}";`,
      '};',
      '',
    );
  }

  const staticZoneFiles: CompiledDnsFile[] = [];
  for (const zone of staticZones) {
    const records = collectZoneRecords(zone, zoneRecords.get(zone) ?? [], defaultTtl, warnings);
    const path = `${DNS_AUTHORITY_ZONE_DIR}/db.${zone}`;
    staticZoneFiles.push({ path, content: renderZoneFile(zone, records, serial, defaultTtl, config.soa) });
    conf.push(
      `zone "${zone}" {`,
      '\ttype primary;',
      `\tfile "${path}";`,
      `\t${allowTransfer}`,
      ...notifyLines.map((l) => `\t${l}`),
      '};',
      '',
    );
  }

  const seedZoneFiles: CompiledDnsFile[] = [];
  for (const zone of dynamicZones) {
    const path = `${DNS_AUTHORITY_DYNAMIC_DIR}/db.${zone}`;
    seedZoneFiles.push({
      path,
      content: renderZoneFile(zone, [], 1, 300, config.soa).replace(
        'managed by Axonwall dns-authority plugin. Do not edit.',
        'seeded by Axonwall dns-authority plugin; BIND journal owns this zone. Do not edit or regenerate.',
      ),
    });
    conf.push(
      `zone "${zone}" {`,
      '\ttype primary;',
      `\tfile "${path}";`,
      `\tjournal "${path}.jnl";`,
      ...(ddnsEnabled ? [`\tupdate-policy { grant "${keyName}" zonesub ANY; };`] : []),
      `\t${allowTransfer}`,
      ...notifyLines.map((l) => `\t${l}`),
      '};',
      '',
    );
  }

  let keaDdnsConf: string | null = null;
  if (ddnsEnabled) {
    const ddnsDomain = (name: string) => ({
      name: `${name}.`,
      'key-name': keyName,
      'dns-servers': [{ 'ip-address': '127.0.0.1', port }],
    });
    keaDdnsConf =
      JSON.stringify(
        {
          DhcpDdns: {
            'ip-address': '127.0.0.1',
            port: 53001,
            'dns-server-timeout': 500,
            'ncr-protocol': 'UDP',
            'ncr-format': 'JSON',
            'tsig-keys': [{ name: keyName, algorithm: 'HMAC-SHA256', secret: tsigSecret }],
            'forward-ddns': {
              'ddns-domains': dynamicZones.filter((z) => !isReverseZone(z)).map(ddnsDomain),
            },
            'reverse-ddns': {
              'ddns-domains': dynamicZones.filter(isReverseZone).map(ddnsDomain),
            },
          },
        },
        null,
        2,
      ) + '\n';
  }

  return {
    namedConf: conf.join('\n'),
    staticZoneFiles,
    seedZoneFiles,
    keaDdnsConf,
    warnings,
    staticZones,
    dynamicZones,
  };
}

// --- Compiler hook (template/decknexus structural stand-ins) ---

type DesiredState = Record<string, unknown> & { dnsAuthority?: DnsAuthorityConfig };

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

interface NftPluginHook {
  pluginId: string;
  source: { repo: string; url?: string; ref?: string; official: boolean };
  compileNftRules?: (state: DesiredState) => NftRulesContribution;
  compileFiles?: (state: DesiredState) => NftHookFiles;
}

/**
 * Hook contribution. Note what is NOT here: seed zone files and the
 * TSIG secret. Both need daemon mediation (write-if-absent for seeds,
 * persisted secret for TSIG), so the daemon calls compileDnsAuthority
 * directly with those inputs; the hook emits the secret-free,
 * regenerable subset. nft: the BIND side port is deliberately not
 * opened to any zone by default -- Unbound reaches it on loopback,
 * and secondary/DDNS exposure is a monorepo nft decision.
 */
export const dnsAuthorityHook: NftPluginHook = {
  pluginId: 'dns-authority',
  source: { repo: 'axonwall/plugins', official: true },
  compileNftRules() {
    return { sets: [], rules: [] };
  },
  compileFiles(state) {
    const compiled = compileDnsAuthority(state.dnsAuthority);
    if (!compiled) return { files: [] };
    return {
      files: [
        { path: '/etc/bind/named.conf', content: compiled.namedConf, fileMode: 0o644 },
        ...compiled.staticZoneFiles.map((f) => ({ ...f, fileMode: 0o644 })),
      ],
      reloadServices: ['bind9'],
      warnings: compiled.warnings,
    };
  },
};
