'use strict';

const router = require('express').Router();
const aiController = require('../controllers/aiController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/status', aiController.getStatus);
router.post('/chat', aiController.chat);

module.exports = router;
