'use strict';
// YummyDay V44 - email OTP password recovery, with a one-time short-lived reset grant.
// Passwords are only changed after the OTP has been verified and a reset grant consumed.
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const genericSent = 'Nếu email có trong YummyDay, mã xác minh sẽ được gửi đến hộp thư. Hãy kiểm tra cả mục Spam.';
const genericInvalid = 'Mã xác minh không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu mã mới.';
const genericGrantInvalid = 'Phiên đặt lại mật khẩu đã hết hạn. Vui lòng xác minh email lại.';

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 190 && EMAIL_RE.test(email) ? email : null;
}
function validPassword(value) {
  return typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value, 'utf8') <= 72;
}
function digest(secret, purpose, id, value) {
  return crypto.createHmac('sha256', secret).update(`yummyday/v44/${purpose}\0${id}\0${value}`).digest('hex');
}
function sameDigest(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}
function createLimiter({max, windowMs}) {
  const hits = new Map();
  return key => {
    const now = Date.now();
    if (hits.size > 12000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
    const record = hits.get(key);
    if (!record || record.until <= now) {hits.set(key, {until: now + windowMs, count: 1}); return true;}
    if (record.count >= max) return false;
    record.count++;
    return true;
  };
}

const sqlCreate = `CREATE TABLE IF NOT EXISTS yummyday_password_resets_v44 (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  otp_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  otp_expires_at DATETIME NOT NULL,
  last_sent_at DATETIME NOT NULL,
  window_started_at DATETIME NOT NULL,
  send_count SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  reset_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reset_token_expires_at DATETIME NULL,
  INDEX idx_otp_expires_at (otp_expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

function install(app, {db, jwtSecret, sendServerError, sendResetEmail} = {}) {
  if (!db || typeof jwtSecret !== 'string' || jwtSecret.length < 32) throw new Error('Forgot password: missing database or JWT secret.');
  const smtpReady = Boolean(sendResetEmail || (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM));
  const transporter = !sendResetEmail && smtpReady ? nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
    auth: {user: process.env.SMTP_USER, pass: process.env.SMTP_PASS},
    connectionTimeout: 15000, greetingTimeout: 12000, socketTimeout: 20000
  }) : null;
  const emailSender = sendResetEmail || (async (email, code) => {
    await transporter.sendMail({from: process.env.SMTP_FROM, to: email,
      subject: 'YummyDay - Mã OTP đặt lại mật khẩu',
      text: `Bạn đang yêu cầu đặt lại mật khẩu YummyDay. Mã xác minh: ${code}. Mã có hiệu lực 10 phút. Nếu không yêu cầu, hãy bỏ qua email này. Không chia sẻ mã cho bất kỳ ai.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;border:1px solid #dbeadd;border-radius:16px"><h2 style="color:#175337">Đặt lại mật khẩu YummyDay</h2><p>Nhập mã sau trên trang YummyDay để xác minh yêu cầu:</p><p style="font-size:32px;font-weight:bold;color:#147744;letter-spacing:6px">${code}</p><p>Mã có hiệu lực trong 10 phút. Nếu không yêu cầu, hãy bỏ qua email này.</p><small>Không cung cấp mã OTP cho người khác.</small></div>`});
  });
  let initialization;
  const ensureTable = () => {
    if (!initialization) initialization = db.query(sqlCreate).catch(error => {initialization = null; throw error;});
    return initialization;
  };
  const allowedRequest = createLimiter({max: 30, windowMs: 60 * 60 * 1000});
  const allowedEmail = createLimiter({max: 8, windowMs: 60 * 60 * 1000});
  const allowedVerify = createLimiter({max: 60, windowMs: 15 * 60 * 1000});
  const allowedReset = createLimiter({max: 50, windowMs: 15 * 60 * 1000});
  const limitKey = req => String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 100);
  const respond = (res, status, message, extra) => res.status(status).json({message, ...extra});
  const fail = (res, error) => {
    if (typeof sendServerError === 'function') return sendServerError(res, error);
    console.error('YummyDay password reset:', error);
    return respond(res, 500, 'Máy chủ chưa thể xử lý yêu cầu.');
  };

  app.post('/api/auth/forgot-password/request', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = normalizeEmail(req.body?.email);
    if (!email) return respond(res, 400, 'Vui lòng nhập địa chỉ email hợp lệ.');
    if (!allowedRequest('req:' + limitKey(req)) || !allowedEmail('email:' + digest(jwtSecret, 'limiter', 0, email)))
      return respond(res, 429, 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.');
    if (!smtpReady) return respond(res, 503, 'YummyDay chưa được cấu hình dịch vụ gửi email.');
    try {
      await ensureTable();
      const [users] = await db.query('SELECT id,email FROM users WHERE email=? AND is_active=1 LIMIT 1', [email]);
      if (!users.length) return respond(res, 200, genericSent);
      const userId = users[0].id;
      const [previous] = await db.query(`SELECT last_sent_at,window_started_at,send_count,
          TIMESTAMPDIFF(SECOND,last_sent_at,NOW()) AS wait_s,
          TIMESTAMPDIFF(SECOND,window_started_at,NOW()) AS window_s
          FROM yummyday_password_resets_v44 WHERE user_id=?`, [userId]);
      if (previous.length && (Number(previous[0].wait_s) < 60 || (Number(previous[0].window_s) < 3600 && Number(previous[0].send_count) >= 5)))
        return respond(res, 200, genericSent);
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      const codeDigest = digest(jwtSecret, 'otp', userId, code);
      await db.query(`INSERT INTO yummyday_password_resets_v44
          (user_id,otp_hash,otp_expires_at,last_sent_at,window_started_at,send_count,attempts,reset_token_hash,reset_token_expires_at)
          VALUES(?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE),NOW(),NOW(),1,0,NULL,NULL)
          ON DUPLICATE KEY UPDATE otp_hash=VALUES(otp_hash),otp_expires_at=VALUES(otp_expires_at),
            last_sent_at=NOW(),attempts=0,reset_token_hash=NULL,reset_token_expires_at=NULL,
            send_count=IF(window_started_at<DATE_SUB(NOW(),INTERVAL 1 HOUR),1,send_count+1),
            window_started_at=IF(window_started_at<DATE_SUB(NOW(),INTERVAL 1 HOUR),NOW(),window_started_at)`,
        [userId, codeDigest]);
      try {await emailSender(email, code);} catch(error) {
        console.error('YummyDay password reset email:', error.message);
        await db.query('UPDATE yummyday_password_resets_v44 SET otp_hash=NULL,last_sent_at=DATE_SUB(NOW(),INTERVAL 61 SECOND) WHERE user_id=? AND otp_hash=?', [userId, codeDigest]).catch(()=>{});
        // Public production response does not reveal whether the account exists.
        if (process.env.NODE_ENV === 'production') return respond(res, 200, genericSent);
        return respond(res, 502, 'Không gửi được email xác minh. Vui lòng kiểm tra kết nối SMTP và thử lại.');
      }
      return respond(res, 200, genericSent);
    } catch(error) {return fail(res, error);}
  });

  app.post('/api/auth/forgot-password/verify', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = normalizeEmail(req.body?.email);
    const code = req.body?.code;
    if (!email || typeof code !== 'string' || !/^\d{6}$/.test(code)) return respond(res, 400, 'Vui lòng nhập email và mã OTP gồm 6 chữ số.');
    if (!allowedVerify('verify:' + limitKey(req))) return respond(res, 429, 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.');
    try {
      await ensureTable();
      const [users] = await db.query('SELECT id FROM users WHERE email=? AND is_active=1 LIMIT 1', [email]);
      if (!users.length) return respond(res, 400, genericInvalid);
      const userId = users[0].id;
      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.query(`SELECT otp_hash,attempts,(otp_expires_at>NOW()) AS otp_valid FROM yummyday_password_resets_v44
          WHERE user_id=? FOR UPDATE`, [userId]);
        if (!rows.length || !rows[0].otp_hash || Number(rows[0].attempts) >= 5 ||
            !Number(rows[0].otp_valid)) {
          await conn.rollback();return respond(res, 400, genericInvalid);
        }
        if (!sameDigest(rows[0].otp_hash, digest(jwtSecret, 'otp', userId, code))) {
          await conn.query('UPDATE yummyday_password_resets_v44 SET attempts=attempts+1 WHERE user_id=?', [userId]);
          await conn.commit();return respond(res, 400, genericInvalid);
        }
        const token = crypto.randomBytes(32).toString('base64url');
        await conn.query(`UPDATE yummyday_password_resets_v44 SET otp_hash=NULL,reset_token_hash=?,
          reset_token_expires_at=DATE_ADD(NOW(),INTERVAL 10 MINUTE) WHERE user_id=?`,
        [digest(jwtSecret, 'reset-token', userId, token), userId]);
        await conn.commit();
        return respond(res, 200, 'Xác minh email thành công. Hãy đặt mật khẩu mới.', {reset_token: token, expires_in_seconds: 600});
      } catch(error) {await conn.rollback().catch(()=>{});throw error;}
      finally {conn.release();}
    } catch(error) {return fail(res, error);}
  });

  app.post('/api/auth/forgot-password/reset', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = normalizeEmail(req.body?.email);
    const token = req.body?.reset_token;
    const password = req.body?.new_password;
    const confirm = req.body?.confirm_password;
    if (!email || typeof token !== 'string' || !/^[a-zA-Z0-9_-]{40,100}$/.test(token))
      return respond(res, 400, genericGrantInvalid);
    if (!validPassword(password)) return respond(res, 400, 'Mật khẩu mới phải dài ít nhất 8 ký tự và không quá 72 byte.');
    if (password !== confirm) return respond(res, 400, 'Hai mật khẩu mới chưa trùng khớp.');
    if (!allowedReset('reset:' + limitKey(req))) return respond(res, 429, 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.');
    try {
      await ensureTable();
      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();
        const [users] = await conn.query('SELECT id,password_hash FROM users WHERE email=? AND is_active=1 LIMIT 1 FOR UPDATE', [email]);
        if (!users.length) {await conn.rollback();return respond(res, 400, genericGrantInvalid);}
        const user = users[0];
        const [rows] = await conn.query(`SELECT reset_token_hash,(reset_token_expires_at>NOW()) AS token_valid
          FROM yummyday_password_resets_v44 WHERE user_id=? FOR UPDATE`, [user.id]);
        if (!rows.length || !sameDigest(rows[0].reset_token_hash, digest(jwtSecret, 'reset-token', user.id, token)) ||
            !Number(rows[0].token_valid)) {
          await conn.rollback();return respond(res, 400, genericGrantInvalid);
        }
        if (user.password_hash && await bcrypt.compare(password, user.password_hash)) {
          await conn.rollback();return respond(res, 400, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
        }
        const passwordHash = await bcrypt.hash(password, 12);
        await conn.query('UPDATE users SET password_hash=? WHERE id=?', [passwordHash, user.id]);
        await conn.query('DELETE FROM yummyday_password_resets_v44 WHERE user_id=?', [user.id]);
        await conn.commit();
        return respond(res, 200, 'Cập nhật mật khẩu thành công! Hãy đăng nhập bằng mật khẩu mới.');
      } catch(error) {await conn.rollback().catch(()=>{});throw error;}
      finally {conn.release();}
    } catch(error) {return fail(res, error);}
  });
}
module.exports = {install, normalizeEmail, validPassword, digest, sameDigest, sqlCreate};
