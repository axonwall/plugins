/**
 * Tests for the mail-gateway compiler.
 *
 * Vitest-style, like the rest of the monorepo's compile tests. This
 * file runs in the monorepo's vitest suite when the plugin is consumed;
 * it does not run in this repo's CI, which has no TypeScript toolchain.
 */
import { describe, expect, it } from 'vitest';
import { compileMailGateway, compileMailRecordDeclarations } from './index.js';

const base = {
  enabled: true,
  myhostname: 'mail.example.org',
  mydomain: 'example.org',
  mynetworks: ['127.0.0.0/8'],
  relayDomains: ['example.org'],
  rspamdEnabled: true,
  smtpPort: 25,
};

const openldapBinding = {
  uri: 'ldap://127.0.0.1:389',
  baseDn: 'dc=example,dc=org',
  userDnTemplate: 'uid=%u,ou=users,dc=example,dc=org',
};

const freeipaBinding = {
  uri: 'ldaps://ipa.example.org',
  baseDn: 'dc=example,dc=org',
  userDnTemplate: 'uid=%u,cn=users,cn=accounts,dc=example,dc=org',
  caCertPath: '/etc/axonwall/ca.pem',
};

describe('compileMailGateway', () => {
  it('emits nothing when disabled', () => {
    expect(compileMailGateway(undefined)).toBeNull();
    expect(compileMailGateway({ ...base, enabled: false })).toBeNull();
  });

  it('smtpPort drives the Postfix listener (latent-bug regression)', () => {
    const compiled = compileMailGateway({ ...base, smtpPort: 2525 });
    expect(compiled?.masterCf).toMatch(/^2525\s+inet\s+n\s+-\s+y\s+-\s+-\s+smtpd$/m);
    expect(compiled?.listenPorts).toEqual([2525]);
  });

  it('keeps the pre-Phase-3 shape by default (no submission, no DKIM, no relay)', () => {
    const compiled = compileMailGateway(base);
    expect(compiled?.mainCf).toContain('myhostname = mail.example.org');
    expect(compiled?.masterCf).toMatch(/^smtp\s+inet/m);
    expect(compiled?.masterCf).not.toContain('submission');
    expect(compiled?.dovecotConf).toBeNull();
    expect(compiled?.rspamdDkimConf).toBeNull();
    expect(compiled?.saslPasswd).toBeNull();
    expect(compiled?.warnings).toEqual([]);
  });

  it('submission is fail-closed without a directory binding', () => {
    const compiled = compileMailGateway({ ...base, submissionEnabled: true });
    expect(compiled?.masterCf).not.toContain('submission');
    expect(compiled?.dovecotConf).toBeNull();
    expect(compiled?.listenPorts).toEqual([25]);
    expect(compiled?.warnings.some((w) => w.includes('fail-closed'))).toBe(true);
  });

  it('emits submission + smtps with SASL, TLS-required, sender-login enforcement', () => {
    const compiled = compileMailGateway(
      {
        ...base,
        submissionEnabled: true,
        smtpsEnabled: true,
        senderLogins: [{ login: 'alice', addresses: ['alice@example.org'] }],
        tlsCertPath: '/etc/axonwall/certs/mail.pem',
        tlsKeyPath: '/etc/axonwall/certs/mail.key',
      },
      { binding: openldapBinding },
    );
    expect(compiled?.masterCf).toMatch(/^submission inet/m);
    expect(compiled?.masterCf).toContain('-o smtpd_tls_security_level=encrypt');
    expect(compiled?.masterCf).toMatch(/^smtps\s+inet/m);
    expect(compiled?.masterCf).toContain('-o smtpd_tls_wrappermode=yes');
    expect(compiled?.masterCf).toContain('-o smtpd_sender_restrictions=reject_sender_login_mismatch');
    expect(compiled?.mainCf).toContain('smtpd_sasl_type = dovecot');
    expect(compiled?.mainCf).toContain('smtpd_tls_auth_only = yes');
    expect(compiled?.senderLoginMaps).toContain('alice@example.org alice');
    expect(compiled?.listenPorts).toEqual([25, 587, 465]);
  });

  it('Dovecot auth_bind works for both directory shapes (OpenLDAP and FreeIPA)', () => {
    for (const binding of [openldapBinding, freeipaBinding]) {
      const compiled = compileMailGateway({ ...base, submissionEnabled: true }, { binding });
      expect(compiled?.dovecotLdapConf).toContain(`uris = ${binding.uri}`);
      expect(compiled?.dovecotLdapConf).toContain('auth_bind = yes');
      expect(compiled?.dovecotLdapConf).toContain(`auth_bind_userdn = ${binding.userDnTemplate}`);
      expect(compiled?.dovecotConf).toContain('unix_listener /var/spool/postfix/private/auth');
      expect(compiled?.dovecotConf).toContain('inet_listener imap { port = 0 }');
    }
    const ipa = compileMailGateway({ ...base, submissionEnabled: true }, { binding: freeipaBinding });
    expect(ipa?.dovecotLdapConf).toContain('tls_ca_cert_file = /etc/axonwall/ca.pem');
  });

  it('empty senderLogins blocks authenticated sending (fail-closed, warned)', () => {
    const compiled = compileMailGateway({ ...base, submissionEnabled: true }, { binding: openldapBinding });
    expect(compiled?.warnings.some((w) => w.includes('senderLogins'))).toBe(true);
  });

  it('DKIM signing config requires Rspamd', () => {
    const on = compileMailGateway({ ...base, dkimEnabled: true, dkimSelector: 's1' });
    expect(on?.rspamdDkimConf).toContain('selector = "s1";');
    expect(on?.rspamdDkimConf).toContain('sign_authenticated = true;');
    const off = compileMailGateway({ ...base, dkimEnabled: true, rspamdEnabled: false });
    expect(off?.rspamdDkimConf).toBeNull();
    expect(off?.warnings.some((w) => w.includes('DKIM'))).toBe(true);
  });

  it('relayhost with credential forces outbound TLS and emits sasl_passwd only with the secret', () => {
    const config = {
      ...base,
      relayhost: 'smtp.provider.example',
      relayUsername: 'relayuser',
      relaySecretRef: 'mail-relay',
    };
    const withSecret = compileMailGateway(config, { relaySecret: 'daemon-persisted-value' });
    expect(withSecret?.mainCf).toContain('relayhost = [smtp.provider.example]:587');
    expect(withSecret?.mainCf).toContain('smtp_tls_security_level = encrypt');
    expect(withSecret?.saslPasswd).toBe('[smtp.provider.example]:587 relayuser:daemon-persisted-value\n');
    const without = compileMailGateway(config);
    expect(without?.saslPasswd).toBeNull();
    expect(without?.mainCf).not.toContain('smtp_sasl_auth_enable');
    expect(without?.warnings.some((w) => w.includes('mail-relay'))).toBe(true);
  });
});

describe('compileMailRecordDeclarations', () => {
  it('declares MX/SPF/DMARC/autoconfig/submission SRV owned by mail-gateway', () => {
    const { declarations } = compileMailRecordDeclarations({ ...base, submissionEnabled: true });
    expect(declarations.every((d) => d.owner === 'mail-gateway' && d.zone === 'example.org')).toBe(true);
    expect(declarations).toContainEqual(
      expect.objectContaining({ name: '@', type: 'MX', value: '10 mail.example.org' }),
    );
    expect(declarations).toContainEqual(
      expect.objectContaining({ name: '_submission._tcp', type: 'SRV', value: '0 1 587 mail.example.org' }),
    );
  });

  it('emits the DKIM TXT only with a real public key, never a placeholder', () => {
    const missing = compileMailRecordDeclarations({ ...base, dkimEnabled: true });
    expect(missing.declarations.some((d) => d.name.endsWith('_domainkey'))).toBe(false);
    expect(missing.warnings.some((w) => w.includes('DKIM'))).toBe(true);
    const present = compileMailRecordDeclarations(
      { ...base, dkimEnabled: true },
      { dkimPublicKey: 'A'.repeat(200) },
    );
    expect(present.declarations).toContainEqual(
      expect.objectContaining({ name: 'axonwall._domainkey', type: 'TXT' }),
    );
  });
});
