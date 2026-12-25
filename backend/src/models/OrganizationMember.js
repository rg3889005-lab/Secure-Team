'use strict';

const mongoose = require('mongoose');
const { ALL_ROLE_KEYS } = require('../config/permissions');

const organizationMemberSchema = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ALL_ROLE_KEYS,
      default: 'member',
    },
    customRole: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      default: null,
    },
    // Optional per-member permission overrides
    extraPermissions: [{ type: String, trim: true }],
    deniedPermissions: [{ type: String, trim: true }],
    status: {
      type: String,
      enum: ['active', 'invited', 'suspended', 'removed'],
      default: 'active',
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

organizationMemberSchema.index({ organization: 1, user: 1 }, { unique: true });
organizationMemberSchema.index({ user: 1, status: 1 });
organizationMemberSchema.index({ organization: 1, role: 1 });

module.exports = mongoose.model('OrganizationMember', organizationMemberSchema);
