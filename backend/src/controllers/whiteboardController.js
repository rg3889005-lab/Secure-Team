'use strict';

const Whiteboard = require('../models/Whiteboard');
const Project = require('../models/Project');

const canAccessBoard = async (board, userId) => {
  if (board.owner.toString() === userId.toString()) return true;
  if (board.project) {
    const project = await Project.findById(board.project);
    if (project && project.isMember(userId)) return true;
  }
  return false;
};

exports.getWhiteboards = async (req, res, next) => {
  try {
    const uid = req.user._id;
    const myProjects = await Project.find({
      $or: [{ owner: uid }, { teamLeader: uid }, { 'members.user': uid }],
    }).select('_id');
    const projectIds = myProjects.map((p) => p._id);

    const boards = await Whiteboard.find({
      isArchived: false,
      $or: [{ owner: uid }, ...(projectIds.length ? [{ project: { $in: projectIds } }] : [])],
    })
      .populate('owner', 'name avatar')
      .populate('project', 'name')
      .sort({ updatedAt: -1 })
      .limit(50);

    res.json({ success: true, data: boards });
  } catch (err) {
    next(err);
  }
};

exports.createWhiteboard = async (req, res, next) => {
  try {
    const { title, projectId = null, elements = [] } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Whiteboard title is required.' });
    }
    let orgId = req.user.activeOrganization || null;
    if (projectId) {
      const project = await Project.findById(projectId);
      if (!project || !project.isMember(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this project.' });
      }
      orgId = project.organization || orgId;
    }

    const board = await Whiteboard.create({
      organization: orgId,
      project: projectId || null,
      title: String(title).trim().slice(0, 200),
      elements: Array.isArray(elements) ? elements.slice(0, 2000) : [],
      owner: req.user._id,
      lastEditedBy: req.user._id,
    });
    res.status(201).json({ success: true, data: board });
  } catch (err) {
    next(err);
  }
};

exports.getWhiteboard = async (req, res, next) => {
  try {
    const board = await Whiteboard.findById(req.params.boardId).populate('owner', 'name').populate('project', 'name');
    if (!board || board.isArchived) return res.status(404).json({ success: false, message: 'Whiteboard not found.' });
    if (!(await canAccessBoard(board, req.user._id))) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    res.json({ success: true, data: board });
  } catch (err) {
    next(err);
  }
};

exports.updateWhiteboard = async (req, res, next) => {
  try {
    const board = await Whiteboard.findById(req.params.boardId);
    if (!board || board.isArchived) return res.status(404).json({ success: false, message: 'Whiteboard not found.' });
    if (!(await canAccessBoard(board, req.user._id))) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (req.body.title !== undefined) board.title = String(req.body.title).trim().slice(0, 200);
    if (Array.isArray(req.body.elements)) board.elements = req.body.elements.slice(0, 2000);
    board.version = (board.version || 1) + 1;
    board.lastEditedBy = req.user._id;
    await board.save();
    res.json({ success: true, data: board });
  } catch (err) {
    next(err);
  }
};

exports.deleteWhiteboard = async (req, res, next) => {
  try {
    const board = await Whiteboard.findById(req.params.boardId);
    if (!board || board.isArchived) return res.status(404).json({ success: false, message: 'Whiteboard not found.' });
    if (board.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Only the whiteboard owner can delete it.' });
    }
    board.isArchived = true;
    await board.save();
    res.json({ success: true, message: 'Whiteboard deleted.' });
  } catch (err) {
    next(err);
  }
};
