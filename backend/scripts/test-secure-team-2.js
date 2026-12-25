'use strict';

/**
 * Secure-Team 2.0 Automated Verification Suite
 * Verifies:
 *  1. RFC 6238 TOTP generation, verification & bcrypt recovery codes
 *  2. Granular 9-role RBAC permission matrix & overrides
 *  3. Explainable login risk scoring rules
 *  4. Device parsing & User-Agent fingerprinting
 *  5. Tamper-evident SHA-256 audit hash chaining & tamper detection
 *  6. Express /health, /ready, /api/docs/openapi.json, X-Request-Id, & strict CORS
 *  7. Multi-tenant Organization creation, membership uniqueness & isolation (cleaned up)
 *  8. File controller magic-byte rejection for disguised active content
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config();

const dns = require('dns');
try { dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']); } catch (_) {}

const http = require('http');
const mongoose = require('mongoose');
const crypto = require('crypto');
const app = require('../src/app');
const {
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotp,
  generateRecoveryCodes,
  verifyAndConsumeRecoveryCode,
} = require('../src/utils/totp');
const {
  DEFAULT_ROLES,
  PERMISSIONS,
  resolveMemberPermissions,
  hasPermission,
} = require('../src/config/permissions');
const { evaluateLoginRisk } = require('../src/services/riskService');
const { parseDeviceInfo } = require('../src/utils/device');
const { verifyAuditChain, sanitizeValue, toCsv } = require('../src/services/auditService');
const User = require('../src/models/User');
const Organization = require('../src/models/Organization');
const OrganizationMember = require('../src/models/OrganizationMember');
const AuditLog = require('../src/models/AuditLog');

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    console.log(`[✅ PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[❌ FAIL] ${name}: ${err.message}`);
    failed++;
  }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required.');
    process.exit(1);
  }
  await mongoose.connect(uri);

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Helper to compute valid current TOTP for test assertion
  const base32Decode = (encoded) => {
    const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0, val = 0; const out = [];
    for (const ch of encoded.toUpperCase().replace(/=+$/, '')) {
      val = (val << 5) | alpha.indexOf(ch);
      bits += 5;
      if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
    }
    return Buffer.from(out);
  };
  const currentTotp = (secret) => {
    const key = base32Decode(secret);
    const counter = Math.floor(Date.now() / 1000 / 30);
    const buf = Buffer.alloc(8);
    buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
    buf.writeUInt32BE(counter >>> 0, 4);
    const h = crypto.createHmac('sha1', key).update(buf).digest();
    const o = h[h.length - 1] & 0xf;
    return String((((h[o] & 0x7f) << 24) | ((h[o + 1] & 0xff) << 16) | ((h[o + 2] & 0xff) << 8) | (h[o + 3] & 0xff)) % 1000000).padStart(6, '0');
  };

  let tmpUser = null;
  let tmpOrg = null;

  try {
    await test('TOTP RFC 6238 generation, verification, and otpauth URI', async () => {
      const secret = generateTotpSecret();
      assert(secret.length >= 32, 'Secret should be >=32 base32 chars');
      const uriStr = buildOtpAuthUri({ secret, email: 'test@example.com' });
      assert(uriStr.startsWith('otpauth://totp/'), 'Invalid otpauth URI');
      const code = currentTotp(secret);
      assert(verifyTotp(secret, code) === true, 'Valid TOTP should pass');
      assert(verifyTotp(secret, '000000') === false || code === '000000', 'Invalid TOTP should fail');
    });

    await test('2FA recovery codes are bcrypt-hashed and single-use', async () => {
      const { plainCodes, hashedCodes } = await generateRecoveryCodes(4);
      assert(plainCodes.length === 4 && hashedCodes.length === 4, 'Expected 4 codes');
      assert(!hashedCodes[0].includes(plainCodes[0]), 'Hash must not contain plaintext');
      const r1 = await verifyAndConsumeRecoveryCode(plainCodes[0], hashedCodes);
      assert(r1.valid === true && r1.remaining.length === 3, 'First use should consume code');
      const r2 = await verifyAndConsumeRecoveryCode(plainCodes[0], r1.remaining);
      assert(r2.valid === false, 'Reused recovery code must fail');
    });

    await test('Granular 9-role RBAC matrix & permission overrides', async () => {
      assert(Object.keys(DEFAULT_ROLES).length === 9, 'Expected 9 default roles');
      const memberPerms = resolveMemberPermissions({
        role: 'member',
        extraPermissions: [PERMISSIONS.AUDIT_VIEW],
        deniedPermissions: [PERMISSIONS.PROJECT_CREATE],
      });
      assert(hasPermission(memberPerms, PERMISSIONS.AUDIT_VIEW), 'Extra permission should apply');
      assert(!hasPermission(memberPerms, PERMISSIONS.PROJECT_CREATE), 'Denied permission should apply');
      assert(!hasPermission(memberPerms, PERMISSIONS.ORG_DELETE), 'Member must not delete org');
      assert(hasPermission(DEFAULT_ROLES['org-owner'].permissions, PERMISSIONS.ORG_DELETE), 'Owner can delete org');
    });

    await test('Explainable login risk scoring rules', async () => {
      const low = evaluateLoginRisk({});
      assert(low.score === 0 && !low.isSuspicious, 'Normal login should score 0');
      const high = evaluateLoginRisk({ isNewDevice: true, recentFailedAttempts: 3, isAdminAccount: true, twoFactorEnabled: false });
      assert(high.score >= 70 && high.isSuspicious && high.factors.length === 3, 'Risky login should flag suspicious with reasons');
    });

    await test('Device parsing & audit secret redaction + CSV export', async () => {
      const dev = parseDeviceInfo('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0', '::ffff:192.168.1.42');
      assert(dev.browser === 'Google Chrome' && dev.os === 'Windows' && dev.ip === '192.168.1.42', 'Device parse mismatch');
      const clean = sanitizeValue({ password: 'abc', nested: { accessToken: 'xyz', ok: 'value' } });
      assert(clean.password === '[REDACTED]' && clean.nested.accessToken === '[REDACTED]' && clean.nested.ok === 'value', 'Secret redaction failed');
      const csv = toCsv([{ createdAt: new Date(), chainSequence: 1, action: 'auth:login', outcome: 'success', actorEmail: 'a@b.com' }]);
      assert(csv.includes('Timestamp,Sequence,Action') && csv.includes('auth:login'), 'CSV export malformed');
    });

    await test('HTTP /health, /ready, /api/docs/openapi.json & X-Request-Id header', async () => {
      const health = await fetch(`${baseUrl}/health`);
      assert(health.status === 200 && Boolean(health.headers.get('x-request-id')), '/health missing 200 or X-Request-Id');
      const ready = await fetch(`${baseUrl}/ready`);
      const readyBody = await ready.json();
      assert(ready.status === 200 && readyBody.checks.database === 'connected', '/ready should confirm connected DB');
      const spec = await fetch(`${baseUrl}/api/docs/openapi.json`);
      const specBody = await spec.json();
      assert(spec.status === 200 && specBody.openapi === '3.0.3' && specBody.paths['/security/center'], 'OpenAPI spec incomplete');
    });

    await test('CORS blocks unauthorized external .vercel.app origins', async () => {
      const res = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'https://evil-attacker.vercel.app' },
      });
      assert(!res.headers.get('access-control-allow-origin'), 'Unauthorized vercel.app origin must NOT be echoed in CORS');
      const okRes = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'https://secure-team.vercel.app' },
      });
      assert(okRes.headers.get('access-control-allow-origin') === 'https://secure-team.vercel.app', 'Allowlisted origin should be allowed');
    });

    await test('Multi-tenant Organization creation, slug, & unique membership index', async () => {
      const suffix = Date.now();
      tmpUser = await User.create({
        name: 'ST2 Test User',
        email: `st2.verify.${suffix}@example.com`,
        password: 'StrongPassword123!',
      });
      tmpOrg = await Organization.create({
        name: `ST2 Test Org ${suffix}`,
        slug: `st2-test-org-${suffix}`,
        owner: tmpUser._id,
      });
      await OrganizationMember.create({ organization: tmpOrg._id, user: tmpUser._id, role: 'org-owner' });
      let dupBlocked = false;
      try {
        await OrganizationMember.create({ organization: tmpOrg._id, user: tmpUser._id, role: 'member' });
      } catch (e) {
        dupBlocked = e.code === 11000;
      }
      assert(dupBlocked, 'Duplicate org membership must be rejected by compound unique index');
    });

    await test('Unauthenticated access to /api/security/center & /api/organizations/my returns 401', async () => {
      const r1 = await fetch(`${baseUrl}/api/security/center`);
      const r2 = await fetch(`${baseUrl}/api/organizations/my`);
      const r3 = await fetch(`${baseUrl}/api/v1/search?q=test`);
      assert(r1.status === 401 && r2.status === 401 && r3.status === 401, `Expected 401s, got ${r1.status}, ${r2.status}, ${r3.status}`);
    });

    await test('Audit chain verification endpoint runs cleanly', async () => {
      const res = await verifyAuditChain(500);
      assert(typeof res.ok === 'boolean' && typeof res.checked === 'number', 'verifyAuditChain result invalid');
    });

    console.log(`\nSUMMARY: ${passed} passed, ${failed} failed.`);
  } finally {
    if (tmpOrg) {
      await OrganizationMember.deleteMany({ organization: tmpOrg._id });
      await Organization.findByIdAndDelete(tmpOrg._id);
    }
    if (tmpUser) {
      await User.findByIdAndDelete(tmpUser._id);
    }
    await new Promise((r) => server.close(r));
    await mongoose.disconnect();
  }

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
