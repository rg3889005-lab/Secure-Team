'use strict';

/**
 * Type-Preserving MongoDB Backup Script (BSON Extended JSON v2 — canonical)
 * Preserves ObjectId, Date, Int32, Long, Binary, and collection indexes.
 * Writes outside the Git repository by default when --out is specified.
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config();

const dns = require('dns');
try { dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']); } catch (_) {}

const mongoose = require('mongoose');
const { EJSON } = mongoose.mongo.BSON;

const getArg = (flag) => {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
};

async function backup() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('❌ MONGODB_URI is not set.');
    process.exit(1);
  }

  const outPath = getArg('--out') || path.join(__dirname, `../backups/backup-${Date.now()}.ejson.json`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const cols = await db.listCollections().toArray();

  const payload = {
    format: 'secure-team-ejson-v1',
    database: db.databaseName,
    createdAt: new Date().toISOString(),
    collections: {},
    indexes: {},
  };

  let totalDocs = 0;
  for (const col of cols) {
    const docs = await db.collection(col.name).find({}).toArray();
    const idxs = await db.collection(col.name).indexes();
    payload.collections[col.name] = docs;
    payload.indexes[col.name] = idxs.filter((i) => i.name !== '_id_');
    totalDocs += docs.length;
  }

  fs.writeFileSync(outPath, EJSON.stringify(payload, { relaxed: false }), 'utf8');
  const sizeKB = Math.round(fs.statSync(outPath).size / 1024);

  console.log(`✅ EJSON backup created: ${outPath}`);
  console.log(`   Database: ${db.databaseName} | Collections: ${cols.length} | Documents: ${totalDocs} | Size: ${sizeKB} KB`);
  await mongoose.disconnect();
}

backup().catch((err) => {
  console.error('❌ Backup failed:', err.message);
  process.exit(1);
});
