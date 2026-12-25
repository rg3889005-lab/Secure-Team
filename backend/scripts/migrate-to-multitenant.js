'use strict';

/**
 * Backward-compatible migration script: Secure-Team 1.x -> 2.0 Multi-Tenant Architecture
 *
 * Flags:
 *   --dry-run             Inspect changes without writing anything to MongoDB.
 *   --confirm-production  Required when targeting a non-local MongoDB URI or NODE_ENV=production.
 *
 * Safety guarantees:
 *   - Fully idempotent (safe to run multiple times).
 *   - NEVER deletes existing user, project, task, file, or audit data.
 *   - Refuses to mutate remote/production databases without explicit confirmation flag.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config();

const dns = require('dns');
try { dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']); } catch (_) {}

const mongoose = require('mongoose');
const User = require('../src/models/User');
const Organization = require('../src/models/Organization');
const OrganizationMember = require('../src/models/OrganizationMember');
const Project = require('../src/models/Project');
const Task = require('../src/models/Task');
const File = require('../src/models/File');
const AuditLog = require('../src/models/AuditLog');

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const CONFIRMED_PROD = args.has('--confirm-production');

const isLocalUri = (uri) => /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri);

async function migrate() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('❌ MONGODB_URI is not set. Aborting migration.');
    process.exit(1);
  }

  const targetingRemote = !isLocalUri(uri) || process.env.NODE_ENV === 'production';
  if (targetingRemote && !DRY_RUN && !CONFIRMED_PROD) {
    console.error('🛑 Safety guard: MONGODB_URI appears to target a remote or production database.');
    console.error('   1. First take a verified backup (e.g., mongodump or Atlas snapshot).');
    console.error('   2. Preview changes with: node backend/scripts/migrate-to-multitenant.js --dry-run');
    console.error('   3. Re-run with:          node backend/scripts/migrate-to-multitenant.js --confirm-production');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log(`✅ Connected to MongoDB (${DRY_RUN ? 'DRY RUN — no writes' : 'WRITE MODE'}).`);

  let defaultOrg = await Organization.findOne({ isDefault: true });
  const ownerUser = (await User.findOne({ role: 'admin' }).sort({ createdAt: 1 })) || (await User.findOne().sort({ createdAt: 1 }));

  if (!ownerUser) {
    console.log('ℹ️  No users found yet. Nothing to migrate.');
    await mongoose.disconnect();
    return;
  }

  const [unscopedProjects, unscopedTasks, unscopedFiles, unscopedAudits, users] = await Promise.all([
    Project.countDocuments({ organization: null }),
    Task.countDocuments({ organization: null }),
    File.countDocuments({ organization: null }),
    AuditLog.countDocuments({ organization: null }),
    User.find().select('_id role activeOrganization'),
  ]);

  if (DRY_RUN) {
    let membersToCreate = 0;
    if (defaultOrg) {
      for (const user of users) {
        const exists = await OrganizationMember.exists({ organization: defaultOrg._id, user: user._id });
        if (!exists) membersToCreate++;
      }
    } else {
      membersToCreate = users.length;
    }

    console.log('\n--- DRY RUN SUMMARY (no database changes made) ---');
    console.log(`Default org exists:  ${Boolean(defaultOrg)}`);
    console.log(`Total users scanned: ${users.length}`);
    console.log(`Members to create:   ${membersToCreate}`);
    console.log(`Projects to scope:   ${unscopedProjects}`);
    console.log(`Tasks to scope:      ${unscopedTasks}`);
    console.log(`Files to scope:      ${unscopedFiles}`);
    console.log(`AuditLogs to scope:  ${unscopedAudits}`);
    console.log('--------------------------------------------------\n');
    await mongoose.disconnect();
    return;
  }

  if (!defaultOrg) {
    defaultOrg = await Organization.create({
      name: 'Secure-Team Default Workspace',
      slug: 'default-workspace',
      description: 'Default workspace created automatically during Secure-Team 2.0 multi-tenant migration.',
      owner: ownerUser._id,
      isDefault: true,
    });
    console.log(`✅ Created default organization: ${defaultOrg.name} (${defaultOrg._id})`);
  } else {
    console.log(`ℹ️  Default organization already exists: ${defaultOrg.name} (${defaultOrg._id})`);
  }

  let membersCreated = 0;
  for (const user of users) {
    const existing = await OrganizationMember.findOne({ organization: defaultOrg._id, user: user._id });
    if (!existing) {
      const role = user._id.equals(defaultOrg.owner)
        ? 'org-owner'
        : user.role === 'admin'
          ? 'org-admin'
          : 'member';
      await OrganizationMember.create({
        organization: defaultOrg._id,
        user: user._id,
        role,
        status: 'active',
      });
      membersCreated++;
    }
    if (!user.activeOrganization) {
      await User.findByIdAndUpdate(user._id, { activeOrganization: defaultOrg._id });
    }
  }
  console.log(`✅ Enrolled ${membersCreated} new organization member(s) (total users scanned: ${users.length}).`);

  const [projRes, taskRes, fileRes, auditRes] = await Promise.all([
    Project.updateMany({ organization: null }, { $set: { organization: defaultOrg._id } }),
    Task.updateMany({ organization: null }, { $set: { organization: defaultOrg._id } }),
    File.updateMany({ organization: null }, { $set: { organization: defaultOrg._id } }),
    AuditLog.updateMany({ organization: null }, { $set: { organization: defaultOrg._id } }),
  ]);

  console.log(`✅ Updated Projects: ${projRes.modifiedCount}`);
  console.log(`✅ Updated Tasks:    ${taskRes.modifiedCount}`);
  console.log(`✅ Updated Files:    ${fileRes.modifiedCount}`);
  console.log(`✅ Updated AuditLog: ${auditRes.modifiedCount}`);

  await mongoose.disconnect();
  console.log('🎉 Multi-tenant migration finished cleanly.');
}

migrate().catch((err) => {
  console.error('❌ Migration failed:', err.message);
  process.exit(1);
});
