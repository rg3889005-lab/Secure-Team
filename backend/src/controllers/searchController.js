'use strict';

const User = require('../models/User');
const Project = require('../models/Project');
const Task = require('../models/Task');
const File = require('../models/File');
const ProjectMessage = require('../models/ProjectMessage');
const Document = require('../models/Document');

const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/search?q=term&type=all|users|projects|tasks|files|messages
exports.globalSearch = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const type = String(req.query.type || 'all').toLowerCase();

    if (q.length < 2) {
      return res.json({
        success: true,
        data: { users: [], projects: [], tasks: [], files: [], messages: [], documents: [] },
      });
    }

    const regex = new RegExp(escapeRegex(q), 'i');
    const uid = req.user._id;

    // Strictly discover ONLY projects the authenticated user belongs to
    const memberProjects = await Project.find({
      $or: [{ owner: uid }, { teamLeader: uid }, { 'members.user': uid }],
      isArchived: false,
    }).select('_id');
    const projectIds = memberProjects.map((p) => p._id);

    const [users, projects, tasks, files, messages, documents] = await Promise.all([
      (type === 'all' || type === 'users')
        ? User.find({
            $or: [{ name: regex }, { email: regex }, { department: regex }],
            isActive: true,
          })
            .select('name email avatar role department')
            .limit(8)
        : [],
      (type === 'all' || type === 'projects')
        ? Project.find({
            _id: { $in: projectIds },
            $or: [{ name: regex }, { description: regex }, { category: regex }],
          })
            .select('name category status visibility updatedAt')
            .limit(8)
        : [],
      (type === 'all' || type === 'tasks')
        ? Task.find({
            $and: [
              { $or: [{ project: { $in: projectIds } }, { creator: uid }, { assignee: uid }] },
              { $or: [{ title: regex }, { description: regex }] },
            ],
            isArchived: false,
          })
            .select('title status priority project dueDate')
            .populate('project', 'name')
            .limit(10)
        : [],
      (type === 'all' || type === 'files')
        ? File.find({
            $and: [
              { $or: [{ project: { $in: projectIds } }, { uploader: uid }] },
              { originalName: regex },
            ],
            isDeleted: false,
          })
            .select('originalName mimeType size project createdAt')
            .populate('project', 'name')
            .limit(8)
        : [],
      (type === 'all' || type === 'messages')
        ? ProjectMessage.find({
            project: { $in: projectIds },
            content: regex,
          })
            .select('content project sender createdAt')
            .populate('project', 'name')
            .populate('sender', 'name')
            .sort({ createdAt: -1 })
            .limit(8)
        : [],
      (type === 'all' || type === 'documents')
        ? Document.find({
            $and: [
              {
                $or: [
                  { project: { $in: projectIds } },
                  { author: uid },
                  { collaborators: uid },
                ],
              },
              { $or: [{ title: regex }, { content: regex }, { folder: regex }, { tags: regex }] },
            ],
            isArchived: false,
          })
            .select('title folder project updatedAt version tags')
            .populate('project', 'name')
            .sort({ updatedAt: -1 })
            .limit(8)
        : [],
    ]);

    res.json({
      success: true,
      query: q,
      data: { users, projects, tasks, files, messages, documents },
    });
  } catch (err) {
    next(err);
  }
};
