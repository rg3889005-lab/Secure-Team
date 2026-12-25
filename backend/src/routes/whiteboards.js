'use strict';

const router = require('express').Router();
const whiteboardController = require('../controllers/whiteboardController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', whiteboardController.getWhiteboards);
router.post('/', whiteboardController.createWhiteboard);
router.get('/:boardId', whiteboardController.getWhiteboard);
router.patch('/:boardId', whiteboardController.updateWhiteboard);
router.delete('/:boardId', whiteboardController.deleteWhiteboard);

module.exports = router;
