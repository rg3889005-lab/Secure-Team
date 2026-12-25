'use strict';

const mongoose = require('mongoose');

const loginEventSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    email: { type: String, lowercase: true, trim: true, default: null },
    provider: { type: String, enum: ['local', 'google', 'facebook'], default: 'local' },
    outcome: { type: String, enum: ['success', 'failure', 'locked', '2fa_required', '2fa_failed'], required: true },
    reason: { type: String, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    deviceHash: { type: String, default: null },
    isNewDevice: { type: Boolean, default: false },
    isSuspicious: { type: Boolean, default: false },
    riskScore: { type: Number, default: 0, min: 0, max: 100 },
    riskFactors: [{ type: String }],
  },
  { timestamps: true }
);

loginEventSchema.index({ createdAt: -1 });
loginEventSchema.index({ outcome: 1, createdAt: -1 });
loginEventSchema.index({ isSuspicious: 1, createdAt: -1 });

module.exports = mongoose.model('LoginEvent', loginEventSchema);
