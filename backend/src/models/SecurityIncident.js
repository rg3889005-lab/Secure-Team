'use strict';

const mongoose = require('mongoose');

const securityIncidentSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, maxlength: 4000, default: '' },
    category: {
      type: String,
      enum: [
        'brute_force',
        'token_reuse',
        'unauthorized_access',
        'suspicious_login',
        'malware_quarantine',
        'rate_limit_abuse',
        'privilege_change',
        'other',
      ],
      default: 'other',
    },
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    status: { type: String, enum: ['open', 'investigating', 'mitigated', 'closed'], default: 'open' },
    riskScore: { type: Number, default: 0, min: 0, max: 100 },
    affectedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    sourceAuditLog: { type: mongoose.Schema.Types.ObjectId, ref: 'AuditLog', default: null },
    resolutionNotes: { type: String, maxlength: 2000, default: '' },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

securityIncidentSchema.index({ status: 1, severity: 1, createdAt: -1 });

module.exports = mongoose.model('SecurityIncident', securityIncidentSchema);
