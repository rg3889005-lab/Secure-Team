'use strict';

const User = require('../models/User');
const UserSession = require('../models/UserSession');
const LoginEvent = require('../models/LoginEvent');
const AuditLog = require('../models/AuditLog');
const SecurityIncident = require('../models/SecurityIncident');
const File = require('../models/File');
const { verifyAuditChain, toCsv, log } = require('../services/auditService');
const {
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotp,
  generateRecoveryCodes,
} = require('../utils/totp');
const { hashToken, clearRefreshTokenCookie } = require('../utils/jwt');

// ─── Personal Sessions & 2FA (Any Authenticated User) ────────────────────────

// GET /api/security/sessions
exports.getMySessions = async (req, res, next) => {
  try {
    const currentHash = req.cookies?.refreshToken ? hashToken(req.cookies.refreshToken) : null;
    const sessions = await UserSession.find({
      user: req.user._id,
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    })
      .sort({ lastActiveAt: -1 });

    const data = sessions.map((s) => {
      const obj = s.toObject();
      const isCurrent = Boolean(currentHash && obj.tokenHash === currentHash);
      delete obj.tokenHash;
      return { ...obj, isCurrent };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/security/sessions/:sessionId
exports.revokeMySession = async (req, res, next) => {
  try {
    const session = await UserSession.findOne({ _id: req.params.sessionId, user: req.user._id });
    if (!session) return res.status(404).json({ success: false, message: 'Session not found.' });

    session.isRevoked = true;
    session.revokedAt = new Date();
    session.revokedReason = 'revoked_by_user';
    await session.save();

    await User.findByIdAndUpdate(req.user._id, { $pull: { refreshTokens: session.tokenHash } });
    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'auth:session_revoked', resource: 'UserSession', resourceId: session._id, req });

    res.json({ success: true, message: 'Device session revoked.' });
  } catch (err) {
    next(err);
  }
};

// POST /api/security/sessions/logout-all
exports.logoutAllDevices = async (req, res, next) => {
  try {
    await UserSession.updateMany(
      { user: req.user._id, isRevoked: false },
      { isRevoked: true, revokedAt: new Date(), revokedReason: 'logout_all' }
    );
    await User.findByIdAndUpdate(req.user._id, { refreshTokens: [] });
    clearRefreshTokenCookie(res);

    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'auth:logout_all', req });
    res.json({ success: true, message: 'Logged out from all active devices.' });
  } catch (err) {
    next(err);
  }
};

// GET /api/security/login-history
exports.getMyLoginHistory = async (req, res, next) => {
  try {
    const events = await LoginEvent.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(30);
    res.json({ success: true, data: events });
  } catch (err) {
    next(err);
  }
};

// POST /api/security/2fa/setup
exports.setupTwoFactor = async (req, res, next) => {
  try {
    const secret = generateTotpSecret();
    const otpauthUri = buildOtpAuthUri({ secret, email: req.user.email, issuer: 'SecureTeam' });

    await User.findByIdAndUpdate(req.user._id, { twoFactorPendingSecret: secret });

    res.json({
      success: true,
      message: 'Scan or enter this secret key in Google Authenticator, then verify a 6-digit code.',
      data: { secret, otpauthUri },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/security/2fa/enable
exports.enableTwoFactor = async (req, res, next) => {
  try {
    const { code } = req.body;
    const user = await User.findById(req.user._id).select('+twoFactorPendingSecret');
    if (!user?.twoFactorPendingSecret) {
      return res.status(400).json({ success: false, message: 'Start 2FA setup first.' });
    }
    if (!verifyTotp(user.twoFactorPendingSecret, code)) {
      await log({ actor: req.user._id, actorEmail: req.user.email, action: 'auth:2fa_failed', outcome: 'failure', req });
      return res.status(400).json({ success: false, message: 'Invalid 6-digit authenticator code.' });
    }

    const { plainCodes, hashedCodes } = await generateRecoveryCodes(8);
    user.twoFactorEnabled = true;
    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = null;
    user.twoFactorRecoveryCodes = hashedCodes;
    await user.save();

    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'auth:2fa_enabled', severity: 'low', req });

    res.json({
      success: true,
      message: 'Two-factor authentication enabled! Save these recovery codes somewhere safe — they will only be shown once.',
      data: { recoveryCodes: plainCodes },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/security/2fa/disable
exports.disableTwoFactor = async (req, res, next) => {
  try {
    const { password, code } = req.body;
    const user = await User.findById(req.user._id).select('+password +twoFactorSecret');
    if (!user.twoFactorEnabled) {
      return res.status(400).json({ success: false, message: '2FA is not currently enabled.' });
    }
    if (user.password) {
      const ok = await user.comparePassword(password || '');
      if (!ok) return res.status(401).json({ success: false, message: 'Incorrect password.' });
    }
    if (!verifyTotp(user.twoFactorSecret, code)) {
      return res.status(400).json({ success: false, message: 'Valid 6-digit 2FA code required to disable 2FA.' });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = null;
    user.twoFactorPendingSecret = null;
    user.twoFactorRecoveryCodes = [];
    await user.save();

    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'auth:2fa_disabled', severity: 'medium', req });
    res.json({ success: true, message: 'Two-factor authentication disabled.' });
  } catch (err) {
    next(err);
  }
};

// ─── Enterprise Security Center (Admin / Security Admin) ─────────────────────

// GET /api/security/center
exports.getSecurityCenterOverview = async (req, res, next) => {
  try {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [
      failedLogins24h,
      successfulLogins24h,
      suspiciousEvents,
      activeSessionsCount,
      lockedUsersCount,
      openIncidents,
      quarantinedFiles,
      usersWith2FA,
      totalUsers,
      recentHighEvents,
      recentLogins,
    ] = await Promise.all([
      LoginEvent.countDocuments({ outcome: { $in: ['failure', '2fa_failed', 'locked'] }, createdAt: { $gte: since24h } }),
      LoginEvent.countDocuments({ outcome: 'success', createdAt: { $gte: since24h } }),
      LoginEvent.countDocuments({ isSuspicious: true }),
      UserSession.countDocuments({ isRevoked: false, expiresAt: { $gt: new Date() } }),
      User.countDocuments({ lockUntil: { $gt: new Date() } }),
      SecurityIncident.countDocuments({ status: { $in: ['open', 'investigating'] } }),
      File.countDocuments({ scanStatus: 'quarantined', isDeleted: false }),
      User.countDocuments({ twoFactorEnabled: true }),
      User.countDocuments(),
      AuditLog.find({ severity: { $in: ['high', 'critical'] } }).sort({ createdAt: -1 }).limit(15).populate('actor', 'name email'),
      LoginEvent.find().sort({ createdAt: -1 }).limit(20).populate('user', 'name email'),
    ]);

    const twoFactorAdoptionPct = totalUsers > 0 ? Math.round((usersWith2FA / totalUsers) * 100) : 0;

    res.json({
      success: true,
      data: {
        metrics: {
          failedLogins24h,
          successfulLogins24h,
          suspiciousEvents,
          activeSessionsCount,
          lockedUsersCount,
          openIncidents,
          quarantinedFiles,
          twoFactorAdoptionPct,
          usersWith2FA,
          totalUsers,
        },
        recentHighEvents,
        recentLogins,
        configuration: {
          productionJwtStrong: Boolean(process.env.JWT_ACCESS_SECRET?.length >= 32 && process.env.JWT_REFRESH_SECRET?.length >= 32),
          emailConfigured: require('../services/emailService').isEmailConfigured(),
          clamAvConfigured: Boolean(process.env.CLAMAV_HOST),
          redisConfigured: Boolean(process.env.REDIS_URL),
          e2eeEnabled: false,
          meetingsConfigured: Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY),
          aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || process.env.OLLAMA_URL),
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/security/incidents
exports.getIncidents = async (req, res, next) => {
  try {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.severity) query.severity = req.query.severity;
    const incidents = await SecurityIncident.find(query)
      .populate('affectedUser', 'name email')
      .populate('assignedTo', 'name email')
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ success: true, data: incidents });
  } catch (err) {
    next(err);
  }
};

// POST /api/security/incidents
exports.createIncident = async (req, res, next) => {
  try {
    const { title, description = '', category = 'other', severity = 'medium', riskScore = 0, affectedUser = null } = req.body;
    if (!title || String(title).trim().length < 3) {
      return res.status(400).json({ success: false, message: 'Incident title is required.' });
    }
    const incident = await SecurityIncident.create({
      organization: req.organization?._id || null,
      title: String(title).trim(),
      description: String(description).slice(0, 4000),
      category,
      severity,
      riskScore: Math.max(0, Math.min(100, Number(riskScore) || 0)),
      affectedUser: affectedUser || null,
      createdBy: req.user._id,
    });
    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'security:incident_created', severity, resource: 'SecurityIncident', resourceId: incident._id, req });
    res.status(201).json({ success: true, data: incident });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/security/incidents/:incidentId
exports.updateIncident = async (req, res, next) => {
  try {
    const incident = await SecurityIncident.findById(req.params.incidentId);
    if (!incident) return res.status(404).json({ success: false, message: 'Incident not found.' });

    const { status, severity, assignedTo, resolutionNotes } = req.body;
    if (status) incident.status = status;
    if (severity) incident.severity = severity;
    if (assignedTo !== undefined) incident.assignedTo = assignedTo || null;
    if (resolutionNotes !== undefined) incident.resolutionNotes = String(resolutionNotes).slice(0, 2000);
    if (status === 'closed' || status === 'mitigated') incident.resolvedAt = new Date();
    await incident.save();

    await log({ actor: req.user._id, actorEmail: req.user.email, action: 'security:incident_updated', severity: 'low', resource: 'SecurityIncident', resourceId: incident._id, req, details: { status } });
    res.json({ success: true, data: incident });
  } catch (err) {
    next(err);
  }
};

// GET /api/security/audit/verify
exports.verifyAuditIntegrity = async (req, res, next) => {
  try {
    const limit = Math.min(5000, Math.max(1, parseInt(req.query.limit, 10) || 1000));
    const result = await verifyAuditChain(limit);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

// GET /api/security/audit/export
exports.exportAuditCsv = async (req, res, next) => {
  try {
    const query = {};
    if (req.query.action) query.action = req.query.action;
    if (req.query.severity) query.severity = req.query.severity;
    const logs = await AuditLog.find(query).sort({ createdAt: -1 }).limit(1000).lean();
    const csv = toCsv(logs);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="secure-team-audit-logs.csv"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(csv);
  } catch (err) {
    next(err);
  }
};

// DELETE /api/security/admin/sessions/:sessionId
exports.adminRevokeSession = async (req, res, next) => {
  try {
    const session = await UserSession.findById(req.params.sessionId);
    if (!session) return res.status(404).json({ success: false, message: 'Session not found.' });

    session.isRevoked = true;
    session.revokedAt = new Date();
    session.revokedReason = 'revoked_by_admin';
    await session.save();
    await User.findByIdAndUpdate(session.user, { $pull: { refreshTokens: session.tokenHash } });

    await log({
      actor: req.user._id,
      actorEmail: req.user.email,
      action: 'security:session_revoked_by_admin',
      severity: 'medium',
      resource: 'UserSession',
      resourceId: session._id,
      req,
      details: { targetUserId: String(session.user) },
    });
    res.json({ success: true, message: 'Session revoked by administrator.' });
  } catch (err) {
    next(err);
  }
};
