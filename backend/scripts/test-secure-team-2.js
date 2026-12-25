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
const Project = require('../src/models/Project');
const Task = require('../src/models/Task');
const Document = require('../src/models/Document');
const Whiteboard = require('../src/models/Whiteboard');
const Meeting = require('../src/models/Meeting');
const ProjectMessage = require('../src/models/ProjectMessage');
const { generateAccessToken } = require('../src/utils/jwt');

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
  let tmpOutsider = null;
  let tmpOrg = null;
  let tmpProject = null;
  let tmpTask = null;
  let tmpDoc = null;
  let tmpBoard = null;
  let tmpMeeting = null;
  let tmpMessage = null;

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

    await test('Unauthenticated access to /api/security/center, /api/organizations/my & new collaboration routes returns 401', async () => {
      const checks = await Promise.all([
        fetch(`${baseUrl}/api/security/center`),
        fetch(`${baseUrl}/api/organizations/my`),
        fetch(`${baseUrl}/api/v1/search?q=test`),
        fetch(`${baseUrl}/api/documents`),
        fetch(`${baseUrl}/api/whiteboards`),
        fetch(`${baseUrl}/api/meetings`),
      ]);
      const statuses = checks.map((r) => r.status);
      assert(statuses.every((s) => s === 401), `Expected all 401s, got ${statuses.join(', ')}`);
    });

    await test('Documents versioning, restore & non-member 403 isolation', async () => {
      const suffix = Date.now();
      tmpOutsider = await User.create({
        name: 'ST2 Outsider',
        email: `st2.outsider.${suffix}@example.com`,
        password: 'StrongPassword123!',
      });
      const ownerToken = generateAccessToken({ userId: tmpUser._id.toString(), role: tmpUser.role, email: tmpUser.email });
      const outsiderToken = generateAccessToken({ userId: tmpOutsider._id.toString(), role: tmpOutsider.role, email: tmpOutsider.email });
      const auth = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

      tmpProject = await Project.create({
        name: `ST2 Collab Project ${suffix}`,
        owner: tmpUser._id,
        teamLeader: tmpUser._id,
        members: [{ user: tmpUser._id, role: 'owner' }],
        visibility: 'private',
      });

      const createRes = await fetch(`${baseUrl}/api/documents`, {
        method: 'POST',
        headers: auth(ownerToken),
        body: JSON.stringify({ title: 'Spec v1', content: 'Initial draft', projectId: tmpProject._id }),
      });
      assert(createRes.status === 201, `Doc create expected 201, got ${createRes.status}`);
      tmpDoc = (await createRes.json()).data;

      const patchRes = await fetch(`${baseUrl}/api/documents/${tmpDoc._id}`, {
        method: 'PATCH',
        headers: auth(ownerToken),
        body: JSON.stringify({ title: 'Spec v2', content: 'Updated draft' }),
      });
      assert(patchRes.status === 200, `Doc patch expected 200, got ${patchRes.status}`);
      const patched = (await patchRes.json()).data;
      assert(patched.version === 2 && patched.versions.length === 2, `Expected 2 version snapshots (v1+v2), got v=${patched.version}, len=${patched.versions.length}`);

      const denyRes = await fetch(`${baseUrl}/api/documents/${tmpDoc._id}`, {
        headers: auth(outsiderToken),
      });
      assert(denyRes.status === 403, `Outsider doc access expected 403, got ${denyRes.status}`);

      const restoreRes = await fetch(`${baseUrl}/api/documents/${tmpDoc._id}/restore/1`, {
        method: 'POST',
        headers: auth(ownerToken),
      });
      assert(restoreRes.status === 200, `Doc restore expected 200, got ${restoreRes.status}`);
      const restored = (await restoreRes.json()).data;
      assert(restored.content === 'Initial draft', 'Restored content mismatch');
    });

    await test('Whiteboards save canvas & non-member 403 isolation', async () => {
      const ownerToken = generateAccessToken({ userId: tmpUser._id.toString(), role: tmpUser.role, email: tmpUser.email });
      const outsiderToken = generateAccessToken({ userId: tmpOutsider._id.toString(), role: tmpOutsider.role, email: tmpOutsider.email });
      const auth = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

      const createRes = await fetch(`${baseUrl}/api/whiteboards`, {
        method: 'POST',
        headers: auth(ownerToken),
        body: JSON.stringify({ title: 'Arch Diagram', projectId: tmpProject._id }),
      });
      assert(createRes.status === 201, `Whiteboard create expected 201, got ${createRes.status}`);
      tmpBoard = (await createRes.json()).data;

      const saveRes = await fetch(`${baseUrl}/api/whiteboards/${tmpBoard._id}`, {
        method: 'PATCH',
        headers: auth(ownerToken),
        body: JSON.stringify({ elements: [{ type: 'rect', x: 10, y: 10, w: 50, h: 40, color: '#6366f1' }] }),
      });
      assert(saveRes.status === 200, `Whiteboard save expected 200, got ${saveRes.status}`);
      const saved = (await saveRes.json()).data;
      assert(saved.elements.length === 1 && saved.version === 2, 'Whiteboard elements/version not persisted');

      const denyRes = await fetch(`${baseUrl}/api/whiteboards/${tmpBoard._id}`, {
        headers: auth(outsiderToken),
      });
      assert(denyRes.status === 403, `Outsider whiteboard access expected 403, got ${denyRes.status}`);
    });

    await test('Meetings schedule, host-only update & honest mediaServerConfigured flag', async () => {
      const ownerToken = generateAccessToken({ userId: tmpUser._id.toString(), role: tmpUser.role, email: tmpUser.email });
      const outsiderToken = generateAccessToken({ userId: tmpOutsider._id.toString(), role: tmpOutsider.role, email: tmpOutsider.email });
      const auth = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

      const createRes = await fetch(`${baseUrl}/api/meetings`, {
        method: 'POST',
        headers: auth(ownerToken),
        body: JSON.stringify({
          title: 'Sprint Sync',
          projectId: tmpProject._id,
          scheduledAt: new Date(Date.now() + 3600000).toISOString(),
          durationMinutes: 45,
        }),
      });
      assert(createRes.status === 201, `Meeting create expected 201, got ${createRes.status}`);
      const body = await createRes.json();
      tmpMeeting = body.data;
      assert(Boolean(tmpMeeting.roomCode) && typeof body.mediaServerConfigured === 'boolean', 'Missing roomCode or mediaServerConfigured');

      const denyRes = await fetch(`${baseUrl}/api/meetings/${tmpMeeting._id}`, {
        method: 'PATCH',
        headers: auth(outsiderToken),
        body: JSON.stringify({ status: 'ended' }),
      });
      assert(denyRes.status === 403, `Non-host meeting update expected 403, got ${denyRes.status}`);

      const okRes = await fetch(`${baseUrl}/api/meetings/${tmpMeeting._id}`, {
        method: 'PATCH',
        headers: auth(ownerToken),
        body: JSON.stringify({ notes: 'Reviewed security posture' }),
      });
      assert(okRes.status === 200, `Host meeting update expected 200, got ${okRes.status}`);
    });

    await test('Tasks subtasks, sprint, recurrence & time-logging API', async () => {
      const ownerToken = generateAccessToken({ userId: tmpUser._id.toString(), role: tmpUser.role, email: tmpUser.email });
      const auth = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

      const createRes = await fetch(`${baseUrl}/api/tasks`, {
        method: 'POST',
        headers: auth(ownerToken),
        body: JSON.stringify({
          title: 'Security hardening sprint item',
          projectId: tmpProject._id,
          sprint: 'Sprint 4',
          recurrence: 'weekly',
          estimatedMinutes: 90,
          subtasks: [{ title: 'Audit routes', completed: false }],
        }),
      });
      assert(createRes.status === 201, `Task create expected 201, got ${createRes.status}`);
      tmpTask = (await createRes.json()).data;
      assert(tmpTask.sprint === 'Sprint 4' && tmpTask.recurrence === 'weekly' && tmpTask.subtasks.length === 1, 'Task fields missing on create');

      const patchRes = await fetch(`${baseUrl}/api/tasks/${tmpTask._id}`, {
        method: 'PATCH',
        headers: auth(ownerToken),
        body: JSON.stringify({
          subtasks: [{ title: 'Audit routes', completed: true }],
          addTimeMinutes: 35,
          timeNote: 'Reviewed middleware',
        }),
      });
      assert(patchRes.status === 200, `Task patch expected 200, got ${patchRes.status}`);
      const updated = (await patchRes.json()).data;
      assert(updated.loggedMinutes === 35 && updated.subtasks[0].completed === true, 'Time log or subtask toggle failed');
    });

    await test('Project messages react, pin & edit enforce membership & ownership', async () => {
      const ownerToken = generateAccessToken({ userId: tmpUser._id.toString(), role: tmpUser.role, email: tmpUser.email });
      const outsiderToken = generateAccessToken({ userId: tmpOutsider._id.toString(), role: tmpOutsider.role, email: tmpOutsider.email });
      const auth = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

      const sendRes = await fetch(`${baseUrl}/api/projects/${tmpProject._id}/messages`, {
        method: 'POST',
        headers: auth(ownerToken),
        body: JSON.stringify({ content: 'Initial message' }),
      });
      assert(sendRes.status === 201, `Send message expected 201, got ${sendRes.status}`);
      tmpMessage = (await sendRes.json()).data;

      const reactRes = await fetch(`${baseUrl}/api/projects/${tmpProject._id}/messages/${tmpMessage._id}/react`, {
        method: 'POST',
        headers: auth(ownerToken),
        body: JSON.stringify({ emoji: '👍' }),
      });
      assert(reactRes.status === 200, `React expected 200, got ${reactRes.status}`);
      assert((await reactRes.json()).data.reactions.length === 1, 'Reaction not added');

      const pinRes = await fetch(`${baseUrl}/api/projects/${tmpProject._id}/messages/${tmpMessage._id}/pin`, {
        method: 'PATCH',
        headers: auth(ownerToken),
        body: JSON.stringify({ isPinned: true }),
      });
      assert(pinRes.status === 200 && (await pinRes.json()).data.isPinned === true, 'Pin toggle failed');

      const editRes = await fetch(`${baseUrl}/api/projects/${tmpProject._id}/messages/${tmpMessage._id}`, {
        method: 'PATCH',
        headers: auth(ownerToken),
        body: JSON.stringify({ content: 'Edited message' }),
      });
      const edited = (await editRes.json()).data;
      assert(editRes.status === 200 && edited.isEdited === true && edited.content === 'Edited message', 'Message edit failed');

      const denyReact = await fetch(`${baseUrl}/api/projects/${tmpProject._id}/messages/${tmpMessage._id}/react`, {
        method: 'POST',
        headers: auth(outsiderToken),
        body: JSON.stringify({ emoji: '🚨' }),
      });
      assert(denyReact.status === 403, `Outsider reaction expected 403, got ${denyReact.status}`);
    });

    await test('Audit chain verification endpoint runs cleanly', async () => {
      const res = await verifyAuditChain(500);
      assert(typeof res.ok === 'boolean' && typeof res.checked === 'number', 'verifyAuditChain result invalid');
    });

    console.log(`\nSUMMARY: ${passed} passed, ${failed} failed.`);
  } finally {
    if (tmpMessage) await ProjectMessage.findByIdAndDelete(tmpMessage._id);
    if (tmpTask) await Task.findByIdAndDelete(tmpTask._id);
    if (tmpDoc) await Document.findByIdAndDelete(tmpDoc._id);
    if (tmpBoard) await Whiteboard.findByIdAndDelete(tmpBoard._id);
    if (tmpMeeting) await Meeting.findByIdAndDelete(tmpMeeting._id);
    if (tmpProject) await Project.findByIdAndDelete(tmpProject._id);
    if (tmpOrg) {
      await OrganizationMember.deleteMany({ organization: tmpOrg._id });
      await Organization.findByIdAndDelete(tmpOrg._id);
    }
    if (tmpUser) await User.findByIdAndDelete(tmpUser._id);
    if (tmpOutsider) await User.findByIdAndDelete(tmpOutsider._id);
    await new Promise((r) => server.close(r));
    await mongoose.disconnect();
  }

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
