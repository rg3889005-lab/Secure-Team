'use strict';

const crypto = require('crypto');

const parseDeviceInfo = (userAgent = '', rawIp = '') => {
  const ua = String(userAgent || '');
  const ip = String(rawIp || '').replace('::ffff:', '');

  let browser = 'Unknown Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const deviceLabel = `${browser} on ${os}`;
  const ipPrefix = ip.includes('.') ? ip.split('.').slice(0, 2).join('.') : ip.slice(0, 12);
  const deviceHash = crypto
    .createHash('sha256')
    .update(`${browser}|${os}|${ipPrefix}`)
    .digest('hex');

  return { browser, os, deviceLabel, ip, userAgent: ua.slice(0, 300), deviceHash };
};

module.exports = { parseDeviceInfo };
