'use strict';
// Revokes all old JWTs when a user's password hash changes, without migrating the DB.
// Only the keyed HMAC fingerprint is stored in tokens, NEVER the password hash.
const crypto = require('crypto');

function sessionFingerprint(user, jwtSecret) {
  if (!user || !Number.isSafeInteger(Number(user.id)) || Number(user.id) < 1 ||
      typeof user.password_hash !== 'string' || !user.password_hash ||
      typeof jwtSecret !== 'string' || !jwtSecret) {
    throw new Error('Khong the tao phien dang nhap: tai khoan thieu du lieu bao mat.');
  }
  return crypto.createHmac('sha256', jwtSecret)
    .update('YummyDay/auth-session/v1\0')
    .update(String(user.id))
    .update('\0')
    .update(user.password_hash)
    .digest('base64url');
}

function issueSessionToken(jwt, jwtSecret, user) {
  return jwt.sign({id: Number(user.id), session_rev: sessionFingerprint(user, jwtSecret)},
    jwtSecret, {expiresIn: '2h'});
}

function sessionIsCurrent(payload, user, jwtSecret) {
  if (!payload || Number(payload.id) !== Number(user?.id) ||
      typeof payload.session_rev !== 'string') return false;
  let expected;
  try {expected = sessionFingerprint(user, jwtSecret);} catch {return false;}
  const foundBuf = Buffer.from(payload.session_rev, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  return foundBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(foundBuf, expectedBuf);
}

module.exports = {sessionFingerprint, issueSessionToken, sessionIsCurrent};
