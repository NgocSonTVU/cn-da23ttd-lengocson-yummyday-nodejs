'use strict';
/* YUMMYDAY_V60_PHAN_NHOM_BO_KHAC: only nine selectable groups. */
/* YummyDay Admin Pro: routes protected by existing JWT + requireAdmin. */
const GROUPS = [
  ['meat','Thịt & đồ sống'], ['seafood','Cá & hải sản'],
  ['vegetables','Rau củ'], ['beans','Nấm & các loại đậu'],
  ['spices','Gia vị & nước sốt'], ['staples','Bún, mì & đồ khô'],
  ['dairy','Trứng & sữa'], ['fruit','Trái cây'],
  ['liquids','Đồ uống & nước dùng']
];
const allowed = new Set(GROUPS.map(x=>x[0]));
module.exports = function registerAdminPro(app, db, requireAuth, requireAdmin) {
  async function ensureGroupTable() {
    await db.query(`CREATE TABLE IF NOT EXISTS yummyday_ingredient_groups (
      ingredient_id INT NOT NULL PRIMARY KEY,
      group_key VARCHAR(32) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  }
  async function tableExists(name){
    const [rows] = await db.query('SHOW TABLES LIKE ?', [name]);
    return rows.length > 0;
  }
  async function popularRecipes() {
    const hasViews = await tableExists('recipe_views');
    const hasFavorites = await tableExists('recipe_favorites');
    const hasReviews = await tableExists('reviews');
    const joinViews = hasViews ? 'LEFT JOIN (SELECT recipe_id, COUNT(*) views FROM recipe_views GROUP BY recipe_id) v ON v.recipe_id=r.id' : '';
    const joinFavorites = hasFavorites ? 'LEFT JOIN (SELECT recipe_id, COUNT(*) favorites FROM recipe_favorites GROUP BY recipe_id) f ON f.recipe_id=r.id' : '';
    const joinReviews = hasReviews ? 'LEFT JOIN (SELECT recipe_id, COUNT(*) reviews, ROUND(AVG(rating),2) avg_rating FROM reviews GROUP BY recipe_id) s ON s.recipe_id=r.id' : '';
    const [rows] = await db.query(`SELECT r.id, r.title, r.image_url,
      ${hasViews?'COALESCE(v.views,0)':'0'} AS views,
      ${hasFavorites?'COALESCE(f.favorites,0)':'0'} AS favorites,
      ${hasReviews?'COALESCE(s.reviews,0)':'0'} AS reviews,
      ${hasReviews?'COALESCE(s.avg_rating,0)':'0'} AS avg_rating
      FROM recipes r ${joinViews} ${joinFavorites} ${joinReviews} ORDER BY r.id ASC`);
    return rows.map(r=>({...r,views:Number(r.views)||0,favorites:Number(r.favorites)||0,reviews:Number(r.reviews)||0,avg_rating:Number(r.avg_rating)||0}));
  }
  const withAdmin = [requireAuth, requireAdmin];
  app.get('/api/admin/yd-pro/analytics', ...withAdmin, async(_req,res)=>{
    try {
      const recipes = await popularRecipes();
      const [counts] = await db.query(`SELECT
        (SELECT COUNT(*) FROM recipes) AS recipes,
        (SELECT COUNT(*) FROM ingredients) AS ingredients,
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM reviews) AS reviews`);
      return res.json({period:'Từ trước đến nay (lượt đã ghi nhận)', counts:counts[0], recipes});
    }catch(e){ console.error('YummyDay admin analytics:',e);res.status(500).json({message:'Không lấy được dữ liệu thống kê từ MySQL.'});}
  });
  // V63: count real star ratings for dashboard (admin-only, read-only).
  app.get('/api/admin/yd-pro/rating-distribution', ...withAdmin, async (_req,res)=>{
    try {
      const [rows] = await db.query('SELECT rating, COUNT(*) AS count FROM reviews WHERE rating BETWEEN 1 AND 5 GROUP BY rating');
      const stars = {1:0,2:0,3:0,4:0,5:0};
      for(const row of rows) stars[Number(row.rating)] = Number(row.count)||0;
      const total=Object.values(stars).reduce((a,b)=>a+b,0);
      const average=total?Object.entries(stars).reduce((s,[star,count])=>s+Number(star)*count,0)/total:0;
      res.json({total,average:Number(average.toFixed(2)),stars});
    } catch(e) {console.error('YummyDay rating distribution:',e);res.status(500).json({message:'Không tải được thống kê đánh giá.'});}
  });
  app.get('/api/admin/yd-pro/ingredients', ...withAdmin, async (_req,res)=>{
    try {
      await ensureGroupTable();
      const [rows] = await db.query(`SELECT i.id,i.name,i.image_url,g.group_key
        FROM ingredients i LEFT JOIN yummyday_ingredient_groups g ON g.ingredient_id=i.id
        ORDER BY i.name ASC`);
      res.json({groups:GROUPS.map(([id,label])=>({id,label})),data:rows});
    }catch(e){ console.error('YummyDay group list:',e); res.status(500).json({message:'Không tải được nhóm nguyên liệu. Kiểm tra quyền tạo bảng của MySQL.'});}
  });
  app.put('/api/admin/yd-pro/ingredients/:id/group', ...withAdmin, async(req,res)=>{
    const id=Number(req.params.id);
    const group=String(req.body?.group_key??'');
    if(!Number.isSafeInteger(id)||id<=0||(!allowed.has(group)&&group!=='')) return res.status(400).json({message:'Nguyên liệu hoặc nhóm không hợp lệ.'});
    try {
      await ensureGroupTable();
      const [found] = await db.query('SELECT id FROM ingredients WHERE id=? LIMIT 1',[id]);
      if(!found.length)return res.status(404).json({message:'Không tìm thấy nguyên liệu.'});
      if(group==='') await db.query('DELETE FROM yummyday_ingredient_groups WHERE ingredient_id=?',[id]);
      else await db.query(`INSERT INTO yummyday_ingredient_groups (ingredient_id,group_key) VALUES (?,?)
        ON DUPLICATE KEY UPDATE group_key=VALUES(group_key)`,[id,group]);
      res.json({message:'Đã lưu nhóm nguyên liệu vào MySQL.',id,group_key:group||null});
    }catch(e){console.error('YummyDay group save:',e);res.status(500).json({message:'Không lưu được nhóm nguyên liệu vào MySQL.'});}
  });
  app.get('/api/admin/yd-pro/export', ...withAdmin, async(req,res)=>{
    let ExcelJS;
    try {ExcelJS=require('exceljs');}
    catch {return res.status(503).json({message:'Thiếu thư viện ExcelJS. Trong thư mục YummyDay chạy: npm install exceljs'});}
    const section=String(req.query.section||'all');
    const allowedSections=new Set(['all','recipes','ingredients','users','reviews','top','ingredients_weekly']);
    if(!allowedSections.has(section))return res.status(400).json({message:'Loại báo cáo không hợp lệ.'});
    try {
      const wb=new ExcelJS.Workbook();
      wb.creator='YummyDay Admin'; wb.created=new Date();
      const headersFill='175C39';
      function addSheet(name, cols, rows){
        const sh=wb.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
        sh.columns=cols.map(c=>({header:c[0],key:c[1],width:c[2]||22}));
        rows.forEach(x=>sh.addRow(x));
        sh.getRow(1).height=30;
        sh.getRow(1).eachCell(c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+headersFill}};c.font={bold:true,color:{argb:'FFFFFFFF'},size:11};c.alignment={vertical:'middle',wrapText:true};});
        sh.autoFilter={from:{row:1,column:1},to:{row:1,column:cols.length}};
        sh.eachRow((row,index)=>{if(index===1)return;row.height=22;row.eachCell({includeEmpty:true},cell=>{cell.alignment={vertical:'middle',wrapText:false};if(index%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF0F6EF'}};});});
        return sh;
      }
      const recipes = await popularRecipes();
      const [base] = await db.query('SELECT id,title,description,image_url,created_at FROM recipes ORDER BY id');
      const byId=new Map(recipes.map(r=>[Number(r.id),r]));
      if(section==='all'||section==='top'){
        const fields=[['ID','id',9],['Tên món','title',36],['Lượt xem','views',15],['Yêu thích','favorites',15],['Số đánh giá','reviews',17],['Điểm TB / 5','avg_rating',17]];
        const byViews=[...recipes].sort((a,b)=>b.views-a.views||b.favorites-a.favorites);
        const byFavorites=[...recipes].sort((a,b)=>b.favorites-a.favorites||b.views-a.views);
        addSheet('Top lượt xem',fields,byViews);
        addSheet('Top yêu thích',fields,byFavorites);
      }
      if(section==='all'||section==='recipes'){
        addSheet('Món ăn', [['ID','id',8],['Tên món ăn','title',35],['Mô tả','description',55],['Ảnh','image_url',42],['Ngày tạo','created_at',23],['Lượt xem','views',15],['Yêu thích','favorites',15],['Số đánh giá','reviews',16],['Điểm TB','avg_rating',12]],
          base.map(r=>({...r,...(byId.get(Number(r.id))||{})}))); // để bảng thống kê đúng từng ID
      }
      if(section==='all'||section==='ingredients'){
        let groupRows=[];
        try {await ensureGroupTable();[groupRows]=await db.query('SELECT ingredient_id,group_key FROM yummyday_ingredient_groups');}
        catch(e){console.warn('YummyDay export without groups:',e.message);}
        const groups=new Map(groupRows.map(g=>[Number(g.ingredient_id),g.group_key]));
        const labels=new Map(GROUPS);
        const [items] = await db.query(`SELECT i.id,i.name,i.image_url,i.created_at,
          (SELECT COUNT(*) FROM recipe_ingredients ri WHERE ri.ingredient_id=i.id) AS used_in
          FROM ingredients i ORDER BY i.name`);
        addSheet('Nguyên liệu',[['ID','id',9],['Tên nguyên liệu','name',34],['Nhóm đã gán','group_name',28],['Số món sử dụng','used_in',17],['Ảnh','image_url',45],['Ngày tạo','created_at',23]],
          items.map(i=>({...i,group_name:labels.get(groups.get(Number(i.id)))||'Chưa gán thủ công'})));
      }
      if(section==='ingredients_weekly'){
        const weekOffset=Number(req.query.weekOffset??0);
        if(!Number.isInteger(weekOffset)||weekOffset<0||weekOffset>52)
          return res.status(400).json({message:'Chỉ có thể xuất báo cáo từ 0 đến 52 tuần trước.'});
        // Sử dụng ngày máy chủ MySQL để ngày đầu tuần luôn nhất quán với created_at.
        const [periods]=await db.query(`SELECT
          DATE_FORMAT(DATE_SUB(DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), INTERVAL ? WEEK),'%Y-%m-%d') AS start_date,
          DATE_FORMAT(DATE_ADD(DATE_SUB(DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), INTERVAL ? WEEK), INTERVAL 7 DAY),'%Y-%m-%d') AS end_date`,[weekOffset,weekOffset]);
        const {start_date:from,end_date:to}=periods[0];
        const [items]=await db.query(`SELECT i.id,i.name,i.image_url,i.created_at,
          (SELECT COUNT(*) FROM recipe_ingredients ri WHERE ri.ingredient_id=i.id) AS used_in,
          CASE WHEN i.created_at>=? AND i.created_at<? THEN 'new'
               WHEN i.created_at<? THEN 'old' ELSE 'later' END AS period_type
          FROM ingredients i ORDER BY i.created_at DESC,i.id DESC`,[from,to,from]);
        let groups=[];
        try{await ensureGroupTable();[groups]=await db.query('SELECT ingredient_id,group_key FROM yummyday_ingredient_groups');}
        catch(e){console.warn('YummyDay weekly ingredient groups:',e.message);}
        const groupNames=new Map(groups.map(g=>[Number(g.ingredient_id),g.group_key]));
        const labels=new Map(GROUPS);
        const cols=[['ID','id',9],['Nguyên liệu','name',35],['Nhóm','group_name',28],['Món sử dụng','used_in',16],['Ngày tạo','created_at',25]];
        const data=items.map(i=>({...i,group_name:labels.get(groupNames.get(Number(i.id)))||'Chưa gán thủ công'}));
        const fresh=data.filter(i=>i.period_type==='new'),older=data.filter(i=>i.period_type==='old');
        addSheet('Nguyên liệu mới',cols,fresh);
        addSheet('Nguyên liệu cũ',cols,older);
        addSheet('Tổng hợp tuần',[['Chỉ tiêu','metric',48],['Giá trị','value',27]],[
          {metric:'Từ ngày (bao gồm)',value:from},{metric:'Đến ngày (không bao gồm)',value:to},
          {metric:'Nguyên liệu mới được tạo trong tuần',value:fresh.length},
          {metric:'Nguyên liệu đã tồn tại trước tuần',value:older.length},
          {metric:'Nguồn xác định cũ/mới',value:'ingredients.created_at'},
          {metric:'Lưu ý',value:'Không phản ánh lịch sử chỉnh sửa nguyên liệu'}]);
      }
      if(section==='all'||section==='users'){
        const [items] = await db.query(`SELECT id,username,full_name,email,phone,role,is_active,created_at FROM users ORDER BY id`);
        addSheet('Người dùng',[['ID','id',9],['Tài khoản','username',24],['Họ và tên','full_name',28],['Email','email',36],['Điện thoại','phone',18],['Vai trò','role',16],['Đang hoạt động','active_label',18],['Ngày tạo','created_at',23]],
          items.map(x=>({...x,active_label:Number(x.is_active)?'Có':'Không'})));
      }
      if(section==='all'||section==='reviews'){
        const [items] = await db.query(`SELECT v.id,v.rating,v.comment,v.created_at,u.username,r.title AS recipe_title
          FROM reviews v JOIN users u ON u.id=v.user_id JOIN recipes r ON r.id=v.recipe_id ORDER BY v.id DESC`);
        addSheet('Đánh giá',[['ID','id',9],['Người đánh giá','username',25],['Món ăn','recipe_title',36],['Số sao','rating',10],['Nội dung','comment',58],['Ngày tạo','created_at',23]],items);
      }
      if(section==='all'){
        const [stat] = await db.query(`SELECT (SELECT COUNT(*) FROM recipes) AS recipes,
          (SELECT COUNT(*) FROM ingredients) AS ingredients,(SELECT COUNT(*) FROM users) AS users,
          (SELECT COUNT(*) FROM reviews) AS reviews`);
        addSheet('Tổng quan',[['Chỉ số','metric',28],['Giá trị','value',18]],[
          {metric:'Tổng món ăn',value:stat[0].recipes},{metric:'Nguyên liệu',value:stat[0].ingredients},
          {metric:'Người dùng',value:stat[0].users},{metric:'Đánh giá',value:stat[0].reviews},
          {metric:'Phạm vi lượt xem',value:'Chỉ các lượt đã được ghi nhận'}]);
      }
      const stamp=new Date().toISOString().slice(0,10);
      const filename=`YummyDay_${section}_${stamp}.xlsx`;
      res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition',`attachment; filename="${filename}"`);
      await wb.xlsx.write(res); res.end();
    }catch(e){console.error('YummyDay export Excel:',e);if(!res.headersSent)res.status(500).json({message:'Xuất Excel thất bại. Kiểm tra dữ liệu MySQL.'});else res.end();}
  });
};
