'use strict';
// OAuth 2.0 authorization code flow for YummyDay. No client secrets in browser.
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');

const PENDING_MS = 10 * 60 * 1000;
const TICKET_MS = 2 * 60 * 1000;
const pending = new Map();
const completed = new Map();
const root = '/api/auth';
const cookieOptions = (req, path = root) => ({
  httpOnly: true, sameSite: 'lax', secure: req.secure || process.env.NODE_ENV === 'production', path,
});
const rand = () => crypto.randomBytes(32).toString('base64url');
const clean = () => {
  const now = Date.now();
  for (const [id,v] of pending) if (v.expires < now) pending.delete(id);
  for (const [id,v] of completed) if (v.expires < now) completed.delete(id);
};
function getCookie(req, name) {
  const pair = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(name + '='));
  if (!pair) return '';
  try { return decodeURIComponent(pair.slice(name.length + 1)); } catch { return ''; }
}
function getBaseUrl() {
  const value = String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/$/, '');
  try {
    const u = new URL(value);
    if (u.username || u.password || u.pathname !== '/' || u.search || u.hash) return '';
    if (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname))) return u.origin;
  } catch {}
  return '';
}
function providers() {
  const base = getBaseUrl();
  return {
    google: !!(base && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    facebook: !!(base && process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET),
  };
}
function safeNext(raw) {
  try {
    const u = new URL(raw || '', 'http://localhost');
    if (u.origin !== 'http://localhost') return '';
    if (!['/index.html','/mon-chay.html','/dung-cu-bep.html','/lien-he.html','/admin.html'].includes(u.pathname)) return '';
    return u.pathname + u.search + u.hash;
  } catch {return '';}
}
async function responseJson(url, options) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {...options, signal: controller.signal});
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.error) {
      throw new Error(typeof result.error_description === 'string' ? result.error_description.slice(0, 180) : 'Xác thực bên thứ ba thất bại.');
    }
    return result;
  } finally {clearTimeout(t);}
}
function oauthInfo(provider) {
  const base = getBaseUrl();
  if (!providers()[provider]) return null;
  const redirectUri = `${base}${root}/${provider}/callback`;
  if (provider === 'google') {
    return {id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET,
      redirectUri, auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token'};
  }
  return {id: process.env.FACEBOOK_APP_ID, secret: process.env.FACEBOOK_APP_SECRET,
    redirectUri, auth: 'https://www.facebook.com/v22.0/dialog/oauth', token: 'https://graph.facebook.com/v22.0/oauth/access_token'};
}
async function getProfile(provider, info, code) {
  if (provider === 'google') {
    const token = await responseJson(info.token, {
      method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({code, client_id:info.id, client_secret:info.secret, redirect_uri:info.redirectUri, grant_type:'authorization_code'})
    });
    if (!token.id_token) throw new Error('Google không trả về thông tin đăng nhập hợp lệ.');
    // Tokeninfo verifies Google's ID-token signature and expiry on Google's servers.
    const profile = await responseJson(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token.id_token)}`);
    if (profile.aud !== info.id || !['accounts.google.com','https://accounts.google.com'].includes(profile.iss) ||
        !['true',true].includes(profile.email_verified) || !profile.sub) throw new Error('Không thể xác thực email Google.');
    return {id:String(profile.sub), name:String(profile.name||''), email:String(profile.email||'').trim().toLowerCase()};
  }
  const qs = new URLSearchParams({client_id:info.id,client_secret:info.secret,redirect_uri:info.redirectUri,code});
  const authToken = await responseJson(`${info.token}?${qs}`);
  if (!authToken.access_token) throw new Error('Facebook không trả về mã đăng nhập hợp lệ.');
  const proof=crypto.createHmac('sha256',info.secret).update(authToken.access_token).digest('hex');
  const fb = await responseJson('https://graph.facebook.com/v22.0/me?' + new URLSearchParams({
    fields:'id,name,email', access_token:authToken.access_token, appsecret_proof:proof,
  }));
  if (!fb.id) throw new Error('Không xác định được tài khoản Facebook.');
  return {id:String(fb.id), name:String(fb.name||''), email:String(fb.email||'').trim().toLowerCase()};
}
async function ensureTable(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS yummyday_oauth_accounts (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    provider VARCHAR(20) NOT NULL,
    provider_user_id VARCHAR(191) NOT NULL,
    provider_email VARCHAR(191) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_yd_provider_subject (provider, provider_user_id),
    KEY idx_yd_oauth_user (user_id),
    CONSTRAINT fk_yd_oauth_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}
function normalizedEmail(email) {return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 100;}
async function findOrCreate(db, provider, profile) {
  await ensureTable(db);
  const [links] = await db.query(`SELECT u.id,u.username,u.role,u.is_active
    FROM yummyday_oauth_accounts oa JOIN users u ON u.id=oa.user_id
    WHERE oa.provider=? AND oa.provider_user_id=? LIMIT 1`, [provider, profile.id]);
  if (links.length) {
    if (!Number(links[0].is_active)) throw new Error('Tài khoản YummyDay này đang bị khóa.');
    await db.query('UPDATE users SET last_login_at=NOW() WHERE id=?',[links[0].id]);
    return links[0];
  }
  if (!normalizedEmail(profile.email)) {
    throw new Error('Nền tảng chưa chia sẻ email hợp lệ. Hãy cấp quyền email hoặc đăng ký bằng YummyDay.');
  }
  const [sameEmail] = await db.query('SELECT id FROM users WHERE email=? LIMIT 1',[profile.email]);
  if (sameEmail.length) {
    throw new Error('Email này đã có tài khoản YummyDay. Hãy đăng nhập bằng tài khoản cũ để bảo vệ dữ liệu; tính năng liên kết tài khoản sẽ bổ sung sau.');
  }
  // A random, unknown password disables login with a guessed/default OAuth password.
  const fakeHash = await bcrypt.hash(crypto.randomBytes(48).toString('base64url'), 10);
  const username = `yd_${provider === 'google' ? 'g' : 'f'}_${crypto.randomBytes(8).toString('hex')}`;
  let conn;
  try {
    conn=await db.getConnection();await conn.beginTransaction();
    const [result] = await conn.query(`INSERT INTO users
      (username,email,password_hash,role,full_name,phone,history_enabled)
      VALUES (?,?,?,?,?,?,?)`,[username,profile.email,fakeHash,'user',profile.name.slice(0,150)||null,null,0]);
    await conn.query(`INSERT INTO yummyday_oauth_accounts
      (user_id,provider,provider_user_id,provider_email) VALUES (?,?,?,?)`,
      [result.insertId,provider,profile.id,profile.email]);
    await conn.query('UPDATE users SET last_login_at=NOW() WHERE id=?',[result.insertId]);
    await conn.commit();
    return {id:result.insertId,username,role:'user',is_active:1};
  } catch(err) {
    if (conn) await conn.rollback().catch(()=>{});
    if (err.code === 'ER_DUP_ENTRY') {
      // If two sign-ins race, resolve only an identity that actually matches the provider.
      const [matching] = await db.query(`SELECT u.id,u.username,u.role,u.is_active FROM yummyday_oauth_accounts oa
        JOIN users u ON u.id=oa.user_id WHERE oa.provider=? AND oa.provider_user_id=? LIMIT 1`,[provider,profile.id]);
      if (matching.length && Number(matching[0].is_active)) return matching[0];
      throw new Error('Email đã được sử dụng. Hãy đăng nhập bằng tài khoản YummyDay hiện có.');
    }
    throw err;
  } finally {if(conn) conn.release();}
}
function createSocialRouter({db, createLoginSession}) {
  const router=express.Router();
  router.get('/providers',(_req,res)=>res.json(providers()));
  for (const provider of ['google','facebook']) {
    router.get(`/${provider}/start`, (req,res) => {
      clean();
      const info=oauthInfo(provider);
      if (!info) return res.redirect('/auth.html?oauth_error=' + encodeURIComponent(`${provider==='google'?'Google':'Facebook'} chưa được cấu hình.`));
      const state=rand();pending.set(state,{provider,expires:Date.now()+PENDING_MS,next:safeNext(req.query.next)});
      res.cookie('yd_oauth_state',state,{...cookieOptions(req),maxAge:PENDING_MS});
      const params = new URLSearchParams({client_id:info.id,redirect_uri:info.redirectUri,response_type:'code',state});
      if (provider === 'google') {params.set('scope','openid email profile');params.set('prompt','select_account');}
      else {params.set('scope','email,public_profile');}
      res.redirect(info.auth + '?' + params);
    });
    router.get(`/${provider}/callback`,async(req,res)=>{
      clean();
      const state=String(req.query.state||'');
      const flow=pending.get(state);pending.delete(state);
      res.clearCookie('yd_oauth_state',cookieOptions(req));
      if (!state || !flow || flow.provider!==provider || flow.expires<Date.now() ||
          state!==getCookie(req,'yd_oauth_state')) {
        return res.redirect('/auth.html?oauth_error='+encodeURIComponent('Phiên xác thực không hợp lệ hoặc hết hạn. Vui lòng thử lại.'));
      }
      if (req.query.error) return res.redirect('/auth.html?oauth_error='+encodeURIComponent('Bạn đã hủy quá trình đăng nhập.'));
      const code=String(req.query.code||'');
      if (!code || code.length > 2000) return res.redirect('/auth.html?oauth_error='+encodeURIComponent('Nền tảng chưa trả về mã xác thực.'));
      try {
        const profile=await getProfile(provider,oauthInfo(provider),code);
        const user=await findOrCreate(db,provider,profile);
        const ticket=rand();completed.set(ticket,{user, next:flow.next, expires:Date.now()+TICKET_MS});
        res.cookie('yd_oauth_ticket',ticket,{...cookieOptions(req,`${root}/oauth`),maxAge:TICKET_MS});
        res.redirect('/auth.html?oauth=success');
      } catch(err) {
        console.error('YummyDay social login:',provider,err.message);
        const message = /Email|email|khóa|cấu hình/i.test(err.message) ? err.message : 'Không thể đăng nhập qua nền tảng này. Hãy thử lại.';
        res.redirect('/auth.html?oauth_error='+encodeURIComponent(message));
      }
    });
  }
  router.post('/oauth/complete',(req,res)=>{
    clean();const ticket=getCookie(req,'yd_oauth_ticket');
    const result=completed.get(ticket);completed.delete(ticket);
    res.clearCookie('yd_oauth_ticket',cookieOptions(req,`${root}/oauth`));
    if (!result || result.expires<Date.now()) return res.status(401).json({message:'Phiên đăng nhập hết hạn, vui lòng thử lại.'});
    const data=createLoginSession(req,res,result.user);
    res.json({...data,next:result.next});
  });
  return router;
}
module.exports={createSocialRouter};
