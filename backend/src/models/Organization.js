'use strict';

const mongoose = require('mongoose');

const organizationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Organization name is required'],
      trim: true,
      minlength: [2, 'Organization name must be at least 2 characters'],
      maxlength: [120, 'Organization name must not exceed 120 characters'],
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'],
    },
    description: { type: String, maxlength: 1000, default: '' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // Branding
    branding: {
      logoUrl: { type: String, default: null },
      primaryColor: { type: String, default: '#6366f1', match: [/^#[0-9a-fA-F]{6}$/, 'Invalid hex color'] },
      displayName: { type: String, maxlength: 120, default: '' },
    },

    // Organization-specific security policies
    securityPolicy: {
      requireTwoFactor: { type: Boolean, default: false },
      minPasswordLength: { type: Number, default: 8, min: 8, max: 64 },
      requireUppercase: { type: Boolean, default: false },
      requireNumbers: { type: Boolean, default: false },
      requireSymbols: { type: Boolean, default: false },
      sessionTimeoutHours: { type: Number, default: 168, min: 1, max: 720 },
      maxFailedLogins: { type: Number, default: 5, min: 3, max: 20 },
      lockoutMinutes: { type: Number, default: 15, min: 5, max: 1440 },
      allowGuestAccess: { type: Boolean, default: true },
      ipAllowlistEnabled: { type: Boolean, default: false },
      ipAllowlist: [{ type: String, trim: true }],
      auditRetentionDays: { type: Number, default: 365, min: 30, max: 3650 },
      requireMalwareScan: { type: Boolean, default: false },
    },

    // SaaS Plan & Entitlements (Free by default — no automatic billing)
    subscription: {
      plan: { type: String, enum: ['free', 'pro', 'enterprise'], default: 'free' },
      status: { type: String, enum: ['active', 'trialing', 'past_due', 'cancelled'], default: 'active' },
      memberLimit: { type: Number, default: 25 },
      storageLimitMB: { type: Number, default: 1024 },
      aiRequestsPerDay: { type: Number, default: 50 },
      trialEndsAt: { type: Date, default: null },
      currentPeriodEnd: { type: Date, default: null },
    },

    // Feature flags per tenant
    features: {
      aiCopilot: { type: Boolean, default: true },
      guestSharing: { type: Boolean, default: true },
      meetings: { type: Boolean, default: false },
      e2ee: { type: Boolean, default: false }, // Disabled pending audited library
      sso: { type: Boolean, default: false },
    },

    isDefault: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

organizationSchema.index({ owner: 1 });
organizationSchema.index({ isArchived: 1 });
organizationSchema.index({ name: 'text', description: 'text' });

organizationSchema.statics.slugify = function (name) {
  return String(name || 'workspace')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'workspace';
};

module.exports = mongoose.model('Organization', organizationSchema);
