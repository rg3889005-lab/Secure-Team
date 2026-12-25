'use strict';

const User = require('../models/User');
const UserSession = require('../models/UserSession');
const LoginEvent = require('../models/LoginEvent');
const SecurityIncident = require('../models/SecurityIncident');
const {
  generateAccessToken,
  generateRefreshToken,
  generateTempTwoFactorToken,
  verifyRefreshToken,
  verifyTempTwoFactorToken,
  hashToken,
  generateSecureCode,
  generateSecureToken,
  setRefreshTokenCookie,
  clearRefreshTokenCookie,
} = require('../utils/jwt');
const { verifyTotp, verifyAndConsumeRecoveryCode } = require('../utils/totp');
const { parseDeviceInfo } = require('../utils/device');
const { evaluateLoginRisk } = require('../services/riskService');
const {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendSocialLoginReminderEmail,
  isEmailConfigured,
} = require('../services/emailService');
const { log } = require('../services/auditService');
const { OAuth2Client } = require('google-auth-library');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// ─── Helpers ─────────────────────────────────────────────────────────────────

const buildTokens = async (user, res, req = null) => {
  const payload = { userId: user._id.toString(), role: user.role };
  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);
  const hashedRefresh = hashToken(refreshToken);

  // Store hashed refresh token
  await User.findByIdAndUpdate(user._id, { $push: { refreshTokens: hashedRefresh } });

  // Track device session metadata for active session management & remote logout
  if (req) {
    try {
      const device = parseDeviceInfo(req.headers?.['user-agent'], req.ip || req.connection?.remoteAddress);
      await UserSession.create({
        user: user._id,
        tokenHash: hashedRefresh,
        deviceLabel: device.deviceLabel,
        browser: device.browser,
        os: device.os,
        ip: device.ip,
        userAgent: device.userAgent,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
    } catch (_) {}
  }

  setRefreshTokenCookie(res, refreshToken);
  return accessToken;
};

const recordLoginAndRisk = async ({ user, email, provider = 'local', outcome, reason = null, req }) => {
  try {
    const device = parseDeviceInfo(req?.headers?.['user-agent'], req?.ip || req?.connection?.remoteAddress);
    let isNewDevice = false;
    let risk = { score: 0, isSuspicious: false, factors: [] };

    if (user && outcome === 'success') {
      const known = user.knownDeviceHashes || [];
      isNewDevice = known.length > 0 && !known.includes(device.deviceHash);
      if (!known.includes(device.deviceHash)) {
        await User.findByIdAndUpdate(user._id, {
          $addToSet: { knownDeviceHashes: device.deviceHash },
        });
      }
      const recentFailedAttempts = await LoginEvent.countDocuments({
        email: email || user.email,
        outcome: { $in: ['failure', '2fa_failed'] },
        createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
      });
      risk = evaluateLoginRisk({
        isNewDevice,
        recentFailedAttempts,
        isAdminAccount: user.role === 'admin',
        twoFactorEnabled: Boolean(user.twoFactorEnabled),
      });
    }

    await LoginEvent.create({
      user: user?._id || null,
      email: email || user?.email || null,
      provider,
      outcome,
      reason,
      ip: device.ip,
      userAgent: device.userAgent,
      deviceHash: device.deviceHash,
      isNewDevice,
      isSuspicious: risk.isSuspicious,
      riskScore: risk.score,
      riskFactors: risk.factors,
    });

    if (user && isNewDevice && outcome === 'success') {
      await log({
        actor: user._id,
        actorEmail: user.email,
        action: 'auth:new_device_login',
        severity: risk.isSuspicious ? 'high' : 'low',
        req,
        details: { device: device.deviceLabel, ip: device.ip, riskScore: risk.score, factors: risk.factors },
      });
    }

    if (user && risk.isSuspicious && outcome === 'success') {
      await SecurityIncident.create({
        organization: user.activeOrganization || null,
        title: `Suspicious login detected for ${user.email}`,
        description: `Login succeeded with risk score ${risk.score}/100. Factors: ${risk.factors.join('; ')}`,
        category: 'suspicious_login',
        severity: risk.score >= 70 ? 'high' : 'medium',
        riskScore: risk.score,
        affectedUser: user._id,
      }).catch(() => {});
    }
  } catch (_) {}
};

// ─── Register ────────────────────────────────────────────────────────────────

exports.register = async (req, res, next) => {
  try {
    const { name, email, password, department } = req.body;

    // Field validation
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Name is required.' });
    }
    if (!email || !email.trim()) {
      return res.status(400).json({ success: false, message: 'Email is required.' });
    }
    if (!password || password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }

    // Normalize email
    const normalizedEmail = email.toLowerCase().trim();

    // Check duplicate
    const exists = await User.findOne({ email: normalizedEmail });
    if (exists) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists. Please sign in.' });
    }

    // Generate verification code
    const code = generateSecureCode(6);
    const codeExpiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    const hasEmailConfig = isEmailConfigured();

    // Every new registration receives USER as default role. Never allow ADMIN during registration.
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      department: (department || '').trim(),
      emailVerificationCode: code,
      emailVerificationExpires: codeExpiry,
      emailVerificationLastSent: new Date(),
      isEmailVerified: true, // Direct activation for seamless onboarding
      role: 'user',
    });

    if (hasEmailConfig) {
      // Send verification email (non-blocking)
      sendVerificationEmail(normalizedEmail, name.trim(), code).catch((err) =>
        console.error('Verification email failed:', err.message)
      );
    }

    await log({ actor: user._id, actorEmail: normalizedEmail, action: 'auth:register', req });

    // IMPORTANT (Phase 2): Do not automatically log in users after normal registration.
    // Return success message so user can be redirected to the Login page.
    res.status(201).json({
      success: true,
      message: 'Account created successfully! Please sign in with your credentials.',
      user: user.toSafeObject(),
    });
  } catch (err) {
    next(err);
  }
};

// ─── Verify Email ─────────────────────────────────────────────────────────────

exports.verifyEmail = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail }).select(
      '+emailVerificationCode +emailVerificationExpires +emailVerificationAttempts'
    );

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid verification request.' });
    }
    if (user.isEmailVerified) {
      return res.status(200).json({ success: true, message: 'Email already verified. Please log in.' });
    }

    // Rate limit attempts
    if (user.emailVerificationAttempts >= 10) {
      return res.status(429).json({ success: false, message: 'Too many verification attempts. Request a new code.' });
    }

    if (!user.emailVerificationExpires || user.emailVerificationExpires < new Date()) {
      return res.status(400).json({ success: false, message: 'Verification code expired. Please request a new one.' });
    }

    if (user.emailVerificationCode !== code.toUpperCase()) {
      await User.findByIdAndUpdate(user._id, { $inc: { emailVerificationAttempts: 1 } });
      return res.status(400).json({ success: false, message: 'Invalid verification code.' });
    }

    // Mark verified
    await User.findByIdAndUpdate(user._id, {
      isEmailVerified: true,
      $unset: {
        emailVerificationCode: 1,
        emailVerificationExpires: 1,
        emailVerificationAttempts: 1,
        emailVerificationLastSent: 1,
      },
    });

    await log({ actor: user._id, actorEmail: normalizedEmail, action: 'auth:email_verified', req });

    res.json({ success: true, message: 'Email verified successfully. You can now log in.' });
  } catch (err) {
    next(err);
  }
};

// ─── Resend Verification ──────────────────────────────────────────────────────

exports.resendVerification = async (req, res, next) => {
  try {
    const { email } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail }).select(
      '+emailVerificationLastSent +emailVerificationAttempts'
    );

    // Generic response to avoid email enumeration
    if (!user || user.isEmailVerified) {
      return res.json({ success: true, message: 'If this email is registered and unverified, a new code has been sent.' });
    }

    // Rate limit: 60 seconds between sends
    if (user.emailVerificationLastSent) {
      const elapsed = Date.now() - user.emailVerificationLastSent.getTime();
      if (elapsed < 60000) {
        return res.status(429).json({ success: false, message: 'Please wait before requesting another code.' });
      }
    }

    const code = generateSecureCode(6);
    await User.findByIdAndUpdate(user._id, {
      emailVerificationCode: code,
      emailVerificationExpires: new Date(Date.now() + 15 * 60 * 1000),
      emailVerificationAttempts: 0,
      emailVerificationLastSent: new Date(),
    });

    sendVerificationEmail(normalizedEmail, user.name, code).catch((err) =>
      console.error('Resend email failed:', err.message)
    );

    res.json({ success: true, message: 'A new verification code has been sent to your email.' });
  } catch (err) {
    next(err);
  }
};

// ─── Login ────────────────────────────────────────────────────────────────────

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    let normalizedEmail = (email || '').toLowerCase().trim();
    if (normalizedEmail === 'admin') {
      normalizedEmail = 'admin@workspace.com';
    }

    const user = await User.findOne({ email: normalizedEmail }).select(
      '+password +refreshTokens +failedLoginAttempts +lockUntil +knownDeviceHashes'
    );

    // Check temporary brute-force lockout
    if (user && user.lockUntil && user.lockUntil > new Date()) {
      const retryMins = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
      await recordLoginAndRisk({ user, email: normalizedEmail, outcome: 'locked', reason: 'account_locked', req });
      return res.status(423).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked due to repeated failed attempts. Try again in ${retryMins} minute(s).`,
      });
    }

    const isValidPassword = user ? await user.comparePassword(password) : false;

    // Generic failure message to prevent account enumeration
    if (!user || !isValidPassword) {
      if (user) {
        const attempts = (user.failedLoginAttempts || 0) + 1;
        const maxAttempts = parseInt(process.env.MAX_FAILED_LOGINS, 10) || 5;
        const update = { failedLoginAttempts: attempts };
        if (attempts >= maxAttempts) {
          const lockMins = parseInt(process.env.ACCOUNT_LOCKOUT_MINUTES, 10) || 15;
          update.lockUntil = new Date(Date.now() + lockMins * 60 * 1000);
          update.failedLoginAttempts = 0;
          await log({
            actor: user._id,
            actorEmail: normalizedEmail,
            action: 'auth:account_locked',
            severity: 'high',
            outcome: 'failure',
            req,
            details: { lockMinutes: lockMins },
          });
          await SecurityIncident.create({
            organization: user.activeOrganization || null,
            title: `Brute-force lockout triggered for ${normalizedEmail}`,
            description: `Account locked for ${lockMins} minutes after ${maxAttempts} consecutive failed logins.`,
            category: 'brute_force',
            severity: 'high',
            riskScore: 75,
            affectedUser: user._id,
          }).catch(() => {});
        }
        await User.findByIdAndUpdate(user._id, update);
      }

      await recordLoginAndRisk({ user, email: normalizedEmail, outcome: 'failure', reason: 'invalid_credentials', req });
      await log({
        actorEmail: normalizedEmail,
        action: 'auth:login_failed',
        outcome: 'failure',
        req,
        details: { reason: 'invalid_credentials' },
      });
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (user.isSuspended) {
      return res.status(403).json({ success: false, message: 'Account suspended. Contact support.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Account deactivated. Contact support.' });
    }

    // Reset failed login counter
    await User.findByIdAndUpdate(user._id, { failedLoginAttempts: 0, lockUntil: null, lastLogin: new Date() });

    // If TOTP 2FA is enabled, issue short-lived 2FA challenge token instead of access token
    if (user.twoFactorEnabled) {
      const challengeToken = generateTempTwoFactorToken(user._id);
      await recordLoginAndRisk({ user, email: normalizedEmail, outcome: '2fa_required', req });
      return res.json({
        success: true,
        requiresTwoFactor: true,
        challengeToken,
        message: 'Two-factor authentication required. Enter your 6-digit code or a recovery code.',
      });
    }

    const accessToken = await buildTokens(user, res, req);
    await recordLoginAndRisk({ user, email: normalizedEmail, outcome: 'success', req });
    await log({ actor: user._id, actorEmail: normalizedEmail, action: 'auth:login', req });

    res.json({
      success: true,
      message: 'Login successful.',
      accessToken,
      user: user.toSafeObject(),
    });
  } catch (err) {
    next(err);
  }
};

// ─── Verify 2FA Login Challenge ───────────────────────────────────────────────

exports.verifyTwoFactorLogin = async (req, res, next) => {
  try {
    const { challengeToken, code } = req.body;
    if (!challengeToken || !code) {
      return res.status(400).json({ success: false, message: 'Challenge token and verification code are required.' });
    }

    let decoded;
    try {
      decoded = verifyTempTwoFactorToken(challengeToken);
    } catch {
      return res.status(401).json({ success: false, message: '2FA challenge expired or invalid. Please sign in again.' });
    }

    const user = await User.findById(decoded.userId).select(
      '+twoFactorSecret +twoFactorRecoveryCodes +refreshTokens +knownDeviceHashes'
    );
    if (!user || user.isSuspended || !user.isActive) {
      return res.status(403).json({ success: false, message: 'Account not accessible.' });
    }

    let verified = verifyTotp(user.twoFactorSecret, code);
    let usedRecovery = false;

    if (!verified && Array.isArray(user.twoFactorRecoveryCodes) && user.twoFactorRecoveryCodes.length > 0) {
      const recovery = await verifyAndConsumeRecoveryCode(code, user.twoFactorRecoveryCodes);
      if (recovery.valid) {
        verified = true;
        usedRecovery = true;
        user.twoFactorRecoveryCodes = recovery.remaining;
        await user.save();
        await log({
          actor: user._id,
          actorEmail: user.email,
          action: 'auth:2fa_recovery_used',
          severity: 'medium',
          req,
          details: { remainingRecoveryCodes: recovery.remaining.length },
        });
      }
    }

    if (!verified) {
      await recordLoginAndRisk({ user, email: user.email, outcome: '2fa_failed', reason: 'invalid_totp', req });
      await log({ actor: user._id, actorEmail: user.email, action: 'auth:2fa_failed', outcome: 'failure', req });
      return res.status(401).json({ success: false, message: 'Invalid authenticator or recovery code.' });
    }

    const accessToken = await buildTokens(user, res, req);
    await recordLoginAndRisk({ user, email: user.email, outcome: 'success', reason: usedRecovery ? 'recovery_code' : 'totp', req });
    await log({ actor: user._id, actorEmail: user.email, action: 'auth:login', req, details: { twoFactor: true, usedRecovery } });

    res.json({
      success: true,
      message: usedRecovery ? 'Login successful using recovery code. Consider regenerating codes.' : 'Login successful.',
      accessToken,
      user: user.toSafeObject(),
    });
  } catch (err) {
    next(err);
  }
};

// ─── Google Sign-In ───────────────────────────────────────────────────────────

exports.googleLogin = async (req, res, next) => {
  try {
    const { credential } = req.body;

    if (!process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID === 'YOUR_GOOGLE_CLIENT_ID') {
      return res.status(503).json({ success: false, message: 'Google Sign-In is not configured on this server.' });
    }

    let ticket;
    try {
      ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
    } catch (err) {
      return res.status(401).json({ success: false, message: 'Invalid Google credential.' });
    }

    const payload = ticket.getPayload();
    if (!payload.email_verified) {
      return res.status(400).json({ success: false, message: 'Google account email is not verified.' });
    }

    const { sub: googleId, email, name, picture } = payload;
    const normalizedEmail = email.toLowerCase().trim();

    let user = await User.findOne({ googleId }).select('+refreshTokens');

    if (!user) {
      // Try to find by email — only link if provider is local and no password set (safe linking)
      const existingByEmail = await User.findOne({ email: normalizedEmail });

      if (existingByEmail) {
        if (existingByEmail.authProvider === 'local' && existingByEmail.password) {
          // Do NOT auto-link — require the user to log in with password first
          return res.status(409).json({
            success: false,
            message: 'An account with this email already exists. Please sign in with your password.',
          });
        }
        // Link if no password exists
        user = await User.findByIdAndUpdate(
          existingByEmail._id,
          { googleId, authProvider: 'google', avatar: picture, isEmailVerified: true },
          { new: true }
        ).select('+refreshTokens');
      } else {
        // Create new account
        user = await User.create({
          name,
          email: normalizedEmail,
          googleId,
          authProvider: 'google',
          avatar: picture,
          isEmailVerified: true,
          role: 'user',
        });
        user = await User.findById(user._id).select('+refreshTokens');
      }
    }

    if (user.isSuspended) {
      return res.status(403).json({ success: false, message: 'Account suspended. Contact support.' });
    }

    const accessToken = await buildTokens(user, res, req);
    await recordLoginAndRisk({ user, email: normalizedEmail, provider: 'google', outcome: 'success', req });
    await log({ actor: user._id, actorEmail: normalizedEmail, action: 'auth:google_login', req });

    res.json({ success: true, message: 'Google login successful.', accessToken, user: user.toSafeObject() });
  } catch (err) {
    next(err);
  }
};

// ─── Facebook Sign-In ─────────────────────────────────────────────────────────

exports.facebookLogin = async (req, res, next) => {
  try {
    const { accessToken, userID } = req.body;

    if (!accessToken) {
      return res.status(400).json({ success: false, message: 'Facebook access token is required.' });
    }

    // Server-side validation via Facebook Graph API
    const fbUrl = `https://graph.facebook.com/v19.0/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(accessToken)}`;
    const fbRes = await fetch(fbUrl);
    const fbData = await fbRes.json();

    if (fbData.error || !fbData.id) {
      return res.status(401).json({
        success: false,
        message: fbData.error?.message || 'Invalid or expired Facebook credential.',
      });
    }

    // Verify userID matches if provided
    if (userID && fbData.id !== userID) {
      return res.status(401).json({ success: false, message: 'Facebook user ID mismatch.' });
    }

    const facebookId = fbData.id;
    const name = fbData.name || 'Facebook User';
    const email = fbData.email ? fbData.email.toLowerCase().trim() : null;
    const avatar = fbData.picture?.data?.url || null;

    let user = await User.findOne({ facebookId }).select('+refreshTokens');

    if (!user) {
      if (email) {
        const existingByEmail = await User.findOne({ email });
        if (existingByEmail) {
          if (existingByEmail.authProvider === 'local' && existingByEmail.password) {
            // Require user to sign in with password first to safely link
            return res.status(409).json({
              success: false,
              message: 'An account with this email already exists. Please sign in with your password to link your Facebook account.',
            });
          }
          user = await User.findByIdAndUpdate(
            existingByEmail._id,
            { facebookId, authProvider: 'facebook', avatar: avatar || existingByEmail.avatar, isEmailVerified: true },
            { returnDocument: 'after' }
          ).select('+refreshTokens');
        } else {
          // Create new user account with USER as default role (never admin)
          user = await User.create({
            name,
            email,
            facebookId,
            authProvider: 'facebook',
            avatar,
            isEmailVerified: true,
            role: 'user',
          });
          user = await User.findById(user._id).select('+refreshTokens');
        }
      } else {
        // Fallback for Facebook accounts registered without an email
        const fallbackEmail = `fb_${facebookId}@workspace.local`;
        user = await User.create({
          name,
          email: fallbackEmail,
          facebookId,
          authProvider: 'facebook',
          avatar,
          isEmailVerified: true,
          role: 'user',
        });
        user = await User.findById(user._id).select('+refreshTokens');
      }
    }

    if (user.isSuspended) {
      return res.status(403).json({ success: false, message: 'Account suspended. Contact support.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Account deactivated. Contact support.' });
    }

    const jwtToken = await buildTokens(user, res, req);
    await recordLoginAndRisk({ user, email: user.email, provider: 'facebook', outcome: 'success', req });
    await log({ actor: user._id, actorEmail: user.email, action: 'auth:facebook_login', req });

    res.json({
      success: true,
      message: 'Facebook login successful.',
      accessToken: jwtToken,
      user: user.toSafeObject(),
    });
  } catch (err) {
    next(err);
  }
};

// ─── Refresh Token ────────────────────────────────────────────────────────────

exports.refresh = async (req, res, next) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) {
      return res.status(401).json({ success: false, message: 'No refresh token provided.', code: 'NO_REFRESH' });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      clearRefreshTokenCookie(res);
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.', code: 'REFRESH_INVALID' });
    }

    const hashed = hashToken(token);
    const user = await User.findById(decoded.userId).select('+refreshTokens');
    if (!user || !user.refreshTokens.includes(hashed)) {
      // Possible reuse — revoke all tokens & sessions (reuse detection)
      if (user) {
        await User.findByIdAndUpdate(user._id, { refreshTokens: [] });
        await UserSession.updateMany(
          { user: user._id, isRevoked: false },
          { isRevoked: true, revokedAt: new Date(), revokedReason: 'refresh_reuse_detected' }
        );
        await log({
          actor: user._id,
          actorEmail: user.email,
          action: 'security:token_reuse_detected',
          severity: 'high',
          outcome: 'failure',
          req,
        });
        await SecurityIncident.create({
          organization: user.activeOrganization || null,
          title: `Refresh token reuse detected for ${user.email}`,
          description: 'All active sessions were automatically revoked due to potential token replay.',
          category: 'token_reuse',
          severity: 'high',
          riskScore: 85,
          affectedUser: user._id,
        }).catch(() => {});
      }
      clearRefreshTokenCookie(res);
      return res.status(401).json({ success: false, message: 'Refresh token reuse detected. Please log in again.', code: 'REFRESH_REUSE' });
    }

    if (!user.isActive || user.isSuspended) {
      clearRefreshTokenCookie(res);
      return res.status(403).json({ success: false, message: 'Account is not accessible.' });
    }

    // Rotate: remove old, issue new
    await User.findByIdAndUpdate(user._id, { $pull: { refreshTokens: hashed } });

    const payload = { userId: user._id.toString(), role: user.role };
    const newAccessToken = generateAccessToken(payload);
    const newRefreshToken = generateRefreshToken(payload);
    const newHashed = hashToken(newRefreshToken);

    await User.findByIdAndUpdate(user._id, { $push: { refreshTokens: newHashed } });
    await UserSession.findOneAndUpdate(
      { user: user._id, tokenHash: hashed },
      { tokenHash: newHashed, lastActiveAt: new Date(), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) }
    );
    setRefreshTokenCookie(res, newRefreshToken);

    res.json({ success: true, accessToken: newAccessToken });
  } catch (err) {
    next(err);
  }
};

// ─── Logout ───────────────────────────────────────────────────────────────────

exports.logout = async (req, res, next) => {
  try {
    const token = req.cookies?.refreshToken;
    if (token) {
      const hashed = hashToken(token);
      await UserSession.findOneAndUpdate(
        { tokenHash: hashed },
        { isRevoked: true, revokedAt: new Date(), revokedReason: 'logout' }
      );
      if (req.user) {
        await User.findByIdAndUpdate(req.user._id, { $pull: { refreshTokens: hashed } });
      }
    }
    clearRefreshTokenCookie(res);
    if (req.user) {
      await log({ actor: req.user._id, actorEmail: req.user.email, action: 'auth:logout', req });
    }
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
};

// ─── Forgot Password ──────────────────────────────────────────────────────────

exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const normalizedEmail = (email || '').toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail }).select('+password +passwordResetAttempts');

    // Generic response regardless of whether account exists to prevent account enumeration
    const genericResponse = { success: true, message: 'If this email is registered, recovery instructions have been sent.' };

    if (!user || !user.isActive) {
      return res.json(genericResponse);
    }

    // Rate limit: 5 resets per hour
    if (user.passwordResetAttempts >= 5) {
      return res.json(genericResponse);
    }

    // Google / Facebook accounts without a local password (Phase 6 requirement)
    if (user.authProvider !== 'local' && !user.password) {
      sendSocialLoginReminderEmail(normalizedEmail, user.name, user.authProvider).catch((err) =>
        console.error('Social reminder email failed:', err.message)
      );
      await log({ actor: user._id, actorEmail: normalizedEmail, action: 'auth:password_reset_requested', req });
      return res.json(genericResponse);
    }

    const token = generateSecureToken();
    const hashed = hashToken(token);

    await User.findByIdAndUpdate(user._id, {
      passwordResetToken: hashed,
      passwordResetExpires: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      $inc: { passwordResetAttempts: 1 },
    });

    sendPasswordResetEmail(normalizedEmail, user.name, token).catch((err) =>
      console.error('Password reset email failed:', err.message)
    );

    await log({ actor: user._id, actorEmail: normalizedEmail, action: 'auth:password_reset_requested', req });

    res.json(genericResponse);
  } catch (err) {
    next(err);
  }
};

// ─── Reset Password ───────────────────────────────────────────────────────────

exports.resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;

    if (!token) {
      return res.status(400).json({ success: false, message: 'Reset token is required.' });
    }
    if (!password || password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }

    const hashed = hashToken(token);

    const user = await User.findOne({
      passwordResetToken: hashed,
      passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetToken +passwordResetExpires');

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired password reset token.' });
    }

    user.password = password;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    user.passwordResetAttempts = 0;
    user.refreshTokens = []; // Revoke all active sessions
    await user.save();
    await UserSession.updateMany(
      { user: user._id, isRevoked: false },
      { isRevoked: true, revokedAt: new Date(), revokedReason: 'password_reset' }
    );

    clearRefreshTokenCookie(res);
    await log({ actor: user._id, actorEmail: user.email, action: 'auth:password_reset_completed', req });

    res.json({ success: true, message: 'Password reset successfully. Please log in with your new password.' });
  } catch (err) {
    next(err);
  }
};

// ─── Get Current User ─────────────────────────────────────────────────────────

exports.getMe = async (req, res) => {
  res.json({ success: true, user: req.user.toSafeObject() });
};
