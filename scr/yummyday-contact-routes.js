'use strict';
/* YummyDay V25: verified member chat, Admin live display names and quick replies. */
const express = require('express');
const { randomBytes, createHash } = require('crypto');
const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const subjects = ['Góp ý công thức','Hỗ trợ sử dụng','Báo lỗi website','Đề xuất món ăn','Hợp tác','Vấn đề khác'];
const hash = x => createHash('sha256').update(x).digest('hex');
const clean = (x,max) => typeof x === 'string' ? x.trim().slice(0,max+1) : '';
const validText = (x,min,max) => x.length>=min && x.length<=max;
const safeId = x => {const v=Number(x); return Number.isSafeInteger(v)&&v>0?v:0;};
const limiter = new Map();
function rateGuard(key,max,windowMs){
 return (req,res,next) => {
  const id=String(req.ip||req.socket.remoteAddress||'unknown');
  const now=Date.now(),k=`${key}:${id}`;
  if(limiter.size>10000){for(const [k,v] of limiter){if(v.until<now)limiter.delete(k);}}
  const curr=limiter.get(k);
  const state=!curr||now>curr.until?{count:0,until:now+windowMs}:curr;
  if(++state.count>max) return res.status(429).json({message:'Bạn đang gửi quá nhiều yêu cầu. Vui lòng thử lại sau.'});
  limiter.set(k,state);next();
 };
}
module.exports = function createContactRouter({db,requireAuth,requireAdmin}) {
 const router=express.Router();
 const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
 const optionalAuth=(req,res,next)=>req.headers.authorization?.startsWith('Bearer ')?requireAuth(req,res,next):next();
 const admin=[requireAuth,requireAdmin];
 // V57: public testimonials are an explicit, moderated subset of contact feedback.
 // Old feedback stays PRIVATE, because it was sent only to the administrator.
 // A separate relation table avoids changing users or old feedback rows.
 let publicationSchemaPromise=null;
 const ensurePublicationSchema=()=>{
  if(!publicationSchemaPromise){
   publicationSchemaPromise=db.query(`CREATE TABLE IF NOT EXISTS yd_contact_feedback_publications (
     feedback_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
     status ENUM('pending','published','hidden') NOT NULL DEFAULT 'pending',
     consented_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     reviewed_at DATETIME NULL,
     INDEX yd_fb_public_status_idx (status,reviewed_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
    .catch(error=>{publicationSchemaPromise=null;throw error;});
  }
  return publicationSchemaPromise;
 };

 const checkOwner=wrap(async(req,res,next)=>{
  const id=safeId(req.params.id);if(!id)return res.status(400).json({message:'ID không hợp lệ.'});
  const [rows]=await db.query('SELECT id,user_id,subject,status,created_at,updated_at FROM yd_contact_threads WHERE id=? LIMIT 1',[id]);
  if(!rows.length||Number(rows[0].user_id)!==Number(req.user.id))return res.status(404).json({message:'Không tìm thấy cuộc trò chuyện của bạn.'});
  req.thread=rows[0];next();
 });
 const messagesFor=async(id)=>{
  const [messages]=await db.query('SELECT id,sender,message,created_at FROM yd_contact_messages WHERE thread_id=? ORDER BY id ASC LIMIT 250',[id]);return messages;
 };
 router.get('/config',(_req,res)=>res.json({
  brand:'YummyDay',address:'Khóm 4, Phường 5, Đường D5, Thành phố Trà Vinh, Việt Nam',
  phone:'0368970319',email:'son93392@gmail.com',subjects
 }));
 // The browser must provide a real JWT; sender identity comes from MySQL, not the request body.
 router.get('/threads/mine',requireAuth,wrap(async(req,res)=>{
  const [rows]=await db.query('SELECT id,subject,status,created_at,updated_at FROM yd_contact_threads WHERE user_id=? ORDER BY updated_at DESC,id DESC LIMIT 1',[req.user.id]);
  if(!rows.length)return res.json({data:null});
  res.json({data:{...rows[0],messages:await messagesFor(rows[0].id)}});
 }));
 router.post('/threads',requireAuth,rateGuard('create-thread',4,15*60*1000),wrap(async(req,res)=>{
  const message=clean(req.body?.message,2000);
  if(!validText(message,2,2000))return res.status(400).json({message:'Tin nhắn cần từ 2 đến 2000 ký tự.'});
  const [profiles]=await db.query('SELECT username,full_name,email,phone FROM users WHERE id=? LIMIT 1',[req.user.id]);
  if(!profiles.length)return res.status(401).json({message:'Tài khoản không tồn tại.'});
  const p=profiles[0],name=clean(p.full_name||p.username,120),email=clean(p.email,190).toLowerCase(),phone=clean(p.phone||'',30);
  if(!validText(name,2,120)||!emailValid.test(email))return res.status(400).json({message:'Tài khoản chưa có thông tin hồ sơ hợp lệ. Vui lòng cập nhật hồ sơ.'});
  const accessKey=randomBytes(32).toString('hex'),conn=await db.getConnection();
  try{
   await conn.beginTransaction();
   const [insert]=await conn.query('INSERT INTO yd_contact_threads (user_id,access_hash,full_name,email,phone,subject) VALUES (?,?,?,?,?,?)',
    [req.user.id,hash(accessKey),name,email,phone||null,'Hỗ trợ sử dụng']);
   // Preserve the original YummyDay quick acknowledgement in the conversation.
   // This is a canned receipt confirmation, NOT an AI-generated answer.
   const greeting=`Xin chào ${name}! 💚\nYummyDay đã nhận được tin nhắn của bạn. Đây là lời xác nhận tự động, chưa phải phản hồi của quản trị viên.\nQuản trị viên sẽ xem và trả lời tại chính cuộc trò chuyện này. Cảm ơn bạn đã liên hệ YummyDay!`;
   await conn.query('INSERT INTO yd_contact_messages (thread_id,sender,message) VALUES (?,?,?),(?,?,?)',
    [insert.insertId,'user',message,insert.insertId,'system',greeting]);
   await conn.commit();
   res.status(201).json({message:'YummyDay đã nhận được tin nhắn của bạn.',id:insert.insertId});
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
 }));
 router.get('/threads/:id',requireAuth,checkOwner,wrap(async(req,res)=>{
  res.json({data:{...req.thread,messages:await messagesFor(req.thread.id)}});
 }));
 router.post('/threads/:id/messages',requireAuth,checkOwner,rateGuard('send-message',16,15*60*1000),wrap(async(req,res)=>{
  const text=clean(req.body?.message,2000);
  if(!validText(text,2,2000))return res.status(400).json({message:'Tin nhắn cần từ 2 đến 2000 ký tự.'});
  // Each user message gets a short receipt in the same thread; Admin still replies separately.
  const receipt='YummyDay đã nhận được tin nhắn mới của bạn. Đây là xác nhận tự động; quản trị viên sẽ phản hồi tại đây.';
  const conn=await db.getConnection();
  try{
   await conn.beginTransaction();
   await conn.query('INSERT INTO yd_contact_messages (thread_id,sender,message) VALUES (?,?,?),(?,?,?)',
    [req.thread.id,'user',text,req.thread.id,'system',receipt]);
   await conn.query("UPDATE yd_contact_threads SET status='unread',updated_at=NOW() WHERE id=?",[req.thread.id]);
   await conn.commit();
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
  res.status(201).json({message:'Đã gửi tin nhắn.'});
 }));
 router.post('/feedback',rateGuard('feedback',3,60*60*1000),optionalAuth,wrap(async(req,res)=>{
  const name=clean(req.body?.full_name,120),email=clean(req.body?.email,190).toLowerCase(),comment=clean(req.body?.comment,2000),stars=Number(req.body?.stars);
  if(!validText(name,2,120)||!validText(email,5,190)||!emailValid.test(email)||!Number.isInteger(stars)||stars<1||stars>5||!validText(comment,5,2000))
   return res.status(400).json({message:'Vui lòng nhập tên, email, đánh giá từ 1–5 sao và góp ý ít nhất 5 ký tự.'});
  const publiclyConsented=req.body?.public_consent===true;
  if(publiclyConsented){
   await ensurePublicationSchema();
   const connection=await db.getConnection();
   try{
    await connection.beginTransaction();
    const [saved]=await connection.query('INSERT INTO yd_contact_feedback (user_id,full_name,email,stars,comment) VALUES (?,?,?,?,?)',[req.user?.id||null,name,email,stars,comment]);
    await connection.query('INSERT INTO yd_contact_feedback_publications (feedback_id,status) VALUES (?,?)',[saved.insertId,'pending']);
    await connection.commit();
   }catch(error){await connection.rollback();throw error;}finally{connection.release();}
  }else{
   await db.query('INSERT INTO yd_contact_feedback (user_id,full_name,email,stars,comment) VALUES (?,?,?,?,?)',[req.user?.id||null,name,email,stars,comment]);
  }
  res.status(201).json({message:publiclyConsented?'Cảm ơn bạn! Đánh giá đã được gửi và sẽ hiển thị sau khi Admin duyệt.':'Cảm ơn bạn! Góp ý đã được gửi riêng tới quản trị viên.'});
 }));
 // Public API exposes only consented AND approved fields: never email, phone or user ID.
 router.get('/public/feedback',rateGuard('published-feedback',120,60*1000),wrap(async(req,res)=>{
  await ensurePublicationSchema();
  const limit=Math.min(24,Math.max(1,Number.parseInt(req.query.limit,10)||4));
  const offset=Math.min(2000,Math.max(0,Number.parseInt(req.query.offset,10)||0));
  const [[summary]]=await db.query(`SELECT COUNT(*) AS total, ROUND(AVG(f.stars),1) AS average
    FROM yd_contact_feedback_publications p
    JOIN yd_contact_feedback f ON f.id=p.feedback_id WHERE p.status='published'`);
  const [rows]=await db.query(`SELECT f.id,f.full_name,f.stars,f.comment,f.created_at
    FROM yd_contact_feedback_publications p
    JOIN yd_contact_feedback f ON f.id=p.feedback_id WHERE p.status='published'
    ORDER BY p.reviewed_at DESC,f.id DESC LIMIT ? OFFSET ?`,[limit,offset]);
  res.set('Cache-Control','no-store');
  res.json({total:Number(summary.total)||0,average:summary.average===null?null:Number(summary.average),data:rows});
 }));
 router.get('/admin/summary',...admin,wrap(async(_req,res)=>{
  const [[unread]]=await db.query("SELECT COUNT(*) total FROM yd_contact_threads WHERE status='unread'");
  res.json({unread:Number(unread.total)});
 }));
 router.get('/admin/threads',...admin,wrap(async(req,res)=>{
  const status=String(req.query.status||'all');
  if(!['all','unread','replied','closed'].includes(status))return res.status(400).json({message:'Bộ lọc không hợp lệ.'});
  const search=clean(req.query.search||'',80);const term=`%${search}%`;
  const where=["(?='all' OR t.status=?)",'(t.full_name LIKE ? OR t.email LIKE ? OR t.subject LIKE ?)'];
  const params=[status,status,term,term,term];
  const [rows]=await db.query(`SELECT t.id,
    COALESCE(NULLIF(TRIM(u.full_name), ''),NULLIF(TRIM(u.username), ''),t.full_name) AS full_name,
    t.email,t.phone,t.subject,t.status,t.created_at,t.updated_at,
    (SELECT m.message FROM yd_contact_messages m WHERE m.thread_id=t.id AND m.sender='user' ORDER BY m.id DESC LIMIT 1) last_message
    FROM yd_contact_threads t LEFT JOIN users u ON u.id=t.user_id
    WHERE ${where.join(' AND ')} ORDER BY t.updated_at DESC,t.id DESC LIMIT 200`,params);
  res.json({data:rows});
 }));
 router.get('/admin/threads/:id',...admin,wrap(async(req,res)=>{
  const id=safeId(req.params.id);if(!id)return res.status(400).json({message:'ID không hợp lệ.'});
  const [rows]=await db.query(`SELECT t.id,
   COALESCE(NULLIF(TRIM(u.full_name), ''),NULLIF(TRIM(u.username), ''),t.full_name) AS full_name,
   t.email,t.phone,t.subject,t.status,t.created_at,t.updated_at
   FROM yd_contact_threads t LEFT JOIN users u ON u.id=t.user_id WHERE t.id=?`,[id]);
  if(!rows.length)return res.status(404).json({message:'Không tìm thấy hội thoại.'});
  const [messages]=await db.query('SELECT id,sender,message,created_at FROM yd_contact_messages WHERE thread_id=? ORDER BY id ASC LIMIT 250',[id]);
  res.json({data:{...rows[0],messages}});
 }));
 router.post('/admin/threads/:id/reply',...admin,wrap(async(req,res)=>{
  const id=safeId(req.params.id),msg=clean(req.body?.message,2000);
  if(!id||!validText(msg,2,2000))return res.status(400).json({message:'Nội dung phản hồi cần từ 2 đến 2000 ký tự.'});
  const [exists]=await db.query('SELECT id FROM yd_contact_threads WHERE id=? LIMIT 1',[id]);
  if(!exists.length)return res.status(404).json({message:'Không tìm thấy hội thoại.'});
  await db.query('INSERT INTO yd_contact_messages (thread_id,sender,message) VALUES (?,?,?)',[id,'admin',msg]);
  await db.query("UPDATE yd_contact_threads SET status='replied',updated_at=NOW() WHERE id=?",[id]);
  res.status(201).json({message:'Đã gửi phản hồi của quản trị viên.'});
 }));
 router.patch('/admin/threads/:id/status',...admin,wrap(async(req,res)=>{
  const id=safeId(req.params.id),status=req.body?.status;
  if(!id||!['unread','replied','closed'].includes(status))return res.status(400).json({message:'Trạng thái không hợp lệ.'});
  await db.query('UPDATE yd_contact_threads SET status=? WHERE id=?',[status,id]);res.json({message:'Đã cập nhật trạng thái.'});
 }));
 router.get('/admin/feedback',...admin,wrap(async(_req,res)=>{
  await ensurePublicationSchema();
  const [rows]=await db.query(`SELECT f.id,f.full_name,f.email,f.stars,f.comment,f.created_at,
    p.status AS publication_status, p.consented_at, p.reviewed_at
    FROM yd_contact_feedback f
    LEFT JOIN yd_contact_feedback_publications p ON p.feedback_id=f.id
    ORDER BY f.id DESC LIMIT 200`);
  res.json({data:rows});
 }));
 // Only the real Admin can make opt-in reviews public or hide them again.
 router.patch('/admin/feedback/:id/publication',...admin,wrap(async(req,res)=>{
  const id=safeId(req.params.id),status=req.body?.status;
  if(!id||!['published','hidden'].includes(status))
   return res.status(400).json({message:'Yêu cầu duyệt đánh giá không hợp lệ.'});
  await ensurePublicationSchema();
  const [result]=await db.query(`UPDATE yd_contact_feedback_publications
    SET status=?,reviewed_at=NOW() WHERE feedback_id=?`,[status,id]);
  if(!result.affectedRows)return res.status(404).json({message:'Đánh giá không tồn tại hoặc người gửi chưa đồng ý công khai.'});
  res.json({message:status==='published'?'Đã duyệt hiển thị trên Trang chủ.':'Đã ẩn đánh giá khỏi Trang chủ.'});
 }));
 router.use((err,_req,res,_next)=>{console.error('[YummyDay Contact]',err);res.status(500).json({message:'Hệ thống liên hệ tạm thời gặp lỗi. Vui lòng thử lại.'});});
 return router;
};
