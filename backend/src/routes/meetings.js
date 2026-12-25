'use strict';

const router = require('express').Router();
const meetingController = require('../controllers/meetingController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', meetingController.getMeetings);
router.post('/', meetingController.createMeeting);
router.patch('/:meetingId', meetingController.updateMeetingStatus);

module.exports = router;
