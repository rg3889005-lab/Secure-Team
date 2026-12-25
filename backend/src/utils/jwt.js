'use strict';

const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const ACCESS_TOKEN_EXPIRY = process.env.JWT_ACCESS_EXPIRY || '15m';
const REFRESH_TOKEN_EXPIRY = process.env.JWT_REFRESH_EXPIRY || '7d';
const TEMP_2FA_EXPIRY = '5m';

const resolveSecret = (envKey) => {
  const value = process.env[envKey];
  if (value && value.length >= 32) return value;

  if (process.env.NODE_ENV === 'production') {
    throw new Error(`FATAL SECURITY ERROR: ${envKey} must be set and at least 32 characters long in production.`);
  }

  console.warn(`⚠️  [JWT] ${envKey} is missing or weak (<32 chars). Generating ephemeral dev-only secret.`);
  return crypto.randomBytes(48).toString('hex');
};

const JWT_ACCESS_SECRET = resolveSecret('JWT_ACCESS_SECRET');
const JWT_REFRESH_SECRET = resolveSecret('JWT_REFRESH_SECRET');

const ISSUER = 'secure-team-workspace';
const AUDIENCE = 'stw-client';

const generateAccessToken = (payload) => {
  return jwt.sign(payload, JWT_ACCESS_SECRET, {
    expiresIn: ACCESS_TOKEN_EXPIRY,
    issuer: ISSUER,
    audience: AUDIENCE,
  });
};

const generateRefreshToken = (payload) => {
  return jwt.sign({ ...payload, jti: crypto.randomUUID() }, JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TOKEN_EXPIRY,
    issuer: ISSUER,
    audience: AUDIENCE,
  });
};

const generateTempTwoFactorToken = (userId) => {
  return jwt.sign({ userId: String(userId), purpose: '2fa_challenge' }, JWT_ACCESS_SECRET, {
    expiresIn: TEMP_2FA_EXPIRY,
    issuer: ISSUER,
    audience: AUDIENCE,
  });
};

const verifyAccessToken = (token) => {
  return jwt.verify(token, JWT_ACCESS_SECRET, { issuer: ISSUER, audience: AUDIENCE });
};

const verifyRefreshToken = (token) => {
  return jwt.verify(token, JWT_REFRESH_SECRET, { issuer: ISSUER, audience: AUDIENCE });
};

const verifyTempTwoFactorToken = (token) => {
  const decoded = jwt.verify(token, JWT_ACCESS_SECRET, { issuer: ISSUER, audience: AUDIENCE });
  if (decoded.purpose !== '2fa_challenge') {
    throw new Error('Invalid 2FA challenge token.');
  }
  return decoded;
};

const hashToken = (token) => {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
};

const generateSecureCode = (length = 6) => {
  const bytes = crypto.randomBytes(Math.ceil((length * 3) / 4));
  return bytes.toString('base64url').slice(0, length).toUpperCase();
};

const generateSecureToken = () => crypto.randomBytes(32).toString('hex');

const setRefreshTokenCookie = (res, token) => {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
};

const clearRefreshTokenCookie = (res) => {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/api/auth',
  });
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  generateTempTwoFactorToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyTempTwoFactorToken,
  hashToken,
  generateSecureCode,
  generateSecureToken,
  setRefreshTokenCookie,
  clearRefreshTokenCookie,
};
