'use strict';

const mongoose = require('mongoose');
const Organization = require('../models/Organization');
const OrganizationMember = require('../models/OrganizationMember');
const OrganizationInvitation = require('../models/OrganizationInvitation');
const Role = require('../models/Role');
const User = require('../models/User');
const Project = require('../models/Project');
const { DEFAULT_ROLES, ALL_PERMISSIONS, PERMISSIONS } = require('../config/permissions');
const { log } = require('../services/auditService');
const { createNotification } = require('../services/notificationService');
const emailService = require('../services/emailService');

const generateUniqueSlug = async (name) => {
  const base = Organization.slugify(name);
  let slug = base;
  let suffix = 1;
  while (await Organization.exists({ slug })) {
    slug = `${base}-${suffix++}`;
  }
  return slug;
};

// GET /api/organizations/permissions/matrix
exports.getPermissionMatrix = async (req, res) => {
  res.json({
    success: true,
    data: {
      permissions: ALL_PERMISSIONS,
      defaultRoles: DEFAULT_ROLES,
    },
  });
};

// GET /api/organizations/my
exports.getMyOrganizations = async (req, res, next) => {
  try {
    const memberships = await OrganizationMember.find({
      user: req.user._id,
      status: 'active',
    })
      .populate({
        path: 'organization',
        match: { isArchived: false },
      })
      .sort({ createdAt: -1 });

    const data = memberships
      .filter((m) => m.organization)
      .map((m) => ({
        ...m.organization.toObject(),
        myRole: m.role,
        joinedAt: m.joinedAt,
        isActiveWorkspace: req.user.activeOrganization?.toString() === m.organization._id.toString(),
      }));

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

// POST /api/organizations
exports.createOrganization = async (req, res, next) => {
  try {
    const { name, description = '', primaryColor } = req.body;
    if (!name || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Organization name must be at least 2 characters.' });
    }

    const slug = await generateUniqueSlug(name);
    const org = await Organization.create({
      name: name.trim(),
      slug,
      description: String(description).trim().slice(0, 1000),
      owner: req.user._id,
      branding: {
        displayName: name.trim(),
        primaryColor: /^#[0-9a-fA-F]{6}$/.test(primaryColor || '') ? primaryColor : '#6366f1',
      },
    });

    await OrganizationMember.create({
      organization: org._id,
      user: req.user._id,
      role: 'org-owner',
      status: 'active',
    });

    await User.findByIdAndUpdate(req.user._id, { activeOrganization: org._id });

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: org._id,
      action: 'org:created',
      resource: 'Organization',
      resourceId: org._id,
      req,
      details: { name: org.name, slug: org.slug },
    });

    res.status(201).json({ success: true, message: 'Organization created successfully.', data: org });
  } catch (err) {
    next(err);
  }
};

// POST /api/organizations/:orgId/switch
exports.switchOrganization = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { activeOrganization: req.organization._id });
    res.json({
      success: true,
      message: `Switched workspace to "${req.organization.name}".`,
      data: {
        organization: req.organization,
        myRole: req.orgMembership?.role || (req.user.role === 'admin' ? 'platform-super-admin' : null),
        permissions: req.orgPermissions || [],
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/organizations/:orgId
exports.getOrganization = async (req, res, next) => {
  try {
    const [memberCount, projectCount, customRoles] = await Promise.all([
      OrganizationMember.countDocuments({ organization: req.organization._id, status: 'active' }),
      Project.countDocuments({ organization: req.organization._id, isArchived: false }),
      Role.find({ organization: req.organization._id }).sort({ createdAt: -1 }),
    ]);

    res.json({
      success: true,
      data: {
        ...req.organization.toObject(),
        myRole: req.orgMembership?.role || (req.user.role === 'admin' ? 'platform-super-admin' : null),
        permissions: req.orgPermissions || [],
        stats: { memberCount, projectCount },
        customRoles,
      },
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/organizations/:orgId
exports.updateOrganization = async (req, res, next) => {
  try {
    const org = req.organization;
    const before = { name: org.name, description: org.description, branding: org.branding };
    const { name, description, branding } = req.body;

    if (name !== undefined) {
      if (String(name).trim().length < 2) {
        return res.status(400).json({ success: false, message: 'Organization name must be at least 2 characters.' });
      }
      org.name = String(name).trim();
    }
    if (description !== undefined) org.description = String(description).trim().slice(0, 1000);
    if (branding && typeof branding === 'object') {
      if (branding.displayName !== undefined) org.branding.displayName = String(branding.displayName).slice(0, 120);
      if (branding.primaryColor && /^#[0-9a-fA-F]{6}$/.test(branding.primaryColor)) {
        org.branding.primaryColor = branding.primaryColor;
      }
      if (branding.logoUrl !== undefined && (branding.logoUrl === null || /^https?:\/\//.test(branding.logoUrl))) {
        org.branding.logoUrl = branding.logoUrl;
      }
    }

    await org.save();
    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: org._id,
      action: 'org:updated',
      resource: 'Organization',
      resourceId: org._id,
      req,
      before,
      after: { name: org.name, description: org.description, branding: org.branding },
    });

    res.json({ success: true, message: 'Organization updated.', data: org });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/organizations/:orgId/security-policy
exports.updateSecurityPolicy = async (req, res, next) => {
  try {
    const org = req.organization;
    const before = org.securityPolicy.toObject ? org.securityPolicy.toObject() : org.securityPolicy;
    const allowedFields = [
      'requireTwoFactor', 'minPasswordLength', 'requireUppercase', 'requireNumbers',
      'requireSymbols', 'sessionTimeoutHours', 'maxFailedLogins', 'lockoutMinutes',
      'allowGuestAccess', 'ipAllowlistEnabled', 'ipAllowlist', 'auditRetentionDays', 'requireMalwareScan',
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        org.securityPolicy[field] = req.body[field];
      }
    }
    await org.save();

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: org._id,
      action: 'org:security_policy_updated',
      severity: 'medium',
      resource: 'Organization',
      resourceId: org._id,
      req,
      before,
      after: org.securityPolicy,
    });

    res.json({ success: true, message: 'Security policy updated.', data: org.securityPolicy });
  } catch (err) {
    next(err);
  }
};

// GET /api/organizations/:orgId/members
exports.getMembers = async (req, res, next) => {
  try {
    const members = await OrganizationMember.find({
      organization: req.organization._id,
      status: { $ne: 'removed' },
    })
      .populate('user', 'name email avatar role twoFactorEnabled lastSeen lastLogin isSuspended')
      .populate('customRole', 'name key')
      .sort({ joinedAt: 1 });

    res.json({ success: true, data: members });
  } catch (err) {
    next(err);
  }
};

// POST /api/organizations/:orgId/invitations
exports.inviteMember = async (req, res, next) => {
  try {
    const { email, role = 'member' } = req.body;
    const cleanEmail = String(email || '').toLowerCase().trim();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'A valid email address is required.' });
    }
    if (role === 'org-owner' || role === 'platform-super-admin') {
      return res.status(400).json({ success: false, message: 'Cannot invite directly as Owner or Super Admin.' });
    }

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      const alreadyMember = await OrganizationMember.findOne({
        organization: req.organization._id,
        user: existingUser._id,
        status: 'active',
      });
      if (alreadyMember) {
        return res.status(409).json({ success: false, message: 'User is already a member of this organization.' });
      }
    }

    const dup = await OrganizationInvitation.findOne({
      organization: req.organization._id,
      recipientEmail: cleanEmail,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });
    if (dup) {
      return res.status(409).json({ success: false, message: 'A pending invitation already exists for this email.' });
    }

    const { rawToken, tokenHash } = OrganizationInvitation.generateToken();
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const frontendUrl = (process.env.FRONTEND_URL || 'https://secure-team.vercel.app').replace(/\/+$/, '');
    const inviteUrl = `${frontendUrl}/organizations?inviteToken=${rawToken}`;

    const invite = await OrganizationInvitation.create({
      organization: req.organization._id,
      inviter: req.user._id,
      recipientEmail: cleanEmail,
      recipientUser: existingUser?._id || null,
      role,
      tokenHash,
      expiresAt,
    });

    const emailRes = await emailService.sendEmail({
      to: cleanEmail,
      subject: `You are invited to join ${req.organization.name} on Secure-Team`,
      html: `<p>Hello,</p><p><strong>${req.user.name}</strong> invited you to join <strong>${req.organization.name}</strong> as <strong>${role}</strong>.</p><p><a href="${inviteUrl}">Accept Organization Invitation</a></p><p>This invitation expires in 48 hours.</p>`,
    });

    if (existingUser) {
      await createNotification({
        recipient: existingUser._id,
        actor: req.user._id,
        type: 'project:invited',
        title: 'Organization Invitation',
        message: `${req.user.name} invited you to join "${req.organization.name}" as ${role}.`,
        link: '/organizations',
      }, req.app.get('io'));
    }

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: req.organization._id,
      action: 'org:member_invited',
      resource: 'OrganizationInvitation',
      resourceId: invite._id,
      req,
      details: { recipientEmail: cleanEmail, role, emailSent: Boolean(emailRes.success) },
    });

    res.status(201).json({
      success: true,
      emailSent: Boolean(emailRes.success),
      message: emailRes.success
        ? 'Organization invitation email sent successfully!'
        : 'Organization invitation created! Email delivery is not configured — share the invite link below.',
      data: { _id: invite._id, recipientEmail: cleanEmail, role, expiresAt, inviteUrl },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/organizations/invitations/accept
exports.acceptOrgInvitation = async (req, res, next) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ success: false, message: 'Invitation token is required.' });

    const tokenHash = OrganizationInvitation.hashToken(token);
    const invite = await OrganizationInvitation.findOne({ tokenHash }).populate('organization');
    if (!invite) return res.status(404).json({ success: false, message: 'Invitation not found.' });
    if (invite.status !== 'pending') {
      return res.status(400).json({ success: false, message: `Invitation is already ${invite.status}.` });
    }
    if (new Date() > invite.expiresAt) {
      invite.status = 'expired';
      await invite.save();
      return res.status(400).json({ success: false, message: 'Invitation has expired.' });
    }
    if (req.user.email.toLowerCase().trim() !== invite.recipientEmail.toLowerCase().trim()) {
      return res.status(403).json({ success: false, message: 'This invitation was issued to a different email address.' });
    }

    await OrganizationMember.findOneAndUpdate(
      { organization: invite.organization._id, user: req.user._id },
      { organization: invite.organization._id, user: req.user._id, role: invite.role, status: 'active', invitedBy: invite.inviter, joinedAt: new Date() },
      { upsert: true }
    );

    invite.status = 'accepted';
    invite.recipientUser = req.user._id;
    invite.respondedAt = new Date();
    await invite.save();

    await User.findByIdAndUpdate(req.user._id, { activeOrganization: invite.organization._id });

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: invite.organization._id,
      action: 'org:member_joined',
      resource: 'Organization',
      resourceId: invite.organization._id,
      req,
      details: { role: invite.role },
    });

    res.json({ success: true, message: `Joined "${invite.organization.name}".`, data: { organizationId: invite.organization._id } });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/organizations/:orgId/members/:userId/role
exports.updateMemberRole = async (req, res, next) => {
  try {
    const { role, customRoleId } = req.body;
    const member = await OrganizationMember.findOne({ organization: req.organization._id, user: req.params.userId });
    if (!member) return res.status(404).json({ success: false, message: 'Member not found.' });
    if (member.role === 'org-owner') {
      return res.status(400).json({ success: false, message: 'Use ownership transfer to change the Organization Owner.' });
    }
    if (role === 'org-owner' || role === 'platform-super-admin') {
      return res.status(403).json({ success: false, message: 'Cannot escalate to Owner or Super Admin via role update.' });
    }

    const before = { role: member.role, customRole: member.customRole };
    if (role) member.role = role;
    if (customRoleId !== undefined) member.customRole = customRoleId || null;
    await member.save();

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: req.organization._id,
      action: 'org:member_role_changed',
      severity: 'medium',
      resource: 'OrganizationMember',
      resourceId: member._id,
      req,
      before,
      after: { role: member.role, customRole: member.customRole },
    });

    res.json({ success: true, message: 'Member role updated.', data: member });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/organizations/:orgId/members/:userId
exports.removeMember = async (req, res, next) => {
  try {
    const member = await OrganizationMember.findOne({ organization: req.organization._id, user: req.params.userId });
    if (!member) return res.status(404).json({ success: false, message: 'Member not found.' });
    if (member.role === 'org-owner') {
      return res.status(400).json({ success: false, message: 'Cannot remove the Organization Owner. Transfer ownership first.' });
    }

    member.status = 'removed';
    await member.save();

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: req.organization._id,
      action: 'org:member_removed',
      severity: 'medium',
      resource: 'OrganizationMember',
      resourceId: member._id,
      req,
      details: { removedUserId: req.params.userId },
    });

    res.json({ success: true, message: 'Member removed from organization.' });
  } catch (err) {
    next(err);
  }
};

// POST /api/organizations/:orgId/transfer-ownership
exports.transferOwnership = async (req, res, next) => {
  try {
    const { newOwnerId } = req.body;
    if (!mongoose.isValidObjectId(newOwnerId)) {
      return res.status(400).json({ success: false, message: 'Valid newOwnerId is required.' });
    }
    const target = await OrganizationMember.findOne({
      organization: req.organization._id,
      user: newOwnerId,
      status: 'active',
    });
    if (!target) {
      return res.status(404).json({ success: false, message: 'Target user must be an active member of this organization.' });
    }

    const prevOwnerId = req.organization.owner;
    req.organization.owner = newOwnerId;
    await req.organization.save();

    target.role = 'org-owner';
    await target.save();
    await OrganizationMember.findOneAndUpdate(
      { organization: req.organization._id, user: prevOwnerId },
      { role: 'org-admin' }
    );

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: req.organization._id,
      action: 'org:ownership_transferred',
      severity: 'high',
      resource: 'Organization',
      resourceId: req.organization._id,
      req,
      before: { owner: String(prevOwnerId) },
      after: { owner: String(newOwnerId) },
    });

    res.json({ success: true, message: 'Organization ownership transferred.' });
  } catch (err) {
    next(err);
  }
};

// POST /api/organizations/:orgId/roles
exports.createCustomRole = async (req, res, next) => {
  try {
    const { name, description = '', permissions = [] } = req.body;
    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Role name is required.' });
    }
    const validPerms = permissions.filter((p) => ALL_PERMISSIONS.includes(p) && p !== PERMISSIONS.PLATFORM_ADMIN);
    const key = Organization.slugify(name);

    const role = await Role.create({
      organization: req.organization._id,
      name: String(name).trim(),
      key,
      description: String(description).slice(0, 300),
      permissions: validPerms,
      createdBy: req.user._id,
    });

    res.status(201).json({ success: true, message: 'Custom role created.', data: role });
  } catch (err) {
    next(err);
  }
};

// POST /api/organizations/:orgId/archive
exports.archiveOrganization = async (req, res, next) => {
  try {
    req.organization.isArchived = true;
    req.organization.archivedAt = new Date();
    req.organization.archivedBy = req.user._id;
    await req.organization.save();

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: req.organization._id,
      action: 'org:archived',
      severity: 'high',
      resource: 'Organization',
      resourceId: req.organization._id,
      req,
    });

    res.json({ success: true, message: 'Organization archived.' });
  } catch (err) {
    next(err);
  }
};
