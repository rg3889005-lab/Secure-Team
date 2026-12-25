'use strict';

/**
 * Transparent, explainable rule-based login risk scoring (0–100).
 * Every point added maps directly to a documented, real signal — zero fake scores.
 */

const evaluateLoginRisk = ({
  isNewDevice = false,
  recentFailedAttempts = 0,
  isAdminAccount = false,
  twoFactorEnabled = false,
  isOutsideRecentHours = false,
}) => {
  let score = 0;
  const factors = [];

  if (isNewDevice) {
    score += 30;
    factors.push('Unrecognized device or network prefix (+30)');
  }
  if (recentFailedAttempts >= 3) {
    score += 35;
    factors.push(`${recentFailedAttempts} recent failed login attempts (+35)`);
  } else if (recentFailedAttempts >= 1) {
    score += 15;
    factors.push(`${recentFailedAttempts} recent failed login attempt(s) (+15)`);
  }
  if (isAdminAccount && !twoFactorEnabled) {
    score += 25;
    factors.push('Privileged account without 2FA enabled (+25)');
  }
  if (isOutsideRecentHours) {
    score += 10;
    factors.push('Login outside typical active window (+10)');
  }

  score = Math.min(100, score);
  const isSuspicious = score >= 50;
  return { score, isSuspicious, factors };
};

module.exports = { evaluateLoginRisk };
