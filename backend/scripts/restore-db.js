'use strict';

/**
 * Type-Preserving MongoDB Restore Script (BSON Extended JSON v2)
 * Safety guard: requires --target-uri and refuses to overwrite a production DB
 * without --confirm-production.
 */

const path = require('path');
const fs = require('fs');
const dns = require('dns');
try { dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']); } catch (_) {}

const mongoose = require('mongoose');
const { EJSON } = mongoose.mongo.BSON;

const getArg = (flag) => {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
};

async function restore() {
  const inFile = getArg('--file');
  const targetUri = getArg('--target-uri');
  const confirmed = process.argv.includes('--confirm-production');

  if (!inFile || !targetUri) {
    console.error('Usage: node backend/scripts/restore-db.js --file <backup.ejson.json> --target-uri <uri> [--confirm-production]');
    process.exit(1);
  }
  if (!fs.existsSync(inFile)) {
    console.error(`❌ Backup file not found: ${inFile}`);
    process.exit(1);
  }

  const isIsolatedTest = /_test(\?|$|\/)|127\.0\.0\.1|localhost/.test(targetUri);
  if (!isIsolatedTest && !confirmed) {
    console.error('🛑 Safety guard: Target URI does not look like an isolated test or local DB. Pass --confirm-production to override.');
    process.exit(1);
  }

  const payload = EJSON.parse(fs.readFileSync(inFile, 'utf8'), { relaxed: false });
  await mongoose.connect(targetUri);
  const db = mongoose.connection.db;

  let totalRestored = 0;
  let totalIndexes = 0;

  for (const [colName, docs] of Object.entries(payload.collections || {})) {
    if (Array.isArray(docs) && docs.length > 0) {
      await db.collection(colName).deleteMany({});
      await db.collection(colName).insertMany(docs, { ordered: false });
      totalRestored += docs.length;
    } else {
      await db.createCollection(colName).catch(() => {});
    }

    const idxs = payload.indexes?.[colName] || [];
    for (const idx of idxs) {
      const opts = { name: idx.name };
      if (idx.unique) opts.unique = true;
      if (idx.sparse) opts.sparse = true;
      if (idx.expireAfterSeconds !== undefined) opts.expireAfterSeconds = idx.expireAfterSeconds;
      await db.collection(colName).createIndex(idx.key, opts).catch(() => {});
      totalIndexes++;
    }
  }

  console.log(`✅ Restored ${totalRestored} documents across ${Object.keys(payload.collections || {}).length} collections (${totalIndexes} indexes) into ${db.databaseName}.`);
  await mongoose.disconnect();
}

restore().catch((err) => {
  console.error('❌ Restore failed:', err.message);
  process.exit(1);
});
