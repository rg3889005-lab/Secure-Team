'use strict';

const mongoose = require('mongoose');
const Organization = require('../models/Organization');
const OrganizationMember = require('../models/OrganizationMember');
const Role = require('../models/Role');
const { resolveMemberPermissions, hasPermission, PERMISSIONS } = require('../config/permissions');
const { log } = require('../services/auditService');

/**
 * Resolve organization tenant from:
 *   1. req.params.orgId
 *   2. X-Organization-Id header
 *   3. req.query.organizationId
 *   4. req.user.activeOrganization
 * Strict server-side membership validation prevents cross-tenant leakage.
 */
const resolveTenant = async (req, res, next) => {
  try {
    const candidateId =
      req.params.orgId ||
      req.headers['x-organization-id'] ||
      req.query.organizationId ||
      req.user?.activeOrganization;

    if (!candidateId) {
      return next();
    }

    if (!mongoose.isValidObjectId(candidateId)) {
      return res.status(400).json({ success: false, message: 'Invalid organization identifier.' });
    }

    const org = await Organization.findById(candidateId);
    if (!org || org.isArchived) {
      return res.status(404).json({ success: false, message: 'Organization not found or archived.' });
    }

    const membership = await OrganizationMember.findOne({
      organization: org._id,
      user: req.user._id,
      status: 'active',
    });

    if (!membership && req.user.role !== 'admin') {
      await log({
        actor: req.user._id,
        actorEmail: req.user.email,
        organization: org._id,
        action: 'security:unauthorized_access',
        resource: 'Organization',
        resourceId: org._id,
        outcome: 'failure',
        req,
        details: { reason: 'cross_tenant_access_denied' },
      });
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not a member of this organization.',
      });
    }

    // Optional IP Allowlist check per organization
    if (
      org.securityPolicy?.ipAllowlistEnabled &&
      Array.isArray(org.securityPolicy.ipAllowlist) &&
      org.securityPolicy.ipAllowlist.length > 0
    ) {
      const clientIp = (req.ip || req.connection?.remoteAddress || '').replace('::ffff:', '');
      if (!org.securityPolicy.ipAllowlist.includes(clientIp)) {
        await log({
          actor: req.user._id,
          actorEmail: req.user.email,
          organization: org._id,
          action: 'security:unauthorized_access',
          resource: 'Organization',
          resourceId: org._id,
          outcome: 'failure',
          req,
          details: { reason: 'ip_not_allowlisted', clientIp },
        });
        return res.status(403).json({
          success: false,
          message: 'Access denied: Your IP address is not allowlisted for this organization.',
        });
      }
    }

    let customRole = null;
    if (membership?.customRole) {
      customRole = await Role.findById(membership.customRole);
    }

    const permissions = membership
      ? resolveMemberPermissions(membership, customRole)
      : [PERMISSIONS.PLATFORM_ADMIN];

    req.organization = org;
    req.orgMembership = membership;
    req.orgPermissions = permissions;
    next();
  } catch (err) {
    next(err);
  }
};

const requireOrgMember = async (req, res, next) => {
  await resolveTenant(req, res, (err) => {
    if (err) return next(err);
    if (!req.organization) {
      return res.status(400).json({
        success: false,
        message: 'Organization context required. Provide X-Organization-Id header or select a workspace.',
      });
    }
    next();
  });
};

const requirePermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    // Platform global admin passes platform/admin checks unless tenant-restricted explicitly
    if (req.user.role === 'admin' && !req.orgMembership) {
      return next();
    }
    if (hasPermission(req.orgPermissions || [], permission)) {
      return next();
    }
    log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: req.organization?._id || null,
      action: 'security:unauthorized_access',
      resource: 'Permission',
      outcome: 'failure',
      req,
      details: { requiredPermission: permission, userRole: req.orgMembership?.role || req.user.role },
    }).catch(() => {});

    return res.status(403).json({
      success: false,
      message: `Insufficient permissions. Required permission: ${permission}`,
      code: 'PERMISSION_DENIED',
    });
  };
};

const requireAnyPermission = (permissions) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (req.user.role === 'admin' && !req.orgMembership) {
      return next();
    }
    const userPerms = req.orgPermissions || [];
    if (permissions.some((p) => hasPermission(userPerms, p))) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: 'Insufficient permissions to perform this action.',
      code: 'PERMISSION_DENIED',
    });
  };
};

module.exports = {
  resolveTenant,
  requireOrgMember,
  requirePermission,
  requireAnyPermission,
};
