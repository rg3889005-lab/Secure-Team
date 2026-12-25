'use strict';

/**
 * Standard RFC 6238 TOTP / RFC 4226 HOTP implementation using Node's built-in crypto (HMAC-SHA1).
 * Compatible with Google Authenticator, Authy, 1Password, Microsoft Authenticator.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const base32Encode = (buffer) => {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
};

const base32Decode = (encoded) => {
  const clean = String(encoded || '').toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const output = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) throw new Error('Invalid Base32 character in TOTP secret.');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
};

const generateTotpSecret = () => base32Encode(crypto.randomBytes(20));

const buildOtpAuthUri = ({ secret, email, issuer = 'SecureTeam' }) => {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const encodedIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
};

const computeHotp = (secret, counter) => {
  const key = base32Decode(secret);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1000000).padStart(6, '0');
};

const verifyTotp = (secret, token, window = 1) => {
  const cleanToken = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanToken) || !secret) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -window; delta <= window; delta++) {
    const expected = computeHotp(secret, currentCounter + delta);
    const a = Buffer.from(expected);
    const b = Buffer.from(cleanToken);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
};

const generateRecoveryCodes = async (count = 8) => {
  const plainCodes = [];
  const hashedCodes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    plainCodes.push(formatted);
    hashedCodes.push(await bcrypt.hash(formatted, 10));
  }
  return { plainCodes, hashedCodes };
};

const verifyAndConsumeRecoveryCode = async (candidate, hashedCodes = []) => {
  const normalized = String(candidate || '').trim().toUpperCase();
  if (!normalized) return { valid: false, remaining: hashedCodes };

  for (let i = 0; i < hashedCodes.length; i++) {
    const match = await bcrypt.compare(normalized, hashedCodes[i]);
    if (match) {
      const remaining = hashedCodes.filter((_, idx) => idx !== i);
      return { valid: true, remaining };
    }
  }
  return { valid: false, remaining: hashedCodes };
};

module.exports = {
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotp,
  generateRecoveryCodes,
  verifyAndConsumeRecoveryCode,
};
