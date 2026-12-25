'use strict';

const Meeting = require('../models/Meeting');
const Project = require('../models/Project');

const canAccessMeeting = async (meeting, userId) => {
  const uid = userId.toString();
  if (meeting.host.toString() === uid) return true;
  if (Array.isArray(meeting.participants) && meeting.participants.some((p) => p.toString() === uid)) return true;
  if (meeting.project) {
    const project = await Project.findById(meeting.project);
    if (project && project.isMember(userId)) return true;
  }
  return false;
};

exports.getMeetings = async (req, res, next) => {
  try {
    const uid = req.user._id;
    const myProjects = await Project.find({
      $or: [{ owner: uid }, { teamLeader: uid }, { 'members.user': uid }],
    }).select('_id');
    const projectIds = myProjects.map((p) => p._id);

    const meetings = await Meeting.find({
      $or: [{ host: uid }, { participants: uid }, ...(projectIds.length ? [{ project: { $in: projectIds } }] : [])],
    })
      .populate('host', 'name avatar email')
      .populate('project', 'name')
      .sort({ scheduledAt: -1 })
      .limit(50);

    const mediaConfigured = Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
    res.json({ success: true, data: meetings, mediaServerConfigured: mediaConfigured });
  } catch (err) {
    next(err);
  }
};

exports.createMeeting = async (req, res, next) => {
  try {
    const { title, description = '', projectId = null, scheduledAt, durationMinutes = 30, participantIds = [] } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Meeting title is required.' });
    }

    let orgId = req.user.activeOrganization || null;
    if (projectId) {
      const project = await Project.findById(projectId);
      if (!project || !project.isMember(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this project.' });
      }
      orgId = project.organization || orgId;
    }

    const meeting = await Meeting.create({
      organization: orgId,
      project: projectId || null,
      title: String(title).trim().slice(0, 200),
      description: String(description).slice(0, 2000),
      host: req.user._id,
      participants: Array.from(new Set([req.user._id.toString(), ...(Array.isArray(participantIds) ? participantIds : [])])),
      scheduledAt: scheduledAt ? new Date(scheduledAt) : new Date(),
      durationMinutes: Math.min(480, Math.max(5, Number(durationMinutes) || 30)),
    });

    const mediaConfigured = Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
    res.status(201).json({ success: true, data: meeting, mediaServerConfigured: mediaConfigured });
  } catch (err) {
    next(err);
  }
};

exports.updateMeetingStatus = async (req, res, next) => {
  try {
    const meeting = await Meeting.findById(req.params.meetingId);
    if (!meeting) return res.status(404).json({ success: false, message: 'Meeting not found.' });
    if (!(await canAccessMeeting(meeting, req.user._id))) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const { status, notes } = req.body;
    if (status && ['scheduled', 'live', 'ended', 'cancelled'].includes(status)) {
      if (meeting.host.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'Only the meeting host can change meeting status.' });
      }
      meeting.status = status;
      if (status === 'ended') meeting.endedAt = new Date();
    }
    if (notes !== undefined) meeting.notes = String(notes).slice(0, 10000);
    await meeting.save();

    res.json({ success: true, data: meeting });
  } catch (err) {
    next(err);
  }
};
