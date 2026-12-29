'use strict';
/**
 * YummyDay Admin CMS: banner, gioi thieu, cau hinh & trang thai an/hien.
 * Su dung bang rieng, KHONG sua/xoa schema users/recipes/ingredients cu.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');

const DEFAULT_BANNERS = [
  ['hero-original','Ảnh bìa YummyDay ban đầu','/images/yummyday-hero-tuoi-moi.jpg','home-hero',1],
  ['hero-family','Mâm cơm gia đình Việt','/images/hero-01-com-gia-dinh.webp','home-hero',2],
  ['hero-kitchen','Góc bếp ấm cúng','/images/hero-02-quay-bep-am-cung.webp','home-hero',3],
  ['hero-dinner','Bữa ăn ngon','/images/hero-03-ban-tiec-thinh-soan.webp','home-hero',4],
  ['hero-fresh','Rau củ tươi mới','/images/hero-04-rau-cu-trai-cay.webp','home-hero',5]
];
const PLACEMENTS = new Set(['home-hero','home-secondary','recipes','tools','contact','about','home-cover','veg-cover','tools-cover','about-cover','about-story','contact-cover']);
const TYPES = new Set(['recipe','ingredient']);
const CONTENT_KEYS = new Set(['about_title','about_subtitle','about_body','site_tagline','contact_email','footer_note','home_title_first','home_title_second','home_description','recipes_title','recipes_description','tools_title','tools_description','contact_title','contact_description']);
const DEFAULT_CONTENT = {
  about_title: 'YummyDay – Nấu ngon mỗi ngày',
  about_subtitle: 'Từ nguyên liệu quen thuộc đến bữa ăn ngon',
  about_body: 'YummyDay là website hỗ trợ tìm kiếm, đánh giá và gợi ý công thức nấu ăn theo nguyên liệu hiện có.\n\nNgười dùng có thể chọn nguyên liệu trong bếp, xem mức độ phù hợp và nguyên liệu còn thiếu của mỗi công thức. Hệ thống còn cung cấp hướng dẫn chế biến, lựa chọn dụng cụ, đánh giá món ăn, lưu món yêu thích và lịch sử xem.\n\nYummyDay hướng tới trải nghiệm nấu ăn gần gũi, dễ sử dụng và hữu ích trong đời sống hàng ngày.',
  site_tagline: 'Từ nguyên liệu quen thuộc đến bữa ăn ngon',
  contact_email: '',
  footer_note: 'Know · Love · Share'
};
function normalizedImage(url) {
  const value = String(url || '').trim();
  if (/^\/(?:uploads|images)\/[a-zA-Z0-9._/-]+$/.test(value) && !value.includes('..')) return value;
  if (/^https:\/\/[a-zA-Z0-9.-]+(?:\:[0-9]+)?(?:\/[^\s<>"']*)?$/.test(value) && value.length <= 500) return value;
  return '';
}
function verifyImage(file) {
  if (!file) return false;
  try {
    const b = fs.readFileSync(file.path).subarray(0, 8);
    return b[0] === 255 && b[1] === 216 && b[2] === 255 || b.equals(Buffer.from([137,80,78,71,13,10,26,10]));
  } catch (_) {return false;}
}
function registerAdminCms(app, {db, upload, requireAuth, requireAdmin, removeUploadedFile, uploadsDir}) {
  const ready = (async () => {
    await db.query(`CREATE TABLE IF NOT EXISTS yd_site_banners (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      seed_key VARCHAR(80) UNIQUE NULL,
      title VARCHAR(140) NOT NULL,
      image_url VARCHAR(500) NOT NULL,
      placement VARCHAR(40) NOT NULL DEFAULT 'home-hero',
      sort_order INT NOT NULL DEFAULT 0,
      is_visible TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_banners_visible (placement,is_visible,sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS yd_site_content (
      content_key VARCHAR(60) PRIMARY KEY,
      content_value TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS yd_entity_visibility (
      entity_type VARCHAR(20) NOT NULL,
      entity_id INT NOT NULL,
      is_visible TINYINT(1) NOT NULL DEFAULT 1,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (entity_type, entity_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [hasSeed]=await db.query('SELECT content_value FROM yd_site_content WHERE content_key=?',['banner_seeded_v17']);
    if(!hasSeed.length){
      for(const [seed,title,image,placement,order] of DEFAULT_BANNERS){
        await db.query('INSERT IGNORE INTO yd_site_banners (seed_key,title,image_url,placement,sort_order) VALUES (?,?,?,?,?)',
          [seed,title,image,placement,order]);
      }
      await db.query('INSERT INTO yd_site_content(content_key,content_value) VALUES (?,?)',['banner_seeded_v17','yes']);
    }
    for (const [key,value] of Object.entries(DEFAULT_CONTENT)) {
      await db.query('INSERT IGNORE INTO yd_site_content (content_key,content_value) VALUES (?,?)',[key,value]);
    }
    console.log('[YummyDay CMS] Da san sang bang banner/gioi thieu/cau hinh/an-hien.');
  })();
  ready.catch(e => console.error('[YummyDay CMS] Khong the khoi tao bang MySQL:',e.message));
  const guard = async (req,res,next) => {
    try {await ready;next();}
    catch(e) {res.status(503).json({message:'Không thể khởi tạo chức năng quản lý nội dung. Kiểm tra quyền CREATE TABLE của MySQL hoặc chạy file SQL trong gói cập nhật.'});}
  };
  async function visible(type, rows, key = 'id') {
    await ready;
    if (!Array.isArray(rows) || rows.length===0) return rows || [];
    const ids=rows.map(r=>Number(r[key])).filter(Number.isSafeInteger);
    if (!ids.length)return rows;
    const [hidden]=await db.query(`SELECT entity_id FROM yd_entity_visibility WHERE entity_type=? AND is_visible=0 AND entity_id IN (?)`,[type,ids]);
    const hiddenSet=new Set(hidden.map(r=>Number(r.entity_id)));
    return rows.filter(r=>!hiddenSet.has(Number(r[key])));
  }
  async function isVisible(type,id) {
    await ready;
    const [found]=await db.query('SELECT is_visible FROM yd_entity_visibility WHERE entity_type=? AND entity_id=?',[type,id]);
    return found.length===0 || !!Number(found[0].is_visible);
  }
  // Public read-only endpoints: no admin token required.
  app.get('/api/site/banners', guard, async(req,res)=>{
    const placement=String(req.query.placement || 'home-hero');
    if (!PLACEMENTS.has(placement)) return res.status(400).json({message:'Vị trí banner không hợp lệ.'});
    try { const [rows]=await db.query('SELECT id,title,image_url,placement,sort_order FROM yd_site_banners WHERE is_visible=1 AND placement=? ORDER BY sort_order,id',[placement]);res.json({data:rows}); }
    catch(e){console.error(e);res.status(500).json({message:'Không tải được banner.'});}
  });
  app.get('/api/site/content',guard,async(_req,res)=>{
    try {const [rows]=await db.query('SELECT content_key,content_value FROM yd_site_content');res.json({data:Object.fromEntries(rows.map(r=>[r.content_key,r.content_value]))});}
    catch(e){console.error(e);res.status(500).json({message:'Không tải được nội dung giới thiệu.'});}
  });
  const router=express.Router();router.use(requireAuth,requireAdmin,guard);
  router.get('/banners',async(_req,res)=>{
    try {const [rows]=await db.query('SELECT * FROM yd_site_banners ORDER BY placement,sort_order,id');res.json({data:rows});}
    catch(e){console.error(e);res.status(500).json({message:'Không tải được danh sách banner.'});}
  });
  function parseBanner(req) {
    const title=String(req.body.title||'').trim();
    const placement=String(req.body.placement||'home-hero');
    const sortOrder=Number(req.body.sort_order||0);
    const image=req.file?`/uploads/${req.file.filename}`:normalizedImage(req.body.image_url);
    if(!title || title.length>140 || !PLACEMENTS.has(placement) || !Number.isSafeInteger(sortOrder) || sortOrder<0 || sortOrder>9999 || !image) return null;
    if(req.file && !verifyImage(req.file)) return null;
    return {title,placement,sortOrder,image};
  }
  function clear(file){if(file)removeUploadedFile(file);}
  router.post('/banners',upload.single('bannerImage'),async(req,res)=>{
    const v=parseBanner(req);if(!v){clear(req.file);return res.status(400).json({message:'Kiểm tra tên, vị trí, thứ tự và ảnh JPG/PNG hoặc URL ảnh hợp lệ.'});}
    try {const [result]=await db.query('INSERT INTO yd_site_banners(title,image_url,placement,sort_order) VALUES (?,?,?,?)',[v.title,v.image,v.placement,v.sortOrder]);res.status(201).json({id:result.insertId,message:'Đã thêm banner.'});}
    catch(e){clear(req.file);console.error(e);res.status(500).json({message:'Không lưu được banner.'});}
  });
  router.put('/banners/:id',upload.single('bannerImage'),async(req,res)=>{
    const id=Number(req.params.id),v=parseBanner(req);
    if(!Number.isSafeInteger(id)||id<1||!v){clear(req.file);return res.status(400).json({message:'Dữ liệu banner không hợp lệ.'});}
    try {const [row]=await db.query('SELECT image_url FROM yd_site_banners WHERE id=?',[id]);if(!row.length){clear(req.file);return res.status(404).json({message:'Không tìm thấy banner.'});}
      const [result]=await db.query('UPDATE yd_site_banners SET title=?,image_url=?,placement=?,sort_order=? WHERE id=?',[v.title,v.image,v.placement,v.sortOrder,id]);
      if(!result.affectedRows){clear(req.file);return res.status(404).json({message:'Không tìm thấy banner.'});}
      res.json({message:'Đã cập nhật banner.'});
    }catch(e){clear(req.file);console.error(e);res.status(500).json({message:'Không cập nhật được banner.'});}
  });
  router.patch('/banners/:id/visibility',express.json(),async(req,res)=>{
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<1||typeof req.body.is_visible!=='boolean')return res.status(400).json({message:'Trạng thái không hợp lệ.'});
    try {const [result]=await db.query('UPDATE yd_site_banners SET is_visible=? WHERE id=?',[req.body.is_visible?1:0,id]);
      if(!result.affectedRows)return res.status(404).json({message:'Không tìm thấy banner.'});res.json({message:'Đã cập nhật trạng thái.'});}
    catch(e){console.error(e);res.status(500).json({message:'Không cập nhật được trạng thái.'});}
  });
  router.delete('/banners/:id',async(req,res)=>{
    const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({message:'ID không hợp lệ.'});
    try {const [result]=await db.query('DELETE FROM yd_site_banners WHERE id=?',[id]);if(!result.affectedRows)return res.status(404).json({message:'Banner không tồn tại.'});res.json({message:'Đã xóa banner.'});}
    catch(e){console.error(e);res.status(500).json({message:'Không xóa được banner.'});}
  });
  router.get('/visibility/:type',async(req,res)=>{
    const type=req.params.type;if(!TYPES.has(type))return res.status(400).json({message:'Loại dữ liệu không hợp lệ.'});
    try{const [rows]=await db.query('SELECT entity_id,is_visible FROM yd_entity_visibility WHERE entity_type=?',[type]);res.json({data:rows});}
    catch(e){console.error(e);res.status(500).json({message:'Không tải được trạng thái.'});}
  });
  router.patch('/visibility/:type/:id',async(req,res)=>{
    const type=req.params.type,id=Number(req.params.id),value=req.body.is_visible;
    if(!TYPES.has(type)||!Number.isSafeInteger(id)||id<1||typeof value!=='boolean')return res.status(400).json({message:'Dữ liệu không hợp lệ.'});
    const table=type==='recipe'?'recipes':'ingredients';
    try {const [exists]=await db.query(`SELECT id FROM ${table} WHERE id=?`,[id]);if(!exists.length)return res.status(404).json({message:'Bản ghi không tồn tại.'});
      await db.query('INSERT INTO yd_entity_visibility(entity_type,entity_id,is_visible) VALUES (?,?,?) ON DUPLICATE KEY UPDATE is_visible=VALUES(is_visible)',[type,id,value?1:0]);
      res.json({message:value?'Đã hiển thị trên website.':'Đã ẩn khỏi danh sách công khai.'});
    }catch(e){console.error(e);res.status(500).json({message:'Không cập nhật được trạng thái.'});}
  });
  router.get('/content',async(_req,res)=>{
    try{const [rows]=await db.query('SELECT content_key,content_value FROM yd_site_content');res.json({data:Object.fromEntries(rows.map(r=>[r.content_key,r.content_value]))});}
    catch(e){console.error(e);res.status(500).json({message:'Không tải được nội dung.'});}
  });
  router.put('/content',async(req,res)=>{
    const entries=Object.entries(req.body||{});if(!entries.length || entries.some(([key,v])=>!CONTENT_KEYS.has(key)||typeof v!=='string'||v.length> (key==='about_body'?8000:250)))return res.status(400).json({message:'Trường dữ liệu hoặc độ dài không hợp lệ.'});
    try{for(const [key,value] of entries)await db.query('INSERT INTO yd_site_content(content_key,content_value) VALUES (?,?) ON DUPLICATE KEY UPDATE content_value=VALUES(content_value)',[key,value.trim()]);res.json({message:'Đã lưu nội dung vào MySQL.'});}
    catch(e){console.error(e);res.status(500).json({message:'Không lưu được nội dung.'});}
  });
  app.use('/api/admin/cms',router);
  return {ready,visible,isVisible};
}
module.exports={registerAdminCms};
