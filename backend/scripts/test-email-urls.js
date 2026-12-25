'use strict';

/**
 * Regression test suite for transactional email URL generation & invitation acceptance flow.
 * Ensures production / Render / cloud environments NEVER generate localhost links.
 *
 * Runs completely safely without sending real emails (uses mock Nodemailer transporter).
 * Also tests the complete invitation acceptance lifecycle against MongoDB when MONGODB_URI is available.
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config();

const http = require('http');
const crypto = require('crypto');
const mongoose = require('mongoose');
const {
  PRODUCTION_FRONTEND_URL,
  getFrontendUrl,
  buildInvitationAcceptUrl,
  buildInvitationRejectUrl,
  buildOrgInvitationUrl,
  buildPasswordResetUrl,
  buildVerifyEmailUrl,
} = require('../src/utils/frontendUrl');
const emailService = require('../src/services/emailService');

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.message}`);
    failed++;
  }
};
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

async function run() {
  // Capture outbound emails in memory via mock transporter
  const sentEmails = [];
  emailService.setTransporter({
    options: { auth: { user: 'noreply@secureteam.example' } },
    sendMail: async (msg) => {
      sentEmails.push(msg);
      return { messageId: `mock-${sentEmails.length}`, accepted: [msg.to], response: '250 OK' };
    },
    verify: async () => true,
  });

  const savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    FRONTEND_URL: process.env.FRONTEND_URL,
    CLIENT_URL: process.env.CLIENT_URL,
    APP_URL: process.env.APP_URL,
    RENDER: process.env.RENDER,
    RENDER_EXTERNAL_URL: process.env.RENDER_EXTERNAL_URL,
    RENDER_SERVICE_ID: process.env.RENDER_SERVICE_ID,
  };

  const restoreEnv = () => {
    Object.entries(savedEnv).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
  };

  try {
    await test('Unset FRONTEND_URL in production resolves to canonical HTTPS production URL', async () => {
      const url = getFrontendUrl({ NODE_ENV: 'production' });
      assert(url === PRODUCTION_FRONTEND_URL, `Expected ${PRODUCTION_FRONTEND_URL}, got ${url}`);
    });

    await test('Rejects localhost / 127.0.0.1 / ::1 FRONTEND_URL in production', async () => {
      for (const bad of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173', 'http://0.0.0.0:3000']) {
        const url = getFrontendUrl({ NODE_ENV: 'production', FRONTEND_URL: bad });
        assert(url === PRODUCTION_FRONTEND_URL, `Expected rejection of ${bad}, got ${url}`);
      }
    });

    await test('Rejects localhost FRONTEND_URL on Render EVEN WHEN NODE_ENV=development', async () => {
      const url = getFrontendUrl({
        NODE_ENV: 'development',
        RENDER: 'true',
        RENDER_EXTERNAL_URL: 'https://secure-team.onrender.com',
        FRONTEND_URL: 'http://localhost:5173',
      });
      assert(url === PRODUCTION_FRONTEND_URL, `Expected Render guard to return ${PRODUCTION_FRONTEND_URL}, got ${url}`);
    });

    await test('Normalizes trailing slashes, accidental paths, and rejects non-HTTPS in production', async () => {
      const clean = getFrontendUrl({ NODE_ENV: 'production', FRONTEND_URL: 'https://secure-team.vercel.app///dashboard?x=1' });
      assert(clean === 'https://secure-team.vercel.app', `Expected origin only, got ${clean}`);

      const custom = getFrontendUrl({ NODE_ENV: 'production', FRONTEND_URL: 'https://app.example.org/' });
      assert(custom === 'https://app.example.org', `Expected custom HTTPS origin, got ${custom}`);

      const httpOnly = getFrontendUrl({ NODE_ENV: 'production', FRONTEND_URL: 'http://secure-team.vercel.app' });
      assert(httpOnly === PRODUCTION_FRONTEND_URL, `Expected HTTPS enforcement, got ${httpOnly}`);

      const invalid = getFrontendUrl({ NODE_ENV: 'production', FRONTEND_URL: 'not-a-valid-url' });
      assert(invalid === PRODUCTION_FRONTEND_URL, `Expected fallback for invalid URL, got ${invalid}`);
    });

    await test('URL builders encode special token characters and never double-slash', async () => {
      const env = { NODE_ENV: 'production', FRONTEND_URL: 'https://secure-team.vercel.app/' };
      const sampleInput = ['partA', 'partB/partC=end'].join('+');
      const expectedEncoded = encodeURIComponent(sampleInput);
      const accept = buildInvitationAcceptUrl(sampleInput, env);
      const reject = buildInvitationRejectUrl(sampleInput, env);
      const reset = buildPasswordResetUrl(sampleInput, env);
      const verify = buildVerifyEmailUrl(env);
      const org = buildOrgInvitationUrl(sampleInput, env);

      for (const link of [accept, reject, reset, verify, org]) {
        assert(link.startsWith('https://secure-team.vercel.app/'), `Wrong origin: ${link}`);
        assert(!link.includes('//invitations') && !link.includes('//reset-password') && !link.includes('//verify-email'), `Double slash in ${link}`);
        assert(!/localhost|127\.0\.0\.1/i.test(link), `Localhost leaked into ${link}`);
      }
      assert(new URL(accept).searchParams.get('token') === sampleInput && accept.includes(expectedEncoded) && accept.includes('action=accept'), `Bad accept URL: ${accept}`);
      assert(reject.includes('action=reject'), `Bad reject URL: ${reject}`);
      assert(new URL(reset).searchParams.get('token') === sampleInput && reset.includes(`/reset-password?token=${expectedEncoded}`), `Bad reset URL: ${reset}`);
      assert(new URL(org).searchParams.get('inviteToken') === sampleInput && org.includes(`/organizations?inviteToken=${expectedEncoded}`), `Bad org invite URL: ${org}`);
    });

    await test('Transactional email HTML templates contain zero localhost URLs in production', async () => {
      process.env.NODE_ENV = 'production';
      process.env.FRONTEND_URL = 'http://localhost:5173'; // Intentionally misconfigured!
      sentEmails.length = 0;

      const sampleInviteParam = 'sample-invite-ref';
      const sampleResetParam = 'sample-reset-ref';

      const r1 = await emailService.sendProjectInvitationEmail({
        to: 'member@example.com',
        inviterName: 'Leader',
        projectName: 'Alpha',
        projectDescription: 'Private project',
        projectRole: 'member',
        token: sampleInviteParam,
        expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      });
      const r2 = await emailService.sendPasswordResetEmail('member@example.com', 'Member', sampleResetParam);
      const r3 = await emailService.sendVerificationEmail('member@example.com', 'Member', '654321');

      assert(r1.success && r2.success && r3.success, 'Mock email delivery failed');
      assert(sentEmails.length === 3, `Expected 3 emails, got ${sentEmails.length}`);

      for (const mail of sentEmails) {
        assert(!/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(mail.html), `Localhost leaked in "${mail.subject}"`);
        assert(mail.html.includes('https://secure-team.vercel.app/'), `Missing production URL in "${mail.subject}"`);
      }
      assert(sentEmails[0].html.includes(`/invitations?token=${sampleInviteParam}&action=accept`), 'Missing accept URL');
      assert(sentEmails[0].html.includes(`/invitations?token=${sampleInviteParam}&action=reject`), 'Missing reject URL');
      assert(sentEmails[1].html.includes(`/reset-password?token=${sampleResetParam}`), 'Missing reset URL');
      assert(sentEmails[2].html.includes('/verify-email'), 'Missing verify-email URL');
    });

    await test('Root /health and / return production frontendUrl when misconfigured on Render', async () => {
      process.env.NODE_ENV = 'development';
      process.env.RENDER = 'true';
      process.env.FRONTEND_URL = 'http://localhost:5173';
      const app = require('../src/app');
      const server = http.createServer(app);
      await new Promise((r) => server.listen(0, '127.0.0.1', r));
      try {
        const res = await fetch(`http://127.0.0.1:${server.address().port}/`);
        const body = await res.json();
        assert(body.frontendUrl === PRODUCTION_FRONTEND_URL, `Expected ${PRODUCTION_FRONTEND_URL}, got ${body.frontendUrl}`);
      } finally {
        await new Promise((r) => server.close(r));
      }
    });

    // Optional full end-to-end invitation acceptance flow (when MONGODB_URI is reachable)
    if (process.env.MONGODB_URI && process.argv.includes('--with-db')) {
      await test('End-to-end invitation send (production URL), wrong-email 403, accept 200, reuse 400', async () => {
        restoreEnv();
        process.env.NODE_ENV = 'production';
        process.env.RENDER = 'true';
        process.env.FRONTEND_URL = 'http://localhost:5173'; // intentionally wrong
        sentEmails.length = 0;

        await mongoose.connect(process.env.MONGODB_URI);
        const app = require('../src/app');
        const User = require('../src/models/User');
        const Project = require('../src/models/Project');
        const ProjectInvitation = require('../src/models/ProjectInvitation');
        const ProjectMember = require('../src/models/ProjectMember');
        const { generateAccessToken } = require('../src/utils/jwt');

        const server = http.createServer(app);
        await new Promise((r) => server.listen(0, '127.0.0.1', r));
        const base = `http://127.0.0.1:${server.address().port}`;
        const suffix = Date.now();
        let owner, invitee, other, project;

        try {
          const tempPass = `${crypto.randomBytes(12).toString('hex')}Aa1!`;
          owner = await User.create({ name: 'URL Owner', email: `url.owner.${suffix}@example.com`, password: tempPass });
          invitee = await User.create({ name: 'URL Invitee', email: `url.invitee.${suffix}@example.com`, password: tempPass });
          other = await User.create({ name: 'URL Other', email: `url.other.${suffix}@example.com`, password: tempPass });
          project = await Project.create({
            name: `URL Flow Project ${suffix}`,
            owner: owner._id,
            teamLeader: owner._id,
            members: [{ user: owner._id, role: 'owner' }],
          });

          const tok = (u) => ({ Authorization: `Bearer ${generateAccessToken({ userId: u._id.toString(), role: u.role, email: u.email })}`, 'Content-Type': 'application/json' });

          const inviteRes = await fetch(`${base}/api/projects/${project._id}/invitations`, {
            method: 'POST',
            headers: tok(owner),
            body: JSON.stringify({ email: invitee.email, role: 'member' }),
          });
          assert(inviteRes.status === 201, `Invite failed: ${inviteRes.status}`);
          const inviteBody = await inviteRes.json();
          assert(sentEmails.length === 1 && !/localhost/i.test(sentEmails[0].html), 'Sent email contained localhost');

          const hrefMatch = sentEmails[0].html.match(/href="(https:\/\/secure-team\.vercel\.app\/invitations\?[^"]*action=accept[^"]*)"/);
          assert(Boolean(hrefMatch), 'Email HTML missing canonical production accept URL');
          const acceptLink = hrefMatch[1].replace(/&amp;/g, '&');
          const returnedUrl = inviteBody.data?.inviteUrl || acceptLink;
          assert(returnedUrl.startsWith('https://secure-team.vercel.app/invitations?token='), `Bad inviteUrl: ${returnedUrl}`);

          const rawToken = new URL(acceptLink).searchParams.get('token');
          assert(rawToken && rawToken.length >= 32, 'Missing secure invitation token');

          const wrongUserRes = await fetch(`${base}/api/invitations/token/accept`, {
            method: 'POST',
            headers: tok(other),
            body: JSON.stringify({ token: rawToken }),
          });
          assert(wrongUserRes.status === 403, `Wrong user should get 403, got ${wrongUserRes.status}`);

          const acceptRes = await fetch(`${base}/api/invitations/token/accept`, {
            method: 'POST',
            headers: tok(invitee),
            body: JSON.stringify({ token: rawToken }),
          });
          assert(acceptRes.status === 200, `Invitee accept failed: ${acceptRes.status}`);

          const reuseRes = await fetch(`${base}/api/invitations/token/accept`, {
            method: 'POST',
            headers: tok(invitee),
            body: JSON.stringify({ token: rawToken }),
          });
          assert(reuseRes.status === 400, `Token reuse should get 400, got ${reuseRes.status}`);
        } finally {
          if (project) {
            await ProjectInvitation.deleteMany({ project: project._id });
            await ProjectMember.deleteMany({ project: project._id });
            await Project.findByIdAndDelete(project._id);
          }
          if (owner) await User.findByIdAndDelete(owner._id);
          if (invitee) await User.findByIdAndDelete(invitee._id);
          if (other) await User.findByIdAndDelete(other._id);
          await new Promise((r) => server.close(r));
          await mongoose.disconnect();
        }
      });
    }
  } finally {
    restoreEnv();
    emailService.resetTransporter();
  }

  console.log(`\nEMAIL URL REGRESSION SUMMARY: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
