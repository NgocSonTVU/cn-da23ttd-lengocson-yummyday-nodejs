 'use strict';
/** YummyDay V67: four admin-chosen recipes for home display. */
function createStore(db) {
  const ready = db.query(`CREATE TABLE IF NOT EXISTS yummyday_home_today (
    position TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    recipe_id INT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_today_recipe (recipe_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  ready.catch(err => console.error('[YummyDay featured] Không tạo được bảng:',err.message));
  async function ids() {
    await ready;
    const [rows]=await db.query('SELECT position, recipe_id FROM yummyday_home_today ORDER BY position ASC');
    return rows.map(r=>Number(r.recipe_id));
  }
  return {ready,ids};
}
function register(app, db, requireAuth, requireAdmin, store) {
  app.get('/api/admin/home-today',requireAuth,requireAdmin,async(req,res)=>{
    try {
      const [rows]=await db.query('SELECT id,title,image_url FROM recipes ORDER BY title ASC');
      res.json({data:rows, selected:await store.ids()});
    } catch(err) {console.error('[YummyDay featured list]',err);res.status(500).json({message:'Không tải được danh sách món hôm nay.'});}
  });
  app.put('/api/admin/home-today',requireAuth,requireAdmin,async(req,res)=>{
    const ids=req.body?.recipe_ids;
    if(!Array.isArray(ids)||ids.length!==4||ids.some(x=>!Number.isSafeInteger(x)||x<=0)||new Set(ids).size!==4) {
      return res.status(400).json({message:'Vui lòng chọn đúng 4 món khác nhau.'});
    }
    let conn;
    try {
      await store.ready;
      const placeholders=ids.map(()=>'?').join(',');
      const [valid]=await db.query(`SELECT id FROM recipes WHERE id IN (${placeholders})`,ids);
      if(valid.length!==4) return res.status(400).json({message:'Có món không tồn tại hoặc đã bị xóa. Vui lòng tải lại danh sách.'});
      conn=await db.getConnection();
      await conn.beginTransaction();
      await conn.query('DELETE FROM yummyday_home_today');
      for(let i=0;i<4;i++) await conn.query('INSERT INTO yummyday_home_today (position,recipe_id) VALUES (?,?)',[i+1,ids[i]]);
      await conn.commit();
      res.json({message:'Đã cập nhật 4 món ngon hôm nay.',selected:ids});
    }catch(err){if(conn)await conn.rollback().catch(()=>{});console.error('[YummyDay featured save]',err);res.status(500).json({message:'Không lưu được món ngon hôm nay. Kiểm tra kết nối MySQL.'});}
    finally{if(conn)conn.release();}
  });
}
module.exports={createStore,register};
