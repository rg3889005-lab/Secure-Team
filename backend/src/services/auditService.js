'use strict';

const crypto = require('crypto');
const AuditLog = require('../models/AuditLog');

const REDACT_KEYS = /password|token|secret|authorization|cookie|recovery|privatekey|pass|apikey/i;

const sanitizeValue = (obj, depth = 0) => {
  if (depth > 4 || obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.slice(0, 25).map((item) => sanitizeValue(item, depth + 1));

  const clean = {};
  for (const [key, val] of Object.entries(obj)) {
    if (REDACT_KEYS.test(key)) {
      clean[key] = '[REDACTED]';
    } else {
      clean[key] = sanitizeValue(val, depth + 1);
    }
  }
  return clean;
};

const inferSeverity = (action, outcome) => {
  if (/token_reuse|unauthorized_access|account_locked|quarantined|ownership_transferred/.test(action)) return 'high';
  if (/2fa_disabled|role_changed|suspended|deleted|security_policy|session_revoked_by_admin/.test(action)) return 'medium';
  if (outcome === 'failure') return 'medium';
  return 'low';
};

const computeEntryHash = (payload) => {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
};

const log = async ({
  actor,
  actorEmail,
  organization,
  action,
  severity,
  resource,
  resourceId,
  outcome = 'success',
  req,
  before = null,
  after = null,
  details = {},
}) => {
  try {
    const lastEntry = await AuditLog.findOne()
      .sort({ chainSequence: -1, createdAt: -1 })
      .select('entryHash chainSequence')
      .lean();

    const prevHash = lastEntry?.entryHash || 'GENESIS';
    const chainSequence = (lastEntry?.chainSequence || 0) + 1;

    const sanitizedDetails = sanitizeValue(details || {});
    const sanitizedBefore = sanitizeValue(before);
    const sanitizedAfter = sanitizeValue(after);
    const resolvedSeverity = severity || inferSeverity(action, outcome);
    const correlationId = req?.correlationId || req?.headers?.['x-request-id'] || null;
    const ip = req ? (req.ip || req.connection?.remoteAddress || null) : null;
    const userAgent = req ? String(req.headers?.['user-agent'] || '').slice(0, 300) : null;

    const entryHash = computeEntryHash({
      prevHash,
      chainSequence,
      actor: actor ? String(actor) : null,
      actorEmail: actorEmail || null,
      organization: organization ? String(organization) : null,
      action,
      severity: resolvedSeverity,
      resource: resource || null,
      resourceId: resourceId ? String(resourceId) : null,
      outcome,
      correlationId,
      details: sanitizedDetails,
    });

    await AuditLog.create({
      actor: actor || null,
      actorEmail: actorEmail || null,
      organization: organization || null,
      correlationId,
      action,
      severity: resolvedSeverity,
      resource: resource || null,
      resourceId: resourceId ? String(resourceId) : null,
      outcome,
      ip,
      userAgent,
      before: sanitizedBefore,
      after: sanitizedAfter,
      details: sanitizedDetails,
      prevHash,
      entryHash,
      chainSequence,
    });
  } catch (err) {
    // Audit logging must not break primary application flow
    console.error('Audit log error:', err.message);
  }
};

/**
 * Verify SHA-256 hash chain integrity of audit logs.
 * NOTE: Hash chaining is tamper-evident (detects edits/deletions/reordering),
 * NOT tamper-proof against an attacker with full DB write privileges.
 */
const verifyAuditChain = async (limit = 1000) => {
  const entries = await AuditLog.find({ chainSequence: { $gt: 0 } })
    .sort({ chainSequence: 1 })
    .limit(limit)
    .lean();

  if (entries.length === 0) {
    return {
      ok: true,
      checked: 0,
      message: 'No hash-chained audit entries recorded yet.',
      note: 'Tamper-evident hash chaining detects unauthorized modifications; export checkpoints externally for stronger immutability.',
    };
  }

  let expectedPrevHash = entries[0].chainSequence === 1 ? 'GENESIS' : entries[0].prevHash;
  const broken = [];

  for (const entry of entries) {
    const recomputed = computeEntryHash({
      prevHash: entry.prevHash,
      chainSequence: entry.chainSequence,
      actor: entry.actor ? String(entry.actor) : null,
      actorEmail: entry.actorEmail || null,
      organization: entry.organization ? String(entry.organization) : null,
      action: entry.action,
      severity: entry.severity || 'low',
      resource: entry.resource || null,
      resourceId: entry.resourceId ? String(entry.resourceId) : null,
      outcome: entry.outcome,
      correlationId: entry.correlationId || null,
      details: entry.details || {},
    });

    if (entry.prevHash !== expectedPrevHash || entry.entryHash !== recomputed) {
      broken.push({
        id: entry._id,
        chainSequence: entry.chainSequence,
        reason: entry.prevHash !== expectedPrevHash ? 'prevHash_mismatch' : 'entryHash_mismatch',
      });
    }
    expectedPrevHash = entry.entryHash;
  }

  return {
    ok: broken.length === 0,
    checked: entries.length,
    brokenCount: broken.length,
    broken: broken.slice(0, 20),
    message: broken.length === 0
      ? `Audit chain verified intact across ${entries.length} entries.`
      : `Integrity violation detected in ${broken.length} of ${entries.length} entries.`,
    note: 'Tamper-evident hash chaining detects edits/deletions against casual tampering; not tamper-proof against full database rewrite.',
  };
};

const toCsv = (logs) => {
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = ['Timestamp', 'Sequence', 'Action', 'Severity', 'Outcome', 'ActorEmail', 'Resource', 'ResourceId', 'IP', 'CorrelationId', 'EntryHash'];
  const rows = logs.map((l) => [
    l.createdAt ? new Date(l.createdAt).toISOString() : '',
    l.chainSequence ?? '',
    l.action,
    l.severity || 'low',
    l.outcome,
    l.actorEmail || '',
    l.resource || '',
    l.resourceId || '',
    l.ip || '',
    l.correlationId || '',
    l.entryHash || '',
  ].map(escape).join(','));
  return [headers.join(','), ...rows].join('\n');
};

module.exports = { log, verifyAuditChain, toCsv, sanitizeValue };
