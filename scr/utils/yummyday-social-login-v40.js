'use strict';
// YummyDay Social Login V40: server-side authorization code flows.
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const {OAuth2Client} = require('google-auth-library');
const {issueSessionToken} = require('./yummyday-session-security');
const base64url = s => Buffer.from(s).toString('base64url');
function install(app,{db,jwt,jwtSecret,sendServerError}) {
  const origin = String(process.env.OAUTH_PUBLIC_ORIGIN||`http://localhost:${process.env.PORT||3000}`).replace(/\/$/,'');
  if (!/^https:\/\//.test(origin) && !/^http:\/\/localhost(?::\d+)?$/.test(origin)) throw Error('OAUTH_PUBLIC_ORIGIN phải là HTTPS (hoặc localhost khi phát triển).');
  const config = {
    google:{id:process.env.GOOGLE_CLIENT_ID,secret:process.env.GOOGLE_CLIENT_SECRET,callback:origin+'/api/auth/social/google/callback'},
    facebook:{id:process.env.FACEBOOK_APP_ID,secret:process.env.FACEBOOK_APP_SECRET,callback:origin+'/api/auth/social/facebook/callback'},
  };
  const enabled = provider => Boolean(config[provider]?.id&&config[provider]?.secret);
  const stateCookie='yd_oauth_state';
  const hmac = data => crypto.createHmac('sha256',jwtSecret).update(data).digest('base64url');
  const cookieSecure = origin.startsWith('https://');
  const stateCookieOptions = {httpOnly:true,secure:cookieSecure,sameSite:'lax',path:'/api/auth/social',maxAge:10*60*1000};
  const errRedirect = (res,code) => res.redirect(303,'/auth.html?social_error='+encodeURIComponent(code));
  function parseCookie(req,name){const raw=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));return raw?decodeURIComponent(raw.slice(name.length+1)):'';}
  function verifyState(req,provider,state){
    const stored=parseCookie(req,stateCookie);
    if(!stored||!state||stored.length>2048)return false;
    const idx=stored.lastIndexOf('.'); if(idx<0)return false;
    const payload=stored.slice(0,idx), sig=stored.slice(idx+1), expected=hmac(payload);
    const s=Buffer.from(sig), e=Buffer.from(expected);
    if(s.length!==e.length||!crypto.timingSafeEqual(s,e))return false;
    try {const p=JSON.parse(Buffer.from(payload,'base64url').toString());return p.provider===provider && p.state===state && Date.now()-p.time<600000 && Date.now()>=p.time;}catch{return false;}
  }
  function finished(res,user){
    const token=issueSessionToken(jwt,jwtSecret,user);
    const data=JSON.stringify({token,user:{id:user.id,username:user.username,full_name:user.full_name||'',role:user.role}}).replace(/</g,'\\u003c');
    // No JWT in URL, cookies, logs, or provider redirect URLs; the same localStorage contract as the existing login form.
    res.set('Cache-Control','no-store');
    res.set('Content-Security-Policy',"default-src 'none'; script-src 'nonce-ydsocial'; base-uri 'none'; form-action 'none'");
    res.type('html').send(`<!doctype html><html lang="vi"><meta charset="utf-8"><title>Đăng nhập YummyDay</title><p>Đang hoàn tất đăng nhập...</p><script nonce="ydsocial">const session=${data};localStorage.setItem('token',session.token);localStorage.setItem('user',JSON.stringify(session.user));location.replace(session.user.role==='admin'?'/admin.html':'/index.html');</script></html>`);
  }
  app.get('/api/auth/social/providers',(req,res)=>res.json({google:enabled('google'),facebook:enabled('facebook')}));
  app.get('/api/auth/social/:provider/start', (req,res)=>{
    const {provider}=req.params;
    if(!enabled(provider))return errRedirect(res,'not_configured');
    const state=crypto.randomBytes(24).toString('base64url');
    const packed=base64url(JSON.stringify({provider,state,time:Date.now()}));
    res.cookie(stateCookie,packed+'.'+hmac(packed),stateCookieOptions);
    let auth;
    if(provider==='google'){
      const client=new OAuth2Client(config.google.id,config.google.secret,config.google.callback);
      auth=client.generateAuthUrl({access_type:'online',scope:['openid','email','profile'],state,prompt:'select_account'});
    } else {
      const qs=new URLSearchParams({client_id:config.facebook.id,redirect_uri:config.facebook.callback,response_type:'code',scope:'public_profile,email',state});
      auth='https://www.facebook.com/v22.0/dialog/oauth?'+qs.toString();
    }
    res.redirect(302,auth);
  });
  async function identity(provider,code){
    if(provider==='google'){
      const c=config.google, client=new OAuth2Client(c.id,c.secret,c.callback);
      const tokens=await client.getToken(code);
      if(!tokens.tokens.id_token)throw Error('Google missing ID token');
      const ticket=await client.verifyIdToken({idToken:tokens.tokens.id_token,audience:c.id});
      const p=ticket.getPayload();
      if(p.iss!=='https://accounts.google.com'&&p.iss!=='accounts.google.com')throw Error('Invalid issuer');
      if(!p.email_verified||!p.email)throw Error('Google email not verified');
      return {subject:String(p.sub),email:p.email.toLowerCase(),name:p.name||p.email.split('@')[0]};
    }
    const c=config.facebook;
    const qs=new URLSearchParams({client_id:c.id,client_secret:c.secret,redirect_uri:c.callback,code});
    const response=await fetch('https://graph.facebook.com/v22.0/oauth/access_token?'+qs,{signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error('Facebook token exchange failed');
    const result=await response.json();
    if(!result.access_token)throw Error('Facebook missing access token');
    const proof=crypto.createHmac('sha256',c.secret).update(result.access_token).digest('hex');
    const q=new URLSearchParams({fields:'id,name,email',access_token:result.access_token,appsecret_proof:proof});
    const profile=await fetch('https://graph.facebook.com/v22.0/me?'+q,{signal:AbortSignal.timeout(15000)});
    if(!profile.ok)throw Error('Facebook profile failed');
    const p=await profile.json();
    if(!p.id)throw Error('Facebook user ID missing');
    if(!p.email)throw Error('Facebook email permission missing');
    return {subject:String(p.id),email:String(p.email).toLowerCase(),name:String(p.name||'Người dùng YummyDay')};
  }
  app.get('/api/auth/social/:provider/callback',async(req,res)=>{
    const {provider}=req.params;
    if(!enabled(provider))return errRedirect(res,'not_configured');
    const valid=verifyState(req,provider,req.query.state);
    res.clearCookie(stateCookie,{...stateCookieOptions,maxAge:undefined});
    if(!valid)return errRedirect(res,'invalid_state');
    if(req.query.error)return errRedirect(res,'cancelled');
    if(typeof req.query.code!=='string'||req.query.code.length>4096)return errRedirect(res,'invalid_code');
    try {
      const ident=await identity(provider,req.query.code);
      // Identity is provider + immutable subject ID; never auto-link by matching e-mail.
      let [matches]=await db.query(`SELECT u.id,u.username,u.full_name,u.role,u.is_active,u.password_hash FROM yummyday_social_accounts s
        JOIN users u ON u.id=s.user_id WHERE s.provider=? AND s.provider_user_id=? LIMIT 1`,[provider,ident.subject]);
      let user=matches[0];
      if(!user){
        const [emails]=await db.query('SELECT id FROM users WHERE email=? LIMIT 1',[ident.email]);
        if(emails.length)return errRedirect(res,'email_exists');
        const username='social_'+crypto.randomBytes(12).toString('hex');
        const randomPassword=await bcrypt.hash(crypto.randomBytes(32).toString('hex'),12);
        const conn=await db.getConnection();
        try{
          await conn.beginTransaction();
          const [r]=await conn.query(`INSERT INTO users (username,email,password_hash,role,full_name,phone,history_enabled)
            VALUES (?,?,?,'user',?,NULL,0)`,[username,ident.email,randomPassword,ident.name.slice(0,100)]);
          await conn.query('INSERT INTO yummyday_social_accounts (user_id,provider,provider_user_id) VALUES (?,?,?)',[r.insertId,provider,ident.subject]);
          await conn.commit();
          user={id:r.insertId,username,full_name:ident.name.slice(0,100),role:'user',is_active:1,password_hash:randomPassword};
        }catch(err){await conn.rollback();throw err;}finally{conn.release();}
      }
      if(!Number(user.is_active))return errRedirect(res,'disabled');
      await db.query('UPDATE users SET last_login_at=NOW() WHERE id=?',[user.id]);
      return finished(res,user);
    }catch(err){
      console.error('YummyDay social login:',provider,err.code||err.message);
      if(err.code==='ER_DUP_ENTRY')return errRedirect(res,'email_exists');
      return errRedirect(res,'provider_failed');
    }
  });
}
module.exports={install};
