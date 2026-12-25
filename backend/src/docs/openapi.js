'use strict';

/**
 * OpenAPI 3.0.3 Specification for Secure-Team 2.0 API
 * Served at GET /api/docs/openapi.json
 */

const buildOpenApiSpec = () => ({
  openapi: '3.0.3',
  info: {
    title: 'Secure-Team 2.0 Enterprise Collaboration API',
    version: '2.0.0',
    description:
      'REST & Socket.IO backend for Secure-Team 2.0: multi-tenant workspaces, granular RBAC, hardened JWT authentication with TOTP 2FA & session revocation, Security Center, tamper-evident hash-chained audit logs, project management, real-time messaging, secure files, global search, and AI Copilot.',
  },
  servers: [
    { url: '/api/v1', description: 'Versioned API v1' },
    { url: '/api', description: 'Backward-compatible API alias' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      orgHeader: { type: 'apiKey', in: 'header', name: 'X-Organization-Id' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': { get: { summary: 'Liveness probe', security: [], responses: { 200: { description: 'OK' } } } },
    '/ready': { get: { summary: 'Readiness probe (DB & service status)', security: [], responses: { 200: { description: 'Ready' }, 503: { description: 'Not ready' } } } },
    '/auth/register': { post: { tags: ['Auth'], security: [], summary: 'Register a new user', responses: { 201: { description: 'Created' } } } },
    '/auth/login': { post: { tags: ['Auth'], security: [], summary: 'Authenticate (returns accessToken or 2FA challenge)', responses: { 200: { description: 'Authenticated or 2FA required' }, 423: { description: 'Account temporarily locked' } } } },
    '/auth/2fa/verify': { post: { tags: ['Auth'], security: [], summary: 'Complete login using TOTP code or recovery code', responses: { 200: { description: 'Authenticated' } } } },
    '/auth/refresh': { post: { tags: ['Auth'], security: [], summary: 'Rotate HttpOnly refresh token cookie', responses: { 200: { description: 'Rotated' } } } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke current session & clear refresh cookie', responses: { 200: { description: 'Logged out' } } } },
    '/organizations/my': { get: { tags: ['Organizations'], summary: 'List authenticated user organizations', responses: { 200: { description: 'OK' } } } },
    '/organizations': { post: { tags: ['Organizations'], summary: 'Create a new organization workspace', responses: { 201: { description: 'Created' } } } },
    '/organizations/permissions/matrix': { get: { tags: ['Organizations'], summary: 'Get enterprise RBAC role & permission matrix', responses: { 200: { description: 'OK' } } } },
    '/organizations/{orgId}/switch': { post: { tags: ['Organizations'], summary: 'Switch active workspace', responses: { 200: { description: 'Switched' } } } },
    '/organizations/{orgId}/security-policy': { patch: { tags: ['Organizations'], summary: 'Update org security policy', responses: { 200: { description: 'Updated' } } } },
    '/organizations/{orgId}/invitations': { post: { tags: ['Organizations'], summary: 'Invite user to organization', responses: { 201: { description: 'Invited' } } } },
    '/organizations/{orgId}/transfer-ownership': { post: { tags: ['Organizations'], summary: 'Transfer organization ownership', responses: { 200: { description: 'Transferred' } } } },
    '/security/sessions': { get: { tags: ['Security'], summary: 'List active device sessions', responses: { 200: { description: 'OK' } } } },
    '/security/sessions/logout-all': { post: { tags: ['Security'], summary: 'Revoke all active device sessions', responses: { 200: { description: 'Revoked' } } } },
    '/security/login-history': { get: { tags: ['Security'], summary: 'View personal login history', responses: { 200: { description: 'OK' } } } },
    '/security/2fa/setup': { post: { tags: ['Security'], summary: 'Initialize TOTP 2FA secret', responses: { 200: { description: 'OK' } } } },
    '/security/2fa/enable': { post: { tags: ['Security'], summary: 'Confirm TOTP code & generate hashed recovery codes', responses: { 200: { description: 'Enabled' } } } },
    '/security/2fa/disable': { post: { tags: ['Security'], summary: 'Disable TOTP 2FA', responses: { 200: { description: 'Disabled' } } } },
    '/security/center': { get: { tags: ['Security Center'], summary: 'Real-time security metrics & config posture (Admin)', responses: { 200: { description: 'OK' } } } },
    '/security/incidents': { get: { tags: ['Security Center'], summary: 'List security incidents', responses: { 200: { description: 'OK' } } }, post: { tags: ['Security Center'], summary: 'Create security incident', responses: { 201: { description: 'Created' } } } },
    '/security/audit/verify': { get: { tags: ['Audit'], summary: 'Verify tamper-evident audit SHA-256 hash chain', responses: { 200: { description: 'Verified' } } } },
    '/security/audit/export': { get: { tags: ['Audit'], summary: 'Export audit logs as CSV', responses: { 200: { description: 'CSV stream' } } } },
    '/projects/my': { get: { tags: ['Projects'], summary: 'List user projects', responses: { 200: { description: 'OK' } } } },
    '/projects/{projectId}/invitations': { post: { tags: ['Invitations'], summary: 'Send email/in-app project invitation (returns shareable link when email unconfigured)', responses: { 201: { description: 'Created' } } } },
    '/tasks': { get: { tags: ['Tasks'], summary: 'List authorized tasks', responses: { 200: { description: 'OK' } } }, post: { tags: ['Tasks'], summary: 'Create task', responses: { 201: { description: 'Created' } } } },
    '/files': { get: { tags: ['Files'], summary: 'List authorized files', responses: { 200: { description: 'OK' } } }, post: { tags: ['Files'], summary: 'Upload file with magic-byte verification & SHA-256 digest', responses: { 201: { description: 'Uploaded' } } } },
    '/files/trash': { get: { tags: ['Files'], summary: 'List soft-deleted files in recycle bin', responses: { 200: { description: 'OK' } } } },
    '/files/{fileId}/restore': { post: { tags: ['Files'], summary: 'Restore soft-deleted file', responses: { 200: { description: 'Restored' } } } },
    '/search': { get: { tags: ['Search'], summary: 'Permission-aware global workspace search', responses: { 200: { description: 'OK' } } } },
    '/ai/status': { get: { tags: ['AI Copilot'], summary: 'Check configured AI provider', responses: { 200: { description: 'OK' } } } },
    '/ai/chat': { post: { tags: ['AI Copilot'], summary: 'Permission-grounded AI Copilot query', responses: { 200: { description: 'OK' }, 503: { description: 'AI not configured' } } } },
    '/documents': { get: { tags: ['Documents'], summary: 'List accessible Markdown documents', responses: { 200: { description: 'OK' } } }, post: { tags: ['Documents'], summary: 'Create document', responses: { 201: { description: 'Created' } } } },
    '/documents/{documentId}': { get: { tags: ['Documents'], summary: 'Get document (author/collaborator/project-member only)', responses: { 200: { description: 'OK' }, 403: { description: 'Forbidden' } } }, patch: { tags: ['Documents'], summary: 'Update document and snapshot version history', responses: { 200: { description: 'Updated' } } }, delete: { tags: ['Documents'], summary: 'Delete document', responses: { 200: { description: 'Deleted' } } } },
    '/documents/{documentId}/restore/{versionNum}': { post: { tags: ['Documents'], summary: 'Restore previous document version', responses: { 200: { description: 'Restored' } } } },
    '/whiteboards': { get: { tags: ['Whiteboards'], summary: 'List accessible whiteboards', responses: { 200: { description: 'OK' } } }, post: { tags: ['Whiteboards'], summary: 'Create whiteboard', responses: { 201: { description: 'Created' } } } },
    '/whiteboards/{whiteboardId}': { get: { tags: ['Whiteboards'], summary: 'Get whiteboard', responses: { 200: { description: 'OK' }, 403: { description: 'Forbidden' } } }, patch: { tags: ['Whiteboards'], summary: 'Save whiteboard canvas elements', responses: { 200: { description: 'Updated' } } }, delete: { tags: ['Whiteboards'], summary: 'Delete whiteboard', responses: { 200: { description: 'Deleted' } } } },
    '/meetings': { get: { tags: ['Meetings'], summary: 'List meetings visible to user', responses: { 200: { description: 'OK' } } }, post: { tags: ['Meetings'], summary: 'Schedule meeting with unique room code', responses: { 201: { description: 'Created' } } } },
    '/meetings/{meetingId}': { patch: { tags: ['Meetings'], summary: 'Update meeting status or notes (host only)', responses: { 200: { description: 'Updated' }, 403: { description: 'Forbidden' } } } },
    '/projects/{projectId}/messages/{messageId}/react': { post: { tags: ['Messaging'], summary: 'Toggle emoji reaction on project message', responses: { 200: { description: 'OK' }, 403: { description: 'Forbidden' } } } },
    '/projects/{projectId}/messages/{messageId}/pin': { patch: { tags: ['Messaging'], summary: 'Pin/unpin project message (leader only)', responses: { 200: { description: 'OK' }, 403: { description: 'Forbidden' } } } },
    '/projects/{projectId}/messages/{messageId}': { patch: { tags: ['Messaging'], summary: 'Edit own project message', responses: { 200: { description: 'OK' }, 403: { description: 'Forbidden' } } } },
  },
});

module.exports = { buildOpenApiSpec };
