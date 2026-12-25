'use strict';

/**
 * Granular Permission Matrix — Single Source of Truth
 * Default Roles (Enterprise RBAC):
 * - platform-super-admin
 * - org-owner
 * - org-admin
 * - security-admin
 * - project-manager
 * - team-lead
 * - member
 * - guest
 * - viewer
 */

const PERMISSIONS = Object.freeze({
  // Organization
  ORG_READ: 'org:read',
  ORG_UPDATE: 'org:update',
  ORG_DELETE: 'org:delete',
  ORG_TRANSFER_OWNER: 'org:transfer_owner',
  ORG_INVITE_MEMBERS: 'org:invite_members',
  ORG_MANAGE_MEMBERS: 'org:manage_members',
  ORG_MANAGE_ROLES: 'org:manage_roles',
  ORG_MANAGE_BILLING: 'org:manage_billing',
  ORG_VIEW_ANALYTICS: 'org:view_analytics',

  // Security & Audit
  SECURITY_VIEW: 'security:view',
  SECURITY_MANAGE_POLICIES: 'security:manage_policies',
  SECURITY_MANAGE_INCIDENTS: 'security:manage_incidents',
  SECURITY_REVOKE_SESSIONS: 'security:revoke_sessions',
  SECURITY_SUSPEND_USERS: 'security:suspend_users',
  AUDIT_VIEW: 'audit:view',
  AUDIT_EXPORT: 'audit:export',
  AUDIT_VERIFY: 'audit:verify',

  // Projects
  PROJECT_CREATE: 'project:create',
  PROJECT_READ: 'project:read',
  PROJECT_UPDATE: 'project:update',
  PROJECT_DELETE: 'project:delete',
  PROJECT_MANAGE_MEMBERS: 'project:manage_members',

  // Tasks
  TASK_CREATE: 'task:create',
  TASK_READ: 'task:read',
  TASK_UPDATE: 'task:update',
  TASK_DELETE: 'task:delete',
  TASK_ASSIGN: 'task:assign',

  // Messaging & Channels
  MESSAGE_SEND: 'message:send',
  MESSAGE_DELETE_ANY: 'message:delete_any',
  CHANNEL_CREATE: 'channel:create',
  CHANNEL_MANAGE: 'channel:manage',

  // Files & Documents
  FILE_UPLOAD: 'file:upload',
  FILE_READ: 'file:read',
  FILE_DELETE_OWN: 'file:delete_own',
  FILE_DELETE_ANY: 'file:delete_any',
  FILE_RESTORE: 'file:restore',

  // AI & Search & Integrations
  AI_USE: 'ai:use',
  SEARCH_GLOBAL: 'search:global',
  INTEGRATION_MANAGE: 'integration:manage',
  AUTOMATION_MANAGE: 'automation:manage',

  // Platform
  PLATFORM_ADMIN: 'platform:admin',
});

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

const DEFAULT_ROLES = Object.freeze({
  'platform-super-admin': {
    label: 'Platform Super Admin',
    description: 'Full platform-level administrative and security privileges.',
    permissions: ALL_PERMISSIONS,
  },
  'org-owner': {
    label: 'Organization Owner',
    description: 'Complete ownership of the organization, billing, security, and members.',
    permissions: ALL_PERMISSIONS.filter((p) => p !== PERMISSIONS.PLATFORM_ADMIN),
  },
  'org-admin': {
    label: 'Organization Admin',
    description: 'Manage workspace members, roles, projects, analytics, and settings.',
    permissions: [
      PERMISSIONS.ORG_READ, PERMISSIONS.ORG_UPDATE, PERMISSIONS.ORG_INVITE_MEMBERS,
      PERMISSIONS.ORG_MANAGE_MEMBERS, PERMISSIONS.ORG_MANAGE_ROLES, PERMISSIONS.ORG_VIEW_ANALYTICS,
      PERMISSIONS.SECURITY_VIEW, PERMISSIONS.AUDIT_VIEW, PERMISSIONS.AUDIT_EXPORT,
      PERMISSIONS.PROJECT_CREATE, PERMISSIONS.PROJECT_READ, PERMISSIONS.PROJECT_UPDATE,
      PERMISSIONS.PROJECT_DELETE, PERMISSIONS.PROJECT_MANAGE_MEMBERS,
      PERMISSIONS.TASK_CREATE, PERMISSIONS.TASK_READ, PERMISSIONS.TASK_UPDATE,
      PERMISSIONS.TASK_DELETE, PERMISSIONS.TASK_ASSIGN,
      PERMISSIONS.MESSAGE_SEND, PERMISSIONS.MESSAGE_DELETE_ANY, PERMISSIONS.CHANNEL_CREATE, PERMISSIONS.CHANNEL_MANAGE,
      PERMISSIONS.FILE_UPLOAD, PERMISSIONS.FILE_READ, PERMISSIONS.FILE_DELETE_OWN,
      PERMISSIONS.FILE_DELETE_ANY, PERMISSIONS.FILE_RESTORE,
      PERMISSIONS.AI_USE, PERMISSIONS.SEARCH_GLOBAL, PERMISSIONS.INTEGRATION_MANAGE, PERMISSIONS.AUTOMATION_MANAGE,
    ],
  },
  'security-admin': {
    label: 'Security Administrator',
    description: 'Manage security policies, alerts, incidents, sessions, and audit logs.',
    permissions: [
      PERMISSIONS.ORG_READ, PERMISSIONS.ORG_VIEW_ANALYTICS,
      PERMISSIONS.SECURITY_VIEW, PERMISSIONS.SECURITY_MANAGE_POLICIES,
      PERMISSIONS.SECURITY_MANAGE_INCIDENTS, PERMISSIONS.SECURITY_REVOKE_SESSIONS,
      PERMISSIONS.SECURITY_SUSPEND_USERS,
      PERMISSIONS.AUDIT_VIEW, PERMISSIONS.AUDIT_EXPORT, PERMISSIONS.AUDIT_VERIFY,
      PERMISSIONS.PROJECT_READ, PERMISSIONS.TASK_READ, PERMISSIONS.FILE_READ,
      PERMISSIONS.SEARCH_GLOBAL,
    ],
  },
  'project-manager': {
    label: 'Project Manager',
    description: 'Plan projects, manage sprints/tasks, assign work, and view reports.',
    permissions: [
      PERMISSIONS.ORG_READ, PERMISSIONS.ORG_VIEW_ANALYTICS, PERMISSIONS.ORG_INVITE_MEMBERS,
      PERMISSIONS.PROJECT_CREATE, PERMISSIONS.PROJECT_READ, PERMISSIONS.PROJECT_UPDATE, PERMISSIONS.PROJECT_MANAGE_MEMBERS,
      PERMISSIONS.TASK_CREATE, PERMISSIONS.TASK_READ, PERMISSIONS.TASK_UPDATE, PERMISSIONS.TASK_DELETE, PERMISSIONS.TASK_ASSIGN,
      PERMISSIONS.MESSAGE_SEND, PERMISSIONS.CHANNEL_CREATE,
      PERMISSIONS.FILE_UPLOAD, PERMISSIONS.FILE_READ, PERMISSIONS.FILE_DELETE_OWN,
      PERMISSIONS.AI_USE, PERMISSIONS.SEARCH_GLOBAL, PERMISSIONS.AUTOMATION_MANAGE,
    ],
  },
  'team-lead': {
    label: 'Team Lead',
    description: 'Lead project execution, manage project members, tasks, and channels.',
    permissions: [
      PERMISSIONS.ORG_READ, PERMISSIONS.ORG_INVITE_MEMBERS,
      PERMISSIONS.PROJECT_CREATE, PERMISSIONS.PROJECT_READ, PERMISSIONS.PROJECT_UPDATE, PERMISSIONS.PROJECT_MANAGE_MEMBERS,
      PERMISSIONS.TASK_CREATE, PERMISSIONS.TASK_READ, PERMISSIONS.TASK_UPDATE, PERMISSIONS.TASK_ASSIGN,
      PERMISSIONS.MESSAGE_SEND, PERMISSIONS.CHANNEL_CREATE,
      PERMISSIONS.FILE_UPLOAD, PERMISSIONS.FILE_READ, PERMISSIONS.FILE_DELETE_OWN,
      PERMISSIONS.AI_USE, PERMISSIONS.SEARCH_GLOBAL,
    ],
  },
  member: {
    label: 'Member',
    description: 'Standard collaborator with access to assigned projects, tasks, chat, and files.',
    permissions: [
      PERMISSIONS.ORG_READ,
      PERMISSIONS.PROJECT_CREATE, PERMISSIONS.PROJECT_READ,
      PERMISSIONS.TASK_CREATE, PERMISSIONS.TASK_READ, PERMISSIONS.TASK_UPDATE,
      PERMISSIONS.MESSAGE_SEND,
      PERMISSIONS.FILE_UPLOAD, PERMISSIONS.FILE_READ, PERMISSIONS.FILE_DELETE_OWN,
      PERMISSIONS.AI_USE, PERMISSIONS.SEARCH_GLOBAL,
    ],
  },
  guest: {
    label: 'Guest',
    description: 'Restricted external collaborator limited to explicitly assigned resources.',
    permissions: [
      PERMISSIONS.ORG_READ,
      PERMISSIONS.PROJECT_READ,
      PERMISSIONS.TASK_READ,
      PERMISSIONS.MESSAGE_SEND,
      PERMISSIONS.FILE_READ,
    ],
  },
  viewer: {
    label: 'Read-Only Viewer',
    description: 'Read-only access to authorized projects, tasks, and files.',
    permissions: [
      PERMISSIONS.ORG_READ,
      PERMISSIONS.PROJECT_READ,
      PERMISSIONS.TASK_READ,
      PERMISSIONS.FILE_READ,
    ],
  },
});

const ALL_ROLE_KEYS = Object.keys(DEFAULT_ROLES);

const resolveMemberPermissions = (member, customRoleDoc = null) => {
  if (!member) return [];
  const base = customRoleDoc?.permissions?.length
    ? customRoleDoc.permissions
    : (DEFAULT_ROLES[member.role]?.permissions || DEFAULT_ROLES.viewer.permissions);

  const permSet = new Set(base);
  if (Array.isArray(member.extraPermissions)) {
    for (const p of member.extraPermissions) permSet.add(p);
  }
  if (Array.isArray(member.deniedPermissions)) {
    for (const p of member.deniedPermissions) permSet.delete(p);
  }
  return Array.from(permSet);
};

const hasPermission = (permissions, required) => {
  if (!Array.isArray(permissions)) return false;
  return permissions.includes(PERMISSIONS.PLATFORM_ADMIN) || permissions.includes(required);
};

module.exports = {
  PERMISSIONS,
  ALL_PERMISSIONS,
  DEFAULT_ROLES,
  ALL_ROLE_KEYS,
  resolveMemberPermissions,
  hasPermission,
};
