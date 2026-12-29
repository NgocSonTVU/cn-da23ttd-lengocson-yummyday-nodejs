'use strict';
const path=require('path'),fs=require('fs'),crypto=require('crypto');
const {sanitizeImage,MAX_BYTES}=require('./yummyday-image-sanitizer-v53');
const goodId=value=>{const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:0;};
function publicName(raw){
  const name=String(raw||'').trim().replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').slice(0,70);
  if(!name||/[^\s@]+@[^\s@]+\.[^\s@]+/.test(name)||/(?:\+?84|0)\d{8,10}/.test(name.replace(/[\s.()-]/g,''))||/^\d+$/.test(name))return 'Thành viên YummyDay';
  return name;
}
function register(app,{db,requireAuth,requireAdmin,ydCms,uploadsDir,multer}){
 const imageDir=path.join(uploadsDir,'review-photos-v53');let schemaPromise=null;
 function ensureSchema(){
   if(!schemaPromise)schemaPromise=(async()=>{
     await db.query(`CREATE TABLE IF NOT EXISTS yummyday_cooked_recipes_v53 (
       user_id INT NOT NULL,recipe_id INT NOT NULL,cooked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY(user_id,recipe_id),INDEX idx_cooked_at(cooked_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
     await db.query(`CREATE TABLE IF NOT EXISTS yummyday_review_photos_v53 (
       id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,review_id INT NOT NULL,
       file_name VARCHAR(90) NOT NULL UNIQUE,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
       INDEX idx_review_photos(review_id,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
   })().catch(err=>{schemaPromise=null;throw err;});
   return schemaPromise;
 }
 const fail=(res,err)=>{
   console.error('[YummyDay review/photos]',err);
   if(res.headersSent)return;
   const code=String(err?.code||'');
   const message=['EACCES','EPERM','ENOSPC','EROFS'].includes(code)
     ? 'Không lưu được ảnh vào thư mục uploads trên máy chủ. Vui lòng liên hệ quản trị viên.'
     : code.startsWith('ER_')||code.startsWith('ECONN')
       ? 'Không kết nối hoặc ghi được dữ liệu đánh giá. Vui lòng thử lại sau.'
       : 'Máy chủ chưa xử lý được ảnh/đánh giá. Vui lòng thử lại.';
   res.status(500).json({message});
 };
 const photoUrl=file=>/^[a-f0-9]{32}\.(?:jpg|png)$/.test(String(file||''))?'/uploads/review-photos-v53/'+file:null;
 const photo=r=>({id:Number(r.id),url:photoUrl(r.file_name),created_at:r.created_at});
 async function visibleRecipe(id){
   const [rows]=await db.query('SELECT id,title,image_url FROM recipes WHERE id=? LIMIT 1',[id]);
   if(!rows.length)return null;
   if(!ydCms?.visible)return rows[0];
   return (await ydCms.visible('recipe',rows)).length?rows[0]:null;
 }
 async function photosFor(ids){
   const map=new Map();if(!ids.length)return map;
   const [rows]=await db.query(`SELECT id,review_id,file_name,created_at FROM yummyday_review_photos_v53
       WHERE review_id IN (?) ORDER BY id ASC`,[ids]);
   for(const r of rows){const p=photo(r);if(!p.url)continue;const list=map.get(Number(r.review_id))||[];list.push(p);map.set(Number(r.review_id),list);}
   return map;
 }
 // This public route is registered before the legacy equivalent; it preserves the old contract.
 app.get('/api/recipes/:id/reviews',async(req,res)=>{
   const id=goodId(req.params.id);if(!id)return res.status(400).json({message:'ID món không hợp lệ.'});
   try{await ensureSchema();if(!(await visibleRecipe(id)))return res.status(404).json({message:'Không tìm thấy công thức.'});
     const [rows]=await db.query(`SELECT v.id,v.rating,v.comment,v.created_at,u.full_name FROM reviews v
       JOIN users u ON u.id=v.user_id WHERE v.recipe_id=? ORDER BY v.id DESC LIMIT 100`,[id]);
     const photos=await photosFor(rows.map(r=>r.id));
     res.set('Cache-Control','no-store');
     res.json({data:rows.map(r=>({id:Number(r.id),rating:Number(r.rating),comment:r.comment,created_at:r.created_at,
       username:publicName(r.full_name),photos:photos.get(Number(r.id))||[]}))});
   }catch(err){fail(res,err);}
 });
 app.post('/api/recipes/:id/reviews',requireAuth,async(req,res)=>{
   const id=goodId(req.params.id),rating=Number(req.body?.rating),comment=String(req.body?.comment??'').trim();
   if(!id||!Number.isInteger(rating)||rating<1||rating>5||comment.length>2000)
     return res.status(400).json({message:'Số sao từ 1 đến 5, bình luận tối đa 2000 ký tự.'});
   try{if(!(await visibleRecipe(id)))return res.status(404).json({message:'Không tìm thấy công thức.'});
     await db.query(`INSERT INTO reviews (user_id,recipe_id,rating,comment) VALUES (?,?,?,?)
       ON DUPLICATE KEY UPDATE rating=VALUES(rating),comment=VALUES(comment),created_at=CURRENT_TIMESTAMP`,
       [req.user.id,id,rating,comment||null]);
     res.json({message:'Đã lưu đánh giá của bạn.'});
   }catch(err){fail(res,err);}
 });
 app.get('/api/me/cooking-shelf',requireAuth,async(req,res)=>{
   try{await ensureSchema();
     const [cooked]=await db.query(`SELECT c.recipe_id,c.cooked_at,r.title,r.image_url,
       v.id AS review_id,v.rating FROM yummyday_cooked_recipes_v53 c JOIN recipes r ON r.id=c.recipe_id
       LEFT JOIN reviews v ON v.user_id=c.user_id AND v.recipe_id=c.recipe_id
       WHERE c.user_id=? ORDER BY c.cooked_at DESC LIMIT 24`,[req.user.id]);
     const [recent]=await db.query(`SELECT rv.recipe_id,MAX(rv.viewed_at) AS viewed_at,r.title,r.image_url,
       MAX(v.id) AS review_id FROM recipe_views rv JOIN recipes r ON r.id=rv.recipe_id
       LEFT JOIN reviews v ON v.user_id=rv.user_id AND v.recipe_id=rv.recipe_id
       WHERE rv.user_id=? GROUP BY rv.recipe_id,r.title,r.image_url ORDER BY viewed_at DESC LIMIT 20`,[req.user.id]);
     res.json({cooked:ydCms?.visible?await ydCms.visible('recipe',cooked,'recipe_id'):cooked,
       recent:ydCms?.visible?await ydCms.visible('recipe',recent,'recipe_id'):recent});
   }catch(err){fail(res,err);}
 });
 app.put('/api/me/cooked/:recipeId',requireAuth,async(req,res)=>{
   const id=goodId(req.params.recipeId);if(!id)return res.status(400).json({message:'ID món không hợp lệ.'});
   try{await ensureSchema();if(!(await visibleRecipe(id)))return res.status(404).json({message:'Không tìm thấy công thức.'});
     await db.query(`INSERT INTO yummyday_cooked_recipes_v53 (user_id,recipe_id) VALUES (?,?)
       ON DUPLICATE KEY UPDATE cooked_at=CURRENT_TIMESTAMP`,[req.user.id,id]);
     res.json({cooked:true,message:'Đã lưu món vào danh sách Đã nấu.'});
   }catch(err){fail(res,err);}
 });
 app.delete('/api/me/cooked/:recipeId',requireAuth,async(req,res)=>{
   const id=goodId(req.params.recipeId);if(!id)return res.status(400).json({message:'ID món không hợp lệ.'});
   try{await ensureSchema();await db.query('DELETE FROM yummyday_cooked_recipes_v53 WHERE user_id=? AND recipe_id=?',[req.user.id,id]);
     res.json({cooked:false,message:'Đã bỏ dấu Đã nấu.'});
   }catch(err){fail(res,err);}
 });
 app.get('/api/me/recipe-review/:recipeId',requireAuth,async(req,res)=>{
   const id=goodId(req.params.recipeId);if(!id)return res.status(400).json({message:'ID món không hợp lệ.'});
   try{await ensureSchema();const [rows]=await db.query('SELECT id,rating,comment FROM reviews WHERE user_id=? AND recipe_id=? LIMIT 1',[req.user.id,id]);
     const item=rows[0]||null,pics=await photosFor(item?[item.id]:[]);
     res.set('Cache-Control','no-store');
     res.json({data:item?{...item,photos:pics.get(Number(item.id))||[]}:null});
   }catch(err){fail(res,err);}
 });
 // Public gallery: no authentication, so even visitors can see finished-dish photos.
 app.get('/api/community/review-photos',async(req,res)=>{
   try{await ensureSchema();
     const [rows]=await db.query(`SELECT p.id,p.file_name,p.created_at,v.recipe_id,v.rating,
       r.title AS recipe_title,u.full_name FROM yummyday_review_photos_v53 p
       JOIN reviews v ON v.id=p.review_id JOIN recipes r ON r.id=v.recipe_id
       JOIN users u ON u.id=v.user_id ORDER BY p.created_at DESC,p.id DESC LIMIT 60`);
     const visible=ydCms?.visible?await ydCms.visible('recipe',rows,'recipe_id'):rows;
     res.set('Cache-Control','no-store'); // Hiển thị ảnh cộng đồng ngay khi người dùng đăng ảnh.
     res.json({data:visible.filter(x=>photoUrl(x.file_name)).slice(0,18).map(x=>({
       id:Number(x.id),recipe_id:Number(x.recipe_id),recipe_title:x.recipe_title,rating:Number(x.rating),
       display_name:publicName(x.full_name),photo_url:photoUrl(x.file_name),created_at:x.created_at
     }))});
   }catch(err){fail(res,err);}
 });
 const upload=multer({storage:multer.memoryStorage(),limits:{files:3,fileSize:MAX_BYTES,fields:0,parts:3},
   fileFilter:(req,file,cb)=>{
     if(!['image/jpeg','image/png'].includes(file.mimetype)||!/\.(jpe?g|png)$/i.test(file.originalname))
       return cb(new Error('Chỉ nhận ảnh JPG/PNG, tối đa 3 MB mỗi ảnh.'));
     cb(null,true);
   }}).array('photos',3);
 const limits=new Map();
 function photoLimit(req,res,next){
   const key=String(req.user.id),now=Date.now();
   if(limits.size>5000)for(const [k,v] of limits)if(now-v.at>3600000)limits.delete(k);
   const entry=limits.get(key);
   if(entry&&now-entry.at<3600000&&entry.count>=15)return res.status(429).json({message:'Bạn đã tải nhiều ảnh trong một giờ. Hãy thử lại sau.'});
   next();
 }
 // V54: Save rating/comment and finished-dish photos in ONE transaction.
 // A failed photo upload never leaves behind a silently saved text-only review.
 const reviewUpload=multer({storage:multer.memoryStorage(),
   limits:{files:3,fileSize:MAX_BYTES,fields:2,parts:5},
   fileFilter:(req,file,cb)=>{
     if(!['image/jpeg','image/png'].includes(file.mimetype)||!/\.(jpe?g|png)$/i.test(file.originalname))
       return cb(new Error('Chỉ nhận ảnh JPG/PNG, mỗi ảnh tối đa 3 MB.'));
     cb(null,true);
   }}).array('photos',3);
 function uploadErrorMessage(err){
   if(!err)return '';
   if(err.code==='LIMIT_FILE_SIZE')return 'Ảnh vượt quá 3 MB. Hãy giảm dung lượng ảnh rồi thử lại.';
   if(['LIMIT_FILE_COUNT','LIMIT_UNEXPECTED_FILE','LIMIT_PART_COUNT'].includes(err.code))
     return 'Mỗi đánh giá chỉ tải tối đa 3 ảnh JPG/PNG.';
   return err.message||'Không đọc được ảnh tải lên.';
 }
 app.post('/api/recipes/:recipeId/review-with-photos',requireAuth,(req,res)=>{
   reviewUpload(req,res,async error=>{
     if(error)return res.status(400).json({message:uploadErrorMessage(error)});
     const recipeId=goodId(req.params.recipeId);
     const rating=Number(req.body?.rating),comment=String(req.body?.comment??'').trim();
     if(!recipeId||!Number.isInteger(rating)||rating<1||rating>5||comment.length>2000)
       return res.status(400).json({message:'Số sao từ 1 đến 5 và bình luận tối đa 2000 ký tự.'});
     let images;
     try{images=(req.files||[]).map(file=>sanitizeImage(file.buffer,file.mimetype));}
     catch(err){return res.status(400).json({message:err.message});}
     if(images.length){
       const key=String(req.user.id),entry=limits.get(key),now=Date.now();
       if(entry&&now-entry.at<3600000&&entry.count+images.length>15)
         return res.status(429).json({message:'Bạn đã tải nhiều ảnh trong một giờ. Vui lòng thử lại sau.'});
     }
     let conn,finished=false;const saved=[];
     try{
       await ensureSchema();
       if(!(await visibleRecipe(recipeId)))return res.status(404).json({message:'Không tìm thấy công thức.'});
       if(images.length)await fs.promises.mkdir(imageDir,{recursive:true});
       conn=await db.getConnection();await conn.beginTransaction();
       await conn.query(`INSERT INTO reviews (user_id,recipe_id,rating,comment) VALUES (?,?,?,?)
         ON DUPLICATE KEY UPDATE rating=VALUES(rating),comment=VALUES(comment),created_at=CURRENT_TIMESTAMP`,
         [req.user.id,recipeId,rating,comment||null]);
       const [rows]=await conn.query('SELECT id FROM reviews WHERE recipe_id=? AND user_id=? LIMIT 1 FOR UPDATE',
         [recipeId,req.user.id]);
       if(!rows.length)throw new Error('Không tìm được đánh giá vừa lưu.');
       const reviewId=Number(rows[0].id);
       const [counts]=await conn.query('SELECT COUNT(*) AS n FROM yummyday_review_photos_v53 WHERE review_id=?',[reviewId]);
       if(Number(counts[0].n)+images.length>3){await conn.rollback();finished=true;
         return res.status(400).json({message:'Đánh giá chỉ được tối đa 3 ảnh. Hãy xóa ảnh cũ trước khi đăng ảnh mới.'});}
       for(const img of images){
         const filename=crypto.randomBytes(16).toString('hex')+'.'+img.extension;
         const destination=path.join(imageDir,filename);
         await fs.promises.writeFile(destination,img.data,{flag:'wx'});saved.push(destination);
         await conn.query('INSERT INTO yummyday_review_photos_v53 (review_id,file_name) VALUES (?,?)',[reviewId,filename]);
       }
       await conn.commit();finished=true;
       if(images.length){const key=String(req.user.id),now=Date.now(),prev=limits.get(key);
         limits.set(key,{at:prev&&now-prev.at<3600000?prev.at:now,
           count:(prev&&now-prev.at<3600000?prev.count:0)+images.length});}
       res.status(201).json({message:'Đã đăng đánh giá công khai thành công.',photos_saved:images.length});
     }catch(err){
       if(conn&&!finished)await conn.rollback().catch(()=>{});
       await Promise.all(saved.map(file=>fs.promises.unlink(file).catch(()=>{})));
       fail(res,err);
     }finally{if(conn)conn.release();}
   });
 });
 app.post('/api/recipes/:recipeId/review-photos',requireAuth,photoLimit,(req,res)=>{
   upload(req,res,async error=>{
     if(error)return res.status(400).json({message:uploadErrorMessage(error)});
     const recipeId=goodId(req.params.recipeId);
     if(!recipeId||!req.files?.length)return res.status(400).json({message:'Chọn từ 1 đến 3 ảnh hợp lệ.'});
     let images;try{images=req.files.map(f=>sanitizeImage(f.buffer,f.mimetype));}
     catch(err){return res.status(400).json({message:err.message});}
     let conn,finished=false;const saved=[];
     try{
       await ensureSchema();await fs.promises.mkdir(imageDir,{recursive:true});
       conn=await db.getConnection();await conn.beginTransaction();
       const [reviews]=await conn.query('SELECT id FROM reviews WHERE recipe_id=? AND user_id=? LIMIT 1 FOR UPDATE',[recipeId,req.user.id]);
       if(!reviews.length){await conn.rollback();finished=true;return res.status(403).json({message:'Bạn cần gửi đánh giá trước khi thêm ảnh.'});}
       const reviewId=Number(reviews[0].id);
       const [counts]=await conn.query('SELECT COUNT(*) AS n FROM yummyday_review_photos_v53 WHERE review_id=?',[reviewId]);
       if(Number(counts[0].n)+images.length>3){await conn.rollback();finished=true;return res.status(400).json({message:'Mỗi đánh giá có tối đa 3 ảnh. Xóa ảnh cũ nếu muốn thay.'});}
       for(const image of images){
         const filename=crypto.randomBytes(16).toString('hex')+'.'+image.extension,filePath=path.join(imageDir,filename);
         await fs.promises.writeFile(filePath,image.data,{flag:'wx'});saved.push(filePath);
         await conn.query('INSERT INTO yummyday_review_photos_v53 (review_id,file_name) VALUES (?,?)',[reviewId,filename]);
       }
       await conn.commit();finished=true;
       const key=String(req.user.id),now=Date.now(),previous=limits.get(key);
       limits.set(key,{at:previous&&now-previous.at<3600000?previous.at:now,
         count:(previous&&now-previous.at<3600000?previous.count:0)+images.length});
       res.status(201).json({message:'Ảnh thành phẩm đã được đăng công khai để mọi người xem.',photos_saved:images.length});
     }catch(err){if(conn&&!finished)await conn.rollback().catch(()=>{});
       await Promise.all(saved.map(f=>fs.promises.unlink(f).catch(()=>{})));fail(res,err);
     }finally{if(conn)conn.release();}
   });
 });
 async function deletePhoto(res,photoId,actorId,isAdmin){
   try{await ensureSchema();const params=isAdmin?[photoId]:[photoId,actorId];
     const [rows]=await db.query(`SELECT p.id,p.file_name FROM yummyday_review_photos_v53 p
       JOIN reviews v ON v.id=p.review_id WHERE p.id=?${isAdmin?'':' AND v.user_id=?'} LIMIT 1`,params);
     if(!rows.length)return res.status(404).json({message:'Không tìm thấy ảnh hoặc bạn không có quyền xóa.'});
     await db.query('DELETE FROM yummyday_review_photos_v53 WHERE id=?',[photoId]);
     if(photoUrl(rows[0].file_name))await fs.promises.unlink(path.join(imageDir,rows[0].file_name))
       .catch(err=>{if(err.code!=='ENOENT')console.warn('V53 photo cleanup',err.message);});
     res.json({message:'Đã xóa ảnh đánh giá.'});
   }catch(err){fail(res,err);}
 }
 app.delete('/api/reviews/photos/:photoId',requireAuth,(req,res)=>{
   const id=goodId(req.params.photoId);if(!id)return res.status(400).json({message:'ID ảnh không hợp lệ.'});
   return deletePhoto(res,id,req.user.id,false);
 });
 app.delete('/api/admin/reviews/photos/:photoId',requireAuth,requireAdmin,(req,res)=>{
   const id=goodId(req.params.photoId);if(!id)return res.status(400).json({message:'ID ảnh không hợp lệ.'});
   return deletePhoto(res,id,req.user.id,true);
 });
}
module.exports={register,publicName,goodId};
