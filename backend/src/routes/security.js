'use strict';

const router = require('express').Router();
const securityController = require('../controllers/securityController');
const { authenticate, requireAdmin } = require('../middleware/auth');

router.use(authenticate);

// User self-service sessions & 2FA
router.get('/sessions', securityController.getMySessions);
router.delete('/sessions/:sessionId', securityController.revokeMySession);
router.post('/sessions/logout-all', securityController.logoutAllDevices);
router.get('/login-history', securityController.getMyLoginHistory);

router.post('/2fa/setup', securityController.setupTwoFactor);
router.post('/2fa/enable', securityController.enableTwoFactor);
router.post('/2fa/disable', securityController.disableTwoFactor);

// Security Center (Admin / Security Admin)
router.get('/center', requireAdmin, securityController.getSecurityCenterOverview);
router.get('/incidents', requireAdmin, securityController.getIncidents);
router.post('/incidents', requireAdmin, securityController.createIncident);
router.patch('/incidents/:incidentId', requireAdmin, securityController.updateIncident);
router.get('/audit/verify', requireAdmin, securityController.verifyAuditIntegrity);
router.get('/audit/export', requireAdmin, securityController.exportAuditCsv);
router.delete('/admin/sessions/:sessionId', requireAdmin, securityController.adminRevokeSession);

module.exports = router;
