'use strict';

const router = require('express').Router();
const documentController = require('../controllers/documentController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', documentController.getDocuments);
router.post('/', documentController.createDocument);
router.get('/:docId', documentController.getDocument);
router.patch('/:docId', documentController.updateDocument);
router.post('/:docId/restore/:versionNum', documentController.restoreVersion);
router.delete('/:docId', documentController.deleteDocument);

module.exports = router;
