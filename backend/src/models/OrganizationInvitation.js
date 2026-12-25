'use strict';

const mongoose = require('mongoose');
const crypto = require('crypto');
const { ALL_ROLE_KEYS } = require('../config/permissions');

const organizationInvitationSchema = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    inviter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recipientEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
    },
    recipientUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    role: {
      type: String,
      enum: ALL_ROLE_KEYS.filter((r) => r !== 'platform-super-admin' && r !== 'org-owner'),
      default: 'member',
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'revoked', 'expired'],
      default: 'pending',
    },
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

organizationInvitationSchema.index({ organization: 1, recipientEmail: 1, status: 1 });
organizationInvitationSchema.index({ recipientEmail: 1, status: 1 });
organizationInvitationSchema.index({ tokenHash: 1 });

organizationInvitationSchema.statics.generateToken = function () {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
};

organizationInvitationSchema.statics.hashToken = function (rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
};

module.exports = mongoose.model('OrganizationInvitation', organizationInvitationSchema);
