'use strict';

const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const File = require('../models/File');
const Project = require('../models/Project');
const { log } = require('../services/auditService');

const UPLOAD_DIR = path.resolve(
  process.env.VERCEL ? path.join('/tmp', 'uploads') : path.join(__dirname, '../../uploads')
);

try {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
} catch (err) {
  console.warn(`Could not create uploads directory at ${UPLOAD_DIR}:`, err.message);
}

const ALLOWED_MIMETYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf',
  'text/plain', 'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
];

const ALLOWED_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.pdf', '.txt', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.zip',
]);

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

// Magic-byte signature verification for binary formats
const validateFileSignature = (filePath, mimeType) => {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead === 0) return false;

    if (mimeType === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (mimeType === 'image/png') return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (mimeType === 'image/gif') return buf.subarray(0, 4).toString('ascii') === 'GIF8';
    if (mimeType === 'image/webp') return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    if (mimeType === 'application/pdf') return buf.subarray(0, 4).toString('ascii') === '%PDF';
    if (
      mimeType === 'application/zip' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ) {
      return buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
    }
    if (mimeType === 'application/msword' || mimeType === 'application/vnd.ms-excel') {
      return buf.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
    }
    // Text/CSV: block obvious HTML/script or PE/ELF executable headers
    if (mimeType === 'text/plain' || mimeType === 'text/csv') {
      const head = buf.subarray(0, bytesRead).toString('utf8').toLowerCase();
      if (buf[0] === 0x4d && buf[1] === 0x5a) return false; // Windows MZ executable
      if (buf[0] === 0x7f && buf[1] === 0x45) return false; // ELF binary
      if (head.includes('<script') || head.includes('<!doctype html')) return false;
      return true;
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
};

const safeFilenameHeader = (name) => {
  return String(name || 'download')
    .replace(/[\r\n"]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_')
    .slice(0, 180);
};

const isInsideUploadDir = (targetPath) => {
  const resolved = path.resolve(targetPath);
  return resolved.startsWith(UPLOAD_DIR + path.sep);
};

const computeSha256 = (filePath) => {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    cb(null, `${uuidv4()}${safeExt}`);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_MIMETYPES.includes(file.mimetype) || (ext && !ALLOWED_EXTENSIONS.has(ext))) {
    cb(new Error(`File type "${file.mimetype}" or extension "${ext}" is not allowed.`), false);
    return;
  }
  cb(null, true);
};

const upload = multer({ storage, fileFilter, limits: { fileSize: MAX_FILE_SIZE } });

exports.uploadMiddleware = upload.single('file');

// POST /api/files
exports.uploadFile = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded.' });
    }

    const { projectId, taskId } = req.body;

    // Validate magic-byte file signature
    if (!validateFileSignature(req.file.path, req.file.mimetype)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({
        success: false,
        message: 'Uploaded file content does not match its declared file type or contains disallowed active content.',
      });
    }

    let orgId = req.user.activeOrganization || null;
    if (projectId) {
      const project = await Project.findById(projectId);
      if (!project) {
        fs.unlinkSync(req.file.path);
        return res.status(404).json({ success: false, message: 'Project not found.' });
      }
      if (!project.isMember(req.user._id)) {
        fs.unlinkSync(req.file.path);
        return res.status(403).json({ success: false, message: 'Access denied to this project.' });
      }
      orgId = project.organization || orgId;
    }

    const sha256 = computeSha256(req.file.path);
    const requireScan = process.env.REQUIRE_MALWARE_SCAN === 'true';
    const hasClamAv = Boolean(process.env.CLAMAV_HOST);
    // Honest scan status: quarantine if scanning is required but unavailable
    const scanStatus = hasClamAv ? 'pending_unscanned' : (requireScan ? 'quarantined' : 'pending_unscanned');

    const fileRecord = await File.create({
      organization: orgId,
      originalName: safeFilenameHeader(req.file.originalname),
      storageName: req.file.filename,
      storagePath: req.file.path,
      mimeType: req.file.mimetype,
      size: req.file.size,
      uploader: req.user._id,
      project: projectId || null,
      task: taskId || null,
      sha256,
      scanStatus,
    });

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: orgId,
      action: scanStatus === 'quarantined' ? 'file:quarantined' : 'file:uploaded',
      resource: 'File',
      resourceId: fileRecord._id,
      req,
      details: { size: req.file.size, mimeType: req.file.mimetype, scanStatus },
    });

    const populated = await fileRecord.populate('uploader', 'name avatar');
    res.status(201).json({ success: true, data: populated, file: populated });
  } catch (err) {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    next(err);
  }
};

// GET /api/files
exports.getFiles = async (req, res, next) => {
  try {
    const { projectId } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, parseInt(req.query.limit, 10) || 20);
    const skip = (page - 1) * limit;

    const query = { isDeleted: false };

    if (projectId) {
      const project = await Project.findById(projectId);
      if (!project || !project.isMember(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      query.project = projectId;
    } else {
      query.uploader = req.user._id;
    }

    const [files, total] = await Promise.all([
      File.find(query)
        .populate('uploader', 'name avatar')
        .populate('project', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      File.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: files,
      files,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/files/trash
exports.getTrashFiles = async (req, res, next) => {
  try {
    const files = await File.find({ uploader: req.user._id, isDeleted: true })
      .populate('project', 'name')
      .sort({ deletedAt: -1 })
      .limit(50);
    res.json({ success: true, data: files });
  } catch (err) {
    next(err);
  }
};

// GET /api/files/:fileId
exports.downloadFile = async (req, res, next) => {
  try {
    const fileRecord = await File.findById(req.params.fileId);
    if (!fileRecord || fileRecord.isDeleted) {
      return res.status(404).json({ success: false, message: 'File not found.' });
    }

    if (fileRecord.project) {
      const project = await Project.findById(fileRecord.project);
      if (!project || !project.isMember(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
    } else if (fileRecord.uploader.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    if (fileRecord.scanStatus === 'quarantined') {
      return res.status(423).json({
        success: false,
        message: 'This file is quarantined awaiting malware verification and cannot be downloaded.',
      });
    }

    if (!isInsideUploadDir(fileRecord.storagePath) || !fs.existsSync(fileRecord.storagePath)) {
      return res.status(404).json({ success: false, message: 'File not found in storage.' });
    }

    await File.findByIdAndUpdate(fileRecord._id, { $inc: { downloadCount: 1 } });
    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: fileRecord.organization || null,
      action: 'file:downloaded',
      resource: 'File',
      resourceId: fileRecord._id,
      req,
    });

    res.setHeader('Content-Disposition', `attachment; filename="${safeFilenameHeader(fileRecord.originalName)}"`);
    res.setHeader('Content-Type', fileRecord.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(fileRecord.storagePath).pipe(res);
  } catch (err) {
    next(err);
  }
};

// DELETE /api/files/:fileId (soft delete to recycle bin; retains disk blob for restore)
exports.deleteFile = async (req, res, next) => {
  try {
    const fileRecord = await File.findById(req.params.fileId);
    if (!fileRecord || fileRecord.isDeleted) {
      return res.status(404).json({ success: false, message: 'File not found.' });
    }

    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && fileRecord.uploader.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Only the uploader can delete this file.' });
    }

    fileRecord.isDeleted = true;
    fileRecord.deletedAt = new Date();
    fileRecord.deletedBy = req.user._id;
    await fileRecord.save();

    if (req.query.permanent === 'true' && isInsideUploadDir(fileRecord.storagePath) && fs.existsSync(fileRecord.storagePath)) {
      fs.unlinkSync(fileRecord.storagePath);
    }

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      organization: fileRecord.organization || null,
      action: 'file:deleted',
      resource: 'File',
      resourceId: fileRecord._id,
      req,
      details: { permanent: req.query.permanent === 'true' },
    });

    res.json({ success: true, message: req.query.permanent === 'true' ? 'File permanently deleted.' : 'File moved to recycle bin.' });
  } catch (err) {
    next(err);
  }
};

// POST /api/files/:fileId/restore
exports.restoreFile = async (req, res, next) => {
  try {
    const fileRecord = await File.findById(req.params.fileId);
    if (!fileRecord || !fileRecord.isDeleted) {
      return res.status(404).json({ success: false, message: 'Deleted file not found.' });
    }
    if (fileRecord.uploader.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (!isInsideUploadDir(fileRecord.storagePath) || !fs.existsSync(fileRecord.storagePath)) {
      return res.status(410).json({ success: false, message: 'File binary is no longer available in storage.' });
    }

    fileRecord.isDeleted = false;
    fileRecord.deletedAt = null;
    fileRecord.deletedBy = null;
    await fileRecord.save();

    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'file:restored', resource: 'File', resourceId: fileRecord._id, req });
    res.json({ success: true, message: 'File restored from recycle bin.', data: fileRecord });
  } catch (err) {
    next(err);
  }
};
