'use strict';

const router = require('express').Router();
const orgController = require('../controllers/organizationController');
const { authenticate } = require('../middleware/auth');
const { requireOrgMember, requirePermission } = require('../middleware/rbac');
const { PERMISSIONS } = require('../config/permissions');

router.use(authenticate);

router.get('/permissions/matrix', orgController.getPermissionMatrix);
router.get('/my', orgController.getMyOrganizations);
router.post('/', orgController.createOrganization);
router.post('/invitations/accept', orgController.acceptOrgInvitation);

router.get('/:orgId', requireOrgMember, requirePermission(PERMISSIONS.ORG_READ), orgController.getOrganization);
router.post('/:orgId/switch', requireOrgMember, orgController.switchOrganization);
router.patch('/:orgId', requireOrgMember, requirePermission(PERMISSIONS.ORG_UPDATE), orgController.updateOrganization);
router.patch('/:orgId/security-policy', requireOrgMember, requirePermission(PERMISSIONS.SECURITY_MANAGE_POLICIES), orgController.updateSecurityPolicy);
router.get('/:orgId/members', requireOrgMember, requirePermission(PERMISSIONS.ORG_READ), orgController.getMembers);
router.post('/:orgId/invitations', requireOrgMember, requirePermission(PERMISSIONS.ORG_INVITE_MEMBERS), orgController.inviteMember);
router.patch('/:orgId/members/:userId/role', requireOrgMember, requirePermission(PERMISSIONS.ORG_MANAGE_ROLES), orgController.updateMemberRole);
router.delete('/:orgId/members/:userId', requireOrgMember, requirePermission(PERMISSIONS.ORG_MANAGE_MEMBERS), orgController.removeMember);
router.post('/:orgId/transfer-ownership', requireOrgMember, requirePermission(PERMISSIONS.ORG_TRANSFER_OWNER), orgController.transferOwnership);
router.post('/:orgId/roles', requireOrgMember, requirePermission(PERMISSIONS.ORG_MANAGE_ROLES), orgController.createCustomRole);
router.post('/:orgId/archive', requireOrgMember, requirePermission(PERMISSIONS.ORG_DELETE), orgController.archiveOrganization);

module.exports = router;
