'use strict';

const PRODUCTION_FRONTEND_URL = 'https://secure-team.vercel.app';

const isLocalHostname = (hostname) => {
  if (!hostname || typeof hostname !== 'string') return false;
  const h = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.localhost')
  );
};

const isProductionOrCloudEnv = (env = process.env) => {
  return (
    env.NODE_ENV === 'production' ||
    env.RENDER === 'true' ||
    Boolean(env.RENDER_EXTERNAL_URL) ||
    Boolean(env.RENDER_SERVICE_ID) ||
    env.VERCEL === '1' ||
    Boolean(env.FLY_APP_NAME) ||
    Boolean(env.RAILWAY_ENVIRONMENT)
  );
};

/**
 * Resolves and validates the canonical frontend base URL (origin only, no trailing slash).
 *
 * Security / Reliability guarantees:
 * - In production or cloud deployments (Render, Vercel, Fly, Railway — even if NODE_ENV is misconfigured),
 *   any localhost / loopback / non-HTTPS URL is rejected and replaced with the canonical production URL.
 * - Trailing slashes, accidental paths, query strings, and whitespace are normalized away.
 */
const getFrontendUrl = (env = process.env) => {
  const isProdOrCloud = isProductionOrCloudEnv(env);
  const raw = String(env.FRONTEND_URL || env.CLIENT_URL || env.APP_URL || '').trim();

  if (!raw) {
    if (isProdOrCloud) {
      console.warn(
        `[FrontendURL] FRONTEND_URL is not set in production/cloud environment; using canonical ${PRODUCTION_FRONTEND_URL}`
      );
      return PRODUCTION_FRONTEND_URL;
    }
    return 'http://localhost:5173';
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    console.warn(
      `[FrontendURL] Invalid FRONTEND_URL value "${raw}"; falling back to ${isProdOrCloud ? PRODUCTION_FRONTEND_URL : 'http://localhost:5173'}`
    );
    return isProdOrCloud ? PRODUCTION_FRONTEND_URL : 'http://localhost:5173';
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    console.warn(`[FrontendURL] Unsupported protocol "${parsed.protocol}" in FRONTEND_URL; using canonical fallback.`);
    return isProdOrCloud ? PRODUCTION_FRONTEND_URL : 'http://localhost:5173';
  }

  if (isProdOrCloud) {
    if (isLocalHostname(parsed.hostname)) {
      console.warn(
        `[FrontendURL] Rejected localhost FRONTEND_URL "${parsed.origin}" in production/cloud environment; using ${PRODUCTION_FRONTEND_URL}`
      );
      return PRODUCTION_FRONTEND_URL;
    }
    if (parsed.protocol !== 'https:') {
      console.warn(
        `[FrontendURL] Rejected non-HTTPS FRONTEND_URL "${parsed.origin}" in production/cloud environment; using ${PRODUCTION_FRONTEND_URL}`
      );
      return PRODUCTION_FRONTEND_URL;
    }
  }

  return parsed.origin;
};

/**
 * Safely builds a frontend URL with normalized leading slash and properly encoded query parameters.
 */
const buildFrontendUrl = (pathname = '/', params = {}, env = process.env) => {
  const base = getFrontendUrl(env);
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const url = new URL(`${base}${cleanPath}`);

  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  });

  return url.toString();
};

const buildInvitationAcceptUrl = (token, env = process.env) =>
  buildFrontendUrl('/invitations', { token, action: 'accept' }, env);

const buildInvitationRejectUrl = (token, env = process.env) =>
  buildFrontendUrl('/invitations', { token, action: 'reject' }, env);

const buildOrgInvitationUrl = (token, env = process.env) =>
  buildFrontendUrl('/organizations', { inviteToken: token }, env);

const buildPasswordResetUrl = (token, env = process.env) =>
  buildFrontendUrl('/reset-password', { token }, env);

const buildVerifyEmailUrl = (env = process.env) =>
  buildFrontendUrl('/verify-email', {}, env);

module.exports = {
  PRODUCTION_FRONTEND_URL,
  isLocalHostname,
  isProductionOrCloudEnv,
  getFrontendUrl,
  buildFrontendUrl,
  buildInvitationAcceptUrl,
  buildInvitationRejectUrl,
  buildOrgInvitationUrl,
  buildPasswordResetUrl,
  buildVerifyEmailUrl,
};
