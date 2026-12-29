'use strict';
// YummyDay V36: registration with real e-mail/SMS delivery and one-time verification.
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const {issueSessionToken} = require('./yummyday-session-security');

function normalizePhone(raw) {
  let value = String(raw || '').replace(/[\s().-]/g, '');
  if (/^0[35789]\d{8}$/.test(value)) value = '+84' + value.slice(1);
  if (!/^\+84[35789]\d{8}$/.test(value)) return null;
  return value;
}
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const codeHash = (key, code, secret) => crypto.createHmac('sha256', secret).update(key + ':' + code).digest('hex');
const timeNow = () => Date.now();
const publicError = (res, code, message) => res.status(code).json({message});

function install(app, {db, jwt, jwtSecret, sendServerError}) {
  const smtpReady = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM);
  const smsReady = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
  const transporter = smtpReady ? nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
    auth: {user: process.env.SMTP_USER, pass: process.env.SMTP_PASS}
  }) : null;
  const secret = jwtSecret;
  function validateForm(body) {
    const name = String(body?.full_name || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const phone = normalizePhone(body?.phone);
    const password = body?.password;
    const channel = body?.channel === 'sms' ? 'sms' : body?.channel === 'email' ? 'email' : null;
    if (name.length < 2 || name.length > 100 || email.length > 190 || !emailPattern.test(email) || !phone ||
      typeof password !== 'string' || password.length < 8 || password.length > 72 || !channel) return null;
    return {name,email,phone,password,channel};
  }
  async function deliver(channel, email, phone, code) {
    if (channel === 'email') {
      if (!transporter) throw new Error('EMAIL_NOT_CONFIGURED');
      await transporter.sendMail({from: process.env.SMTP_FROM, to:email,
        subject:'Mã xác minh đăng ký YummyDay',
        text:`Mã OTP của bạn: ${code}. Mã có hiệu lực trong 10 phút. Không chia sẻ mã này.`,
        html:`<p>Mã xác minh đăng ký YummyDay của bạn:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>Mã có hiệu lực 10 phút. Không chia sẻ mã này.</p>`});
      return;
    }
    if (!smsReady) throw new Error('SMS_NOT_CONFIGURED');
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const params = new URLSearchParams({To:phone,From:process.env.TWILIO_FROM,Body:`YummyDay: ma xac minh ${code}. Hieu luc 10 phut. Khong chia se ma.`});
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,{
      method:'POST',headers:{Authorization:'Basic '+Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64'),
      'Content-Type':'application/x-www-form-urlencoded'},body:params.toString(),signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('SMS_DELIVERY_FAILED');
  }
  // Never return an OTP in a response or save a raw OTP in the database.
  app.post('/api/auth/register',async(req,res)=>{
    const data=validateForm(req.body);
    if(!data) return publicError(res,400,'Nhập tên hiển thị, email, số điện thoại Việt Nam, mật khẩu (8–72 ký tự) và cách nhận mã.');
    if(data.channel==='email'&&!smtpReady) return publicError(res,503,'Chưa cấu hình dịch vụ gửi email (SMTP).');
    if(data.channel==='sms'&&!smsReady) return publicError(res,503,'Chưa cấu hình dịch vụ gửi SMS. Bạn có thể chọn email.');
    try {
      const [existing]=await db.query('SELECT id FROM users WHERE email=? OR phone=? OR username=? LIMIT 1',
        [data.email,data.phone,data.phone]);
      if(existing.length) return publicError(res,409,'Email hoặc số điện thoại đã được đăng ký.');
      const [prev]=await db.query('SELECT id,created_at,last_sent_at,send_count FROM yummyday_pending_registration WHERE phone=? OR email=? LIMIT 1',[data.phone,data.email]);
      if(prev.length){
        const elapsed=timeNow()-new Date(prev[0].last_sent_at).getTime();
        if(elapsed<60000) return publicError(res,429,'Vui lòng đợi ít nhất 60 giây trước khi yêu cầu mã mới.');
        if(timeNow()-new Date(prev[0].created_at).getTime()<3600000 && prev[0].send_count>=5)
          return publicError(res,429,'Bạn đã yêu cầu quá nhiều mã. Vui lòng thử lại sau.');
      }
      const otp=String(crypto.randomInt(0,1000000)).padStart(6,'0');
      const digest=codeHash(data.phone,otp,secret);
      const passHash=await bcrypt.hash(data.password,12);
      await db.query(`INSERT INTO yummyday_pending_registration
        (phone,email,full_name,password_hash,channel,otp_hash,expires_at,last_sent_at,send_count,attempts)
        VALUES (?,?,?,?,?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE),NOW(),1,0)
        ON DUPLICATE KEY UPDATE email=VALUES(email),phone=VALUES(phone),full_name=VALUES(full_name),
          password_hash=VALUES(password_hash),channel=VALUES(channel),otp_hash=VALUES(otp_hash),
          expires_at=VALUES(expires_at),last_sent_at=NOW(),attempts=0,
          send_count=IF(created_at<DATE_SUB(NOW(),INTERVAL 1 HOUR),1,send_count+1),
          created_at=IF(created_at<DATE_SUB(NOW(),INTERVAL 1 HOUR),NOW(),created_at)`,
        [data.phone,data.email,data.name,passHash,data.channel,digest]);
      try {await deliver(data.channel,data.email,data.phone,otp)}
      catch(err) {
        console.error('YummyDay OTP delivery:',err.message);
        await db.query('DELETE FROM yummyday_pending_registration WHERE phone=? AND otp_hash=?',[data.phone,digest]);
        return publicError(res,502,'Không gửi được OTP. Hãy kiểm tra cấu hình dịch vụ gửi hoặc thử lại.');
      }
      return res.json({message:data.channel==='sms'?'Mã OTP đã được gửi đến số điện thoại.':'Mã OTP đã được gửi đến email.',
        phone:data.phone,channel:data.channel,expires_in_seconds:600});
    }catch(err){return sendServerError(res,err)}
  });
  app.post('/api/auth/verify-registration',async(req,res)=>{
    const phone=normalizePhone(req.body?.phone);
    const code=String(req.body?.code||'').trim();
    if(!phone||!/^\d{6}$/.test(code)) return publicError(res,400,'Vui lòng nhập mã xác minh gồm 6 chữ số.');
    const conn=await db.getConnection();
    try {
      await conn.beginTransaction();
      const [rows]=await conn.query('SELECT * FROM yummyday_pending_registration WHERE phone=? FOR UPDATE',[phone]);
      if(!rows.length){await conn.rollback();return publicError(res,400,'Không tìm thấy yêu cầu đăng ký. Vui lòng gửi lại mã.');}
      const row=rows[0];
      if(new Date(row.expires_at).getTime()<timeNow()){
        await conn.rollback();return publicError(res,400,'Mã đã hết hạn. Vui lòng yêu cầu mã mới.');
      }
      if(row.attempts>=5){await conn.rollback();return publicError(res,429,'Bạn đã nhập sai quá 5 lần. Hãy yêu cầu mã mới.');}
      const expected=Buffer.from(row.otp_hash,'hex');
      const actual=Buffer.from(codeHash(phone,code,secret),'hex');
      if(!crypto.timingSafeEqual(expected,actual)){
        await conn.query('UPDATE yummyday_pending_registration SET attempts=attempts+1 WHERE id=?',[row.id]);
        await conn.commit();return publicError(res,400,'Mã OTP không đúng.');
      }
      const [exists]=await conn.query('SELECT id FROM users WHERE phone=? OR email=? OR username=? LIMIT 1',[phone,row.email,phone]);
      if(exists.length){await conn.rollback();return publicError(res,409,'Tài khoản đã tồn tại.');}
      await conn.query(`INSERT INTO users(username,email,password_hash,role,full_name,phone,history_enabled,is_active)
        VALUES(?,?,?,'user',?,?,0,1)`,[phone,row.email,row.password_hash,row.full_name,phone]);
      await conn.query('DELETE FROM yummyday_pending_registration WHERE id=?',[row.id]);
      await conn.commit();
      return res.status(201).json({message:'Xác minh thành công! Bạn có thể đăng nhập bằng số điện thoại và mật khẩu.'});
    }catch(err){await conn.rollback().catch(()=>{});if(err.code==='ER_DUP_ENTRY')return publicError(res,409,'Email hoặc số điện thoại đã được sử dụng.');return sendServerError(res,err)}
    finally{conn.release()}
  });
  app.post('/api/auth/login',async(req,res)=>{
    const login=String(req.body?.phone||req.body?.username||'').trim();
    const password=req.body?.password;
    if(!login||typeof password!=='string'||!password)return publicError(res,400,'Nhập số điện thoại và mật khẩu.');
    const phone=normalizePhone(login);
    try {
      // Existing accounts can still log in using their legacy usernames.
      const [users]=await db.query(`SELECT id,username,full_name,phone,password_hash,role,is_active FROM users
        WHERE phone=? OR username=? OR email=? ORDER BY (phone=?) DESC LIMIT 1`,[phone||login,login,login.toLowerCase(),phone||login]);
      if(!users.length||!users[0].password_hash||!(await bcrypt.compare(password,users[0].password_hash)))
        return publicError(res,401,'Số điện thoại hoặc mật khẩu không đúng.');
      const user=users[0];
      if(!Number(user.is_active))return publicError(res,403,'Tài khoản đang bị tạm khóa.');
      await db.query('UPDATE users SET last_login_at=NOW() WHERE id=?',[user.id]);
      const token=issueSessionToken(jwt,jwtSecret,user);
      return res.json({message:'Đăng nhập thành công!',token,user:{id:user.id,username:user.username,full_name:user.full_name||'',role:user.role}});
    }catch(err){return sendServerError(res,err)}
  });
}
module.exports={install,normalizePhone};
