'use strict';

const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, default: null },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
    correlationId: { type: String, default: null },
    action: {
      type: String,
      required: true,
      enum: [
        'auth:register',
        'auth:login',
        'auth:login_failed',
        'auth:logout',
        'auth:logout_all',
        'auth:session_revoked',
        'auth:email_verified',
        'auth:password_reset_requested',
        'auth:password_reset_completed',
        'auth:google_login',
        'auth:facebook_login',
        'auth:2fa_enabled',
        'auth:2fa_disabled',
        'auth:2fa_failed',
        'auth:2fa_recovery_used',
        'auth:account_locked',
        'auth:new_device_login',
        'org:created',
        'org:updated',
        'org:archived',
        'org:deleted',
        'org:ownership_transferred',
        'org:member_invited',
        'org:member_joined',
        'org:member_removed',
        'org:member_role_changed',
        'org:security_policy_updated',
        'user:role_changed',
        'user:suspended',
        'user:activated',
        'user:deleted',
        'user:profile_updated',
        'user:password_changed',
        'project:created',
        'project:updated',
        'project:deleted',
        'project:member_added',
        'project:member_removed',
        'project:invitation_sent',
        'project:invitation_resent',
        'project:invitation_accepted',
        'project:invitation_rejected',
        'project:invitation_cancelled',
        'project:member_role_changed',
        'project:message_sent',
        'project:access_denied',
        'dm:conversation_created',
        'dm:message_sent',
        'task:created',
        'task:updated',
        'task:deleted',
        'task:assigned',
        'task:status_changed',
        'file:uploaded',
        'file:downloaded',
        'file:deleted',
        'file:restored',
        'file:quarantined',
        'admin:settings_changed',
        'admin:announcement_sent',
        'security:unauthorized_access',
        'security:rate_limit_hit',
        'security:token_reuse_detected',
        'security:incident_created',
        'security:incident_updated',
        'security:session_revoked_by_admin',
        'ai:query',
      ],
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'low',
    },
    resource: { type: String, default: null },
    resourceId: { type: String, default: null },
    outcome: { type: String, enum: ['success', 'failure'], default: 'success' },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Tamper-evident SHA-256 hash chain (detects modification/deletion/reordering; not tamper-proof against full DB rewrite)
    prevHash: { type: String, default: 'GENESIS' },
    entryHash: { type: String, default: null },
    chainSequence: { type: Number, default: 0 },
  },
  { timestamps: true }
);

auditLogSchema.index({ actor: 1, createdAt: -1 });
auditLogSchema.index({ organization: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ severity: 1, createdAt: -1 });
auditLogSchema.index({ correlationId: 1 });
auditLogSchema.index({ chainSequence: -1 });
auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
