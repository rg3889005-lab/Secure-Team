'use strict';

const Document = require('../models/Document');
const Project = require('../models/Project');
const { log } = require('../services/auditService');

const canAccessDoc = async (doc, userId) => {
  const uid = userId.toString();
  if (doc.author.toString() === uid) return true;
  if (Array.isArray(doc.collaborators) && doc.collaborators.some((c) => c.toString() === uid)) return true;
  if (doc.project) {
    const project = await Project.findById(doc.project);
    if (project && project.isMember(userId)) return true;
  }
  return false;
};

// GET /api/documents
exports.getDocuments = async (req, res, next) => {
  try {
    const uid = req.user._id;
    const myProjects = await Project.find({
      $or: [{ owner: uid }, { teamLeader: uid }, { 'members.user': uid }],
    }).select('_id');
    const projectIds = myProjects.map((p) => p._id);

    const query = {
      isArchived: false,
      $or: [
        { author: uid },
        { collaborators: uid },
        ...(projectIds.length ? [{ project: { $in: projectIds } }] : []),
      ],
    };
    if (req.query.projectId) {
      const p = await Project.findById(req.query.projectId);
      if (!p || !p.isMember(uid)) return res.status(403).json({ success: false, message: 'Access denied.' });
      query.project = req.query.projectId;
      delete query.$or;
    }

    const docs = await Document.find(query)
      .select('-versions')
      .populate('author', 'name avatar')
      .populate('lastEditedBy', 'name avatar')
      .populate('project', 'name')
      .sort({ updatedAt: -1 })
      .limit(100);

    res.json({ success: true, data: docs });
  } catch (err) {
    next(err);
  }
};

// POST /api/documents
exports.createDocument = async (req, res, next) => {
  try {
    const { title, content = '', folder = 'General', projectId = null, tags = [] } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Document title is required.' });
    }

    let orgId = req.user.activeOrganization || null;
    if (projectId) {
      const project = await Project.findById(projectId);
      if (!project || !project.isMember(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this project.' });
      }
      orgId = project.organization || orgId;
    }

    const doc = await Document.create({
      organization: orgId,
      project: projectId || null,
      title: String(title).trim().slice(0, 200),
      content: String(content),
      folder: String(folder).trim().slice(0, 80) || 'General',
      tags: Array.isArray(tags) ? tags.slice(0, 10) : [],
      author: req.user._id,
      lastEditedBy: req.user._id,
      visibility: projectId ? 'project' : 'private',
      version: 1,
      versions: [{ version: 1, title: String(title).trim(), content: String(content), editedBy: req.user._id }],
    });

    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'project:updated', resource: 'Document', resourceId: doc._id, req, details: { title: doc.title } });
    res.status(201).json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
};

// GET /api/documents/:docId
exports.getDocument = async (req, res, next) => {
  try {
    const doc = await Document.findById(req.params.docId)
      .populate('author', 'name avatar email')
      .populate('lastEditedBy', 'name avatar')
      .populate('versions.editedBy', 'name')
      .populate('project', 'name');
    if (!doc || doc.isArchived) return res.status(404).json({ success: false, message: 'Document not found.' });
    if (!(await canAccessDoc(doc, req.user._id))) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/documents/:docId (auto-creates version snapshot, retains latest 30)
exports.updateDocument = async (req, res, next) => {
  try {
    const doc = await Document.findById(req.params.docId);
    if (!doc || doc.isArchived) return res.status(404).json({ success: false, message: 'Document not found.' });
    if (!(await canAccessDoc(doc, req.user._id))) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const { title, content, folder, tags } = req.body;
    const contentChanged = content !== undefined && content !== doc.content;
    const titleChanged = title !== undefined && String(title).trim() !== doc.title;

    if (titleChanged) doc.title = String(title).trim().slice(0, 200);
    if (contentChanged) doc.content = String(content);
    if (folder !== undefined) doc.folder = String(folder).trim().slice(0, 80) || 'General';
    if (Array.isArray(tags)) doc.tags = tags.slice(0, 10);

    if (contentChanged || titleChanged) {
      doc.version = (doc.version || 1) + 1;
      doc.versions.push({
        version: doc.version,
        title: doc.title,
        content: doc.content,
        editedBy: req.user._id,
        savedAt: new Date(),
      });
      if (doc.versions.length > 30) {
        doc.versions = doc.versions.slice(-30);
      }
    }

    doc.lastEditedBy = req.user._id;
    await doc.save();

    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
};

// POST /api/documents/:docId/restore/:versionNum
exports.restoreVersion = async (req, res, next) => {
  try {
    const doc = await Document.findById(req.params.docId);
    if (!doc || doc.isArchived) return res.status(404).json({ success: false, message: 'Document not found.' });
    if (!(await canAccessDoc(doc, req.user._id))) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const targetVer = Number(req.params.versionNum);
    const snap = doc.versions.find((v) => v.version === targetVer);
    if (!snap) return res.status(404).json({ success: false, message: 'Version not found.' });

    doc.title = snap.title;
    doc.content = snap.content;
    doc.version = (doc.version || 1) + 1;
    doc.versions.push({
      version: doc.version,
      title: doc.title,
      content: doc.content,
      editedBy: req.user._id,
      savedAt: new Date(),
    });
    doc.lastEditedBy = req.user._id;
    await doc.save();

    res.json({ success: true, message: `Restored version v${targetVer}.`, data: doc });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/documents/:docId
exports.deleteDocument = async (req, res, next) => {
  try {
    const doc = await Document.findById(req.params.docId);
    if (!doc || doc.isArchived) return res.status(404).json({ success: false, message: 'Document not found.' });
    if (doc.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Only the document author can delete this document.' });
    }
    doc.isArchived = true;
    await doc.save();
    res.json({ success: true, message: 'Document archived.' });
  } catch (err) {
    next(err);
  }
};
