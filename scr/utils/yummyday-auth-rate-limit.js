'use strict';
// Per-IP + per-login-name fixed-window limits, with TTL and bounded memory.
// On a multi-instance deployment, replace this in-memory store with Redis/shared storage.
const crypto = require('crypto');
const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 20000;

function normalizedIdentity(body) {
  const text = String(body?.phone || body?.username || body?.email || '').trim().toLowerCase();
  const digits = text.replace(/[\s().-]/g, '');
  if (/^0[35789]\d{8}$/.test(digits)) return '+84' + digits.slice(1);
  if (/^84[35789]\d{8}$/.test(digits)) return '+' + digits;
  return text.slice(0, 190);
}
function newRateLimiter({name, perIp, perIdentity = 0, windowMs = WINDOW_MS, now = Date.now}) {
  if (!name || !Number.isSafeInteger(perIp) || perIp < 1 ||
      !Number.isSafeInteger(perIdentity) || perIdentity < 0) throw Error('Rate limit configuration invalid');
  const buckets = new Map();
  function getState(key, timestamp) {
    const prev = buckets.get(key);
    if (prev && prev.expiresAt > timestamp) return prev;
    const record = {count:0, expiresAt: timestamp + windowMs};
    buckets.set(key, record);
    return record;
  }
  function cleanup(timestamp) {
    for (const [key, value] of buckets) if (value.expiresAt <= timestamp) buckets.delete(key);
    // Keep memory bounded; global IP limit remains the main defense on one process.
    while (buckets.size > MAX_KEYS) buckets.delete(buckets.keys().next().value);
  }
  let lastCleanup = 0;
  function middleware(req, res, next) {
    const timestamp = now();
    if (timestamp - lastCleanup > 60000 || buckets.size > MAX_KEYS) {
      cleanup(timestamp);
      lastCleanup = timestamp;
    }
    // Express req.ip does not trust X-Forwarded-For unless a trusted proxy is configured.
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const ipKey = `${name}:ip:${ip}`;
    const identity = perIdentity ? normalizedIdentity(req.body) : '';
    const idKey = identity ? `${name}:account:${crypto.createHash('sha256').update(identity).digest('hex')}` : '';
    const ipBucket = getState(ipKey, timestamp);
    const accountBucket = idKey ? getState(idKey, timestamp) : null;
    if (ipBucket.count >= perIp || (accountBucket && accountBucket.count >= perIdentity)) {
      const delayMs = Math.max(1000, Math.min(...[ipBucket.count >= perIp ? ipBucket.expiresAt - timestamp : Infinity,
        accountBucket && accountBucket.count >= perIdentity ? accountBucket.expiresAt - timestamp : Infinity]));
      res.set('Retry-After', String(Math.ceil(delayMs / 1000)));
      res.set('Cache-Control', 'no-store');
      return res.status(429).json({message:'Bạn đã gửi quá nhiều yêu cầu. Hãy thử lại sau ít phút.'});
    }
    ipBucket.count += 1;
    if (accountBucket) accountBucket.count += 1;
    return next();
  }
  middleware._debugSize = () => buckets.size; // unit test only
  return middleware;
}
function installAuthRateLimits(app) {
  app.use('/api/auth/login', newRateLimiter({name:'login', perIp:30, perIdentity:8}));
  app.use('/api/auth/register', newRateLimiter({name:'register', perIp:12, perIdentity:5}));
  app.use('/api/auth/verify-registration', newRateLimiter({name:'verify', perIp:30, perIdentity:10}));
}
module.exports = {installAuthRateLimits, newRateLimiter, normalizedIdentity};
