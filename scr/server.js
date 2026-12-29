'use strict';
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();
const db = require('./db');
const {rankRecipes} = require('./utils/recommendation');
const {rankWithFastAPI} = require('./utils/fastapi-recommend-bridge');
const {applyToolCompatibility} = require('./utils/tool-compatibility');
const {METHODS, validCookingMethod} = require('./utils/cooking-methods');
const {createRecipeSourceRouter} = require('./utils/recipe-source-import');
const {issueSessionToken, sessionIsCurrent} = require('./utils/yummyday-session-security');
const {publicReviewerName} = require('./utils/yummyday-public-reviewer');
const {installAuthRateLimits} = require('./utils/yummyday-auth-rate-limit');

const app = express();
const ydTodayStore = require('./utils/yummyday-home-today-v67').createStore(db);
const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('Thiếu JWT_SECRET trong .env (tối thiểu 32 ký tự). Xem .env.example.');
}
// Development remains unchanged. Never deploy the local root/no-password setup.
if (process.env.NODE_ENV === 'production' &&
    (String(process.env.DB_USER || '').toLowerCase() === 'root' || !process.env.DB_PASSWORD)) {
  throw new Error('Production cần DB_USER riêng và DB_PASSWORD khác rỗng; không dùng tài khoản root.');
}

app.disable('x-powered-by');
if (process.env.NODE_ENV !== 'production') app.use(cors());
// In production the UI and API share the same origin; no wildcard CORS.

app.use(express.json({limit: '160kb'}));
installAuthRateLimits(app);

const publicDir = path.join(__dirname, 'public');
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, {recursive: true});
app.use('/uploads', express.static(uploadsDir));
app.use(express.static(publicDir));

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: {fileSize: 4 * 1024 * 1024},
  fileFilter: (req, file, cb) => {
    if (!['image/png', 'image/jpeg'].includes(file.mimetype) || !/\.(jpe?g|png)$/i.test(file.originalname)) {
      return cb(new Error('Chỉ chấp nhận ảnh JPG hoặc PNG.'));
    }
    cb(null, true);
  },
});
function removeUploadedFile(file) {
  if (file) fs.unlink(file.path, () => {});
}
function sendServerError(res, err) {
  console.error(err);
  return res.status(500).json({message: 'Đã xảy ra lỗi máy chủ. Vui lòng thử lại.'});
}

// Xác thực JWT tại máy chủ, không tin tưởng role trong localStorage.
async function requireAuth(req, res, next) {
  const bearer = req.headers.authorization || '';
  const token = bearer.startsWith('Bearer ') ? bearer.slice(7) : '';
  if (!token) return res.status(401).json({message: 'Vui lòng đăng nhập.'});
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const [rows] = await db.query('SELECT id, username, role, is_active, password_hash FROM users WHERE id = ?', [payload.id]);
    if (!rows.length) return res.status(401).json({message: 'Tài khoản không còn tồn tại.'});
    if (!Number(rows[0].is_active)) return res.status(403).json({message:'Tài khoản đã bị tạm khóa.'});
    // Password change (including admin reset) invalidates all previously issued tokens.
    // Legacy tokens without session_rev are also rejected once this security patch is installed.
    if (!sessionIsCurrent(payload, rows[0], JWT_SECRET))
      return res.status(401).json({message:'Phiên đăng nhập đã thay đổi. Vui lòng đăng nhập lại.'});
    req.user = {id:rows[0].id,username:rows[0].username,role:rows[0].role,is_active:rows[0].is_active};
    next();
  } catch (err) {
    return res.status(401).json({message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'});
  }
}
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({message: 'Không có quyền quản trị.'});
  next();
}

// YUMMYDAY_ADMIN_CMS_V17 – cac bang CMS tu tao, khong sua schema cu.
const {registerAdminCms} = require('./utils/yummyday-admin-cms');
const ydCms = registerAdminCms(app,{db, upload, requireAuth, requireAdmin, removeUploadedFile, uploadsDir});
// YUMMYDAY_V53_ROUTES_PUBLIC_PHOTOS
require('./utils/yummyday-cooking-v53').register(app,{db,requireAuth,requireAdmin,ydCms,uploadsDir,multer});
app.get('/api/health', (req, res) => res.json({status: 'ok'}));
app.get('/api/ingredients', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, name, image_url FROM ingredients ORDER BY name');
    // YUMMYDAY_ADMIN_PRO_2026_V1 - trả thêm nhóm đã lưu thủ công (vẫn hoạt động nếu bảng nhóm chưa tạo)
    let groupRows=[];
    try { [groupRows]=await db.query('SELECT ingredient_id,group_key FROM yummyday_ingredient_groups'); }
    catch(groupError) { if(groupError.code!=='ER_NO_SUCH_TABLE') console.warn('YummyDay groups:',groupError.message); }
    const groupByIngredient=new Map(groupRows.map(g=>[Number(g.ingredient_id),g.group_key]));
    res.json({message: 'Lấy nguyên liệu thành công', data: (await ydCms.visible('ingredient',rows)).map(i=>({...i,category:groupByIngredient.get(Number(i.id))||null}))});
  } catch (err) { sendServerError(res, err); }
});
// Giữ đường dẫn cũ vì một số giao diện ban đầu của bạn đang sử dụng /api/test.
app.get('/api/test', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, name, image_url FROM ingredients ORDER BY name');
    res.json({message: 'Lấy dữ liệu thành công', data: await ydCms.visible('ingredient',rows)});
  } catch (err) { sendServerError(res, err); }
});

app.post('/api/recipes/suggest', async (req, res) => {
  const ids = req.body?.ingredient_ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 ||
      !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
    return res.status(400).json({message: 'Hãy chọn từ 1 đến 100 nguyên liệu hợp lệ.'});
  }
  // tool_ids la lua chon: bo trong thi chi tinh theo nguyen lieu nhu truoc.
  const rawToolIds = req.body?.tool_ids ?? [];
  if (!Array.isArray(rawToolIds) || rawToolIds.length > 50 ||
      !rawToolIds.every(id => Number.isSafeInteger(id) && id > 0)) {
    return res.status(400).json({message: 'Danh sách dụng cụ phải gồm tối đa 50 ID hợp lệ.'});
  }
  const selected = [...new Set(ids)];
  const selectedTools = [...new Set(rawToolIds)];
  try {
    if (selectedTools.length) {
      const [valid] = await db.query('SELECT id FROM kitchen_tools WHERE id IN (?)', [selectedTools]);
      if (valid.length !== selectedTools.length) {
        return res.status(400).json({message:'Có dụng cụ không còn tồn tại. Hãy tải lại trang.'});
      }
    }
const [recipes] = await db.query(`
  SELECT r.id, r.title, r.description, r.instructions, r.image_url
  FROM recipes r
  WHERE EXISTS (
    SELECT 1
    FROM recipe_ingredients ri
    WHERE ri.recipe_id = r.id
      AND ri.ingredient_id IN (?)
      AND COALESCE(ri.is_optional, 0) = 0
  )
`, [selected]);

recipes.splice(0,recipes.length,...await ydCms.visible('recipe',recipes));
if (recipes.length === 0) {
  return res.json({message:'Chưa có món phù hợp',data:[]});
}

const [ingredients] = await db.query(`
  SELECT
    ri.recipe_id,
    ri.ingredient_id,
    i.name,
    ri.quantity,
    ri.is_optional,
    ri.alternative_group
  FROM recipe_ingredients ri
  JOIN ingredients i ON i.id = ri.ingredient_id
  WHERE ri.recipe_id IN (?)
`, [recipes.map(r => r.id)]);

    const byRecipe = new Map();
    for (const ingredient of ingredients) {
      const list = byRecipe.get(Number(ingredient.recipe_id)) || [];
      list.push(ingredient);
      byRecipe.set(Number(ingredient.recipe_id), list);
    }
    // Lay tat ca dung cu cua tung mon trong MOT truy van, tranh N+1.
    const [toolRows] = await db.query(`
      SELECT rt.recipe_id, t.id AS tool_id, t.name
      FROM recipe_kitchen_tools rt
      JOIN kitchen_tools t ON t.id = rt.tool_id
      WHERE rt.recipe_id IN (?)
      ORDER BY rt.recipe_id, t.name`, [recipes.map(r => r.id)]);
    /* FastAPI neu duoc bat; Node.js du phong co cung hop dong phan hoi. */
    const fastapiResult = await rankWithFastAPI(recipes, byRecipe, selected);
    const ranked = fastapiResult || rankRecipes(recipes, byRecipe, selected);
    res.json({
      message: 'Gợi ý thành công',
      data: applyToolCompatibility(ranked, toolRows, selectedTools),
      engine: fastapiResult ? 'fastapi' : 'nodejs-fallback',
      tool_filter_enabled: selectedTools.length > 0,
    });
  } catch (err) { sendServerError(res, err); }
});


// ===== DỤNG CỤ BẾP: API CÔNG KHAI =====
app.get('/api/kitchen-tools', async (req, res) => {
  try {
    const [rows] = await db.query(`SELECT t.id,t.name,t.category,t.description,t.usage_guide,
      t.cleaning_guide,t.safety_notes,t.image_url,
      (SELECT COUNT(*) FROM recipe_kitchen_tools rt WHERE rt.tool_id=t.id) AS recipe_count
      FROM kitchen_tools t ORDER BY t.category,t.name`);
    res.json({data: rows});
  } catch (err) { sendServerError(res, err); }
});

app.post('/api/kitchen-tools/recommend', async (req, res) => {
  const ids = req.body?.tool_ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 ||
      !ids.every(n => Number.isSafeInteger(n) && n > 0)) {
    return res.status(400).json({message: 'Hãy chọn từ 1 đến 50 dụng cụ hợp lệ.'});
  }
  const uniqueIds = [...new Set(ids)];
  const selectedIds = new Set(uniqueIds);
  try {
    // Chỉ lấy các món thực sự có liên kết với ít nhất 1 dụng cụ được chọn.
    // Sau đó tải TẤT CẢ dụng cụ của món để đánh giá đủ/thiếu.
    // Không dùng HAVING needed_tools=matching_tools vì điều kiện đó ẩn cả
    // những món liên quan khi người dùng chưa có đủ dao, thớt, nồi...
    const [rows] = await db.query(`
      SELECT r.id, r.title, r.description, r.image_url,
             t.id AS tool_id, t.name AS tool_name
      FROM recipes r
      JOIN recipe_kitchen_tools rt ON rt.recipe_id = r.id
      JOIN kitchen_tools t ON t.id = rt.tool_id
      WHERE r.id IN (
        SELECT DISTINCT linked.recipe_id
        FROM recipe_kitchen_tools linked
        WHERE linked.tool_id IN (?)
      )
      ORDER BY r.id DESC, t.id ASC
    `, [uniqueIds]);

    const byRecipe = new Map();
    for (const row of rows) {
      const recipeId = Number(row.id);
      if (!byRecipe.has(recipeId)) {
        byRecipe.set(recipeId, {
          id: recipeId, title: row.title, description: row.description,
          image_url: row.image_url, tools: new Map()
        });
      }
      byRecipe.get(recipeId).tools.set(Number(row.tool_id), String(row.tool_name));
    }

    const results = [...byRecipe.values()].map(recipe => {
      const tools = [...recipe.tools.entries()];
      const matched = tools.filter(([id]) => selectedIds.has(id));
      const missing = tools.filter(([id]) => !selectedIds.has(id));
      return {
        id: recipe.id,
        title: recipe.title,
        description: recipe.description,
        image_url: recipe.image_url,
        needed_tools: tools.length,
        matching_tools: matched.length,
        matched_tool_names: matched.map(([, name]) => name),
        missing_tool_names: missing.map(([, name]) => name),
        has_all_tools: missing.length === 0,
        tool_coverage: tools.length ? Math.round(100 * matched.length / tools.length) : 0
      };
    }).sort((a, b) =>
      Number(b.has_all_tools) - Number(a.has_all_tools) ||
      b.tool_coverage - a.tool_coverage ||
      b.matching_tools - a.matching_tools ||
      b.id - a.id
    );

    const shown=await ydCms.visible('recipe',results);
    res.json({
      message: 'Gợi ý thành công',
      data: shown,
      total: shown.length,
      available_count: shown.filter(r => r.has_all_tools).length,
      partial_count: shown.filter(r => !r.has_all_tools).length,
      selected_tool_count: uniqueIds.length
    });
  } catch (err) { sendServerError(res, err); }
});

app.get('/api/kitchen-tools/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({message:'ID dụng cụ không hợp lệ.'});
  try {
    const [rows] = await db.query('SELECT * FROM kitchen_tools WHERE id=? LIMIT 1', [id]);
    if (!rows.length) return res.status(404).json({message: 'Không tìm thấy dụng cụ.'});
    const [recipes] = await db.query(`SELECT r.id,r.title,r.description,r.image_url
      FROM recipes r JOIN recipe_kitchen_tools rt ON rt.recipe_id=r.id
      WHERE rt.tool_id=? ORDER BY r.id DESC LIMIT 100`, [id]);
    res.json({data:{...rows[0], recipes:await ydCms.visible('recipe',recipes)}});
  } catch (err) { sendServerError(res, err); }
});
// ===== HẾT API CÔNG KHAI =====


// MÓN CHAY: đánh dấu độc lập với cách chế biến (một món chay vẫn có thể là món kho/xào...).
// is_vegetarian chỉ do Admin xác nhận; không tự đoán từ tên khi phục vụ người xem.
app.get('/api/recipes/vegetarian', async (_req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT r.id, r.title, r.description, r.image_url, r.cooking_method, r.is_vegetarian,
             g.prep_minutes, g.cook_minutes, g.difficulty
      FROM recipes r
      LEFT JOIN recipe_guides g ON g.recipe_id = r.id
      WHERE r.is_vegetarian = 1
      ORDER BY r.id DESC`);
    const shown=await ydCms.visible('recipe',rows);
    res.json({data: shown, total: shown.length});
  } catch (err) { sendServerError(res, err); }
});

// Danh mục và số món lấy trực tiếp từ MySQL, cập nhật khi thêm/sửa/xóa món.
app.get('/api/cooking-methods', async (_req, res) => {
  try {
    const [allRecipes] = await db.query('SELECT id,cooking_method FROM recipes');
    const rows=(await ydCms.visible('recipe',allRecipes));
    const totals=new Map();
    for(const r of rows)totals.set(r.cooking_method,(totals.get(r.cooking_method)||0)+1);
    const data = METHODS.map(method => ({...method, count: totals.get(method.key) || 0}));
    const total=rows.length;
    res.json({data, total});
  } catch (err) { sendServerError(res, err); }
});

app.get('/api/recipes/by-method/:method', async (req, res) => {
  const method = req.params.method;
  if (method !== 'all' && !validCookingMethod(method)) {
    return res.status(400).json({message: 'Danh mục chế biến không hợp lệ.'});
  }
  try {
    const where = method === 'all' ? '' : 'WHERE cooking_method=?';
    const params = method === 'all' ? [] : [method];
    // Đọc tất cả công thức trong nhóm (không giới hạn 5 món mới cập nhật).
    const [rows] = await db.query(`SELECT id,title,description,image_url,cooking_method
      FROM recipes ${where} ORDER BY id DESC`, params);
    const shown=await ydCms.visible('recipe',rows);res.json({data:shown,total:shown.length,method});
  } catch (err) { sendServerError(res, err); }
});

app.get('/api/recipes/latest', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, title, image_url FROM recipes ORDER BY id DESC LIMIT 500');
    const visible = await ydCms.visible('recipe',rows);
    // Nếu Admin đã chọn đủ 4 món, ưu tiên theo đúng thứ tự. Món ẩn/đã xóa không được hiện công khai.
    let picks = [];
    try { picks = await ydTodayStore.ids(); } catch(e) { console.warn('[YummyDay today] Dùng món mới vì chưa có bảng cấu hình:',e.message); }
    const byId = new Map(visible.map(r => [Number(r.id),r]));
    const selected = picks.map(id=>byId.get(id)).filter(Boolean);
    res.json({message:'Lấy món ngon hôm nay thành công',data:picks.length===4 ? [...selected,...visible.filter(r=>!picks.includes(Number(r.id)))].slice(0,4) : visible.slice(0,4),curated:picks.length===4});
  } catch (err) { sendServerError(res, err); }
});

// Các trường hồ sơ không bắt buộc, kiểm tra độ dài trước khi lưu.
function readStoredGuide(row) {
  if (!row) return null;
  try {
    return {
      prep_minutes: row.prep_minutes,
      cook_minutes: row.cook_minutes,
      servings: row.servings || '',
      difficulty: row.difficulty || '',
      ...JSON.parse(row.guide_json)
    };
  } catch (err) {
    console.warn('Dữ liệu hướng dẫn không hợp lệ', err.message);
    return null;
  }
}

function profileFields(body) {
  const fullName = String(body?.full_name ?? '').trim();
  const phone = String(body?.phone ?? '').trim();
  if (fullName.length > 150 || phone.length > 20 || (phone && !/^[0-9+().\s-]{6,20}$/.test(phone))) return null;
  return {fullName, phone};
}

// Trang chi tiết công thức công khai; không ghi lịch sử cho đến khi người dùng thực sự mở.
// YUMMYDAY_LOGIN_GATE_V6: chi tiết công thức chỉ cho người có JWT hợp lệ.
app.get('/api/recipes/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id<1) return res.status(400).json({message:'ID món không hợp lệ.'});
  try {
    if(!(await ydCms.isVisible('recipe',id)))return res.status(404).json({message:'Không tìm thấy món ăn.'});
    const [recipes] = await db.query('SELECT id,title,description,instructions,image_url,created_at FROM recipes WHERE id=?',[id]);
    if (!recipes.length) return res.status(404).json({message:'Không tìm thấy món ăn.'});
    const [ingredients] = await db.query(`SELECT i.id,i.name,ri.quantity,ri.is_optional,ri.alternative_group FROM recipe_ingredients ri
      JOIN ingredients i ON i.id=ri.ingredient_id WHERE ri.recipe_id=? ORDER BY i.name`,[id]);
    const [kitchenTools] = await db.query(`SELECT t.id,t.name,t.category
      FROM recipe_kitchen_tools rt JOIN kitchen_tools t ON t.id=rt.tool_id
      WHERE rt.recipe_id=? ORDER BY t.name`, [id]);
    const [ratings] = await db.query('SELECT COUNT(*) AS review_count,ROUND(AVG(rating),1) AS average FROM reviews WHERE recipe_id=?',[id]);
    const [guideRows] = await db.query(
      'SELECT prep_minutes,cook_minutes,servings,difficulty,guide_json FROM recipe_guides WHERE recipe_id=?', [id]
    );
    const guide = guideRows.length ? readStoredGuide(guideRows[0]) : null;
    res.json({data:{...recipes[0], ingredients, kitchen_tools:kitchenTools, review_count:ratings[0].review_count, average_rating:ratings[0].average, guide}});
  } catch(err) {sendServerError(res,err);}
});

// Công thức được ghi là "đã xem" khi tài khoản đã bật lưu lịch sử
// và chủ động mở hướng dẫn nấu, không phải chỉ vì món xuất hiện trong kết quả.
app.post('/api/recipes/:id/view', requireAuth, async (req, res) => {
  const recipeId = Number(req.params.id);
  if (!Number.isSafeInteger(recipeId) || recipeId < 1) return res.status(400).json({message: 'ID không hợp lệ.'});
  try {
    const [users] = await db.query('SELECT history_enabled FROM users WHERE id=?', [req.user.id]);
    if (!users.length) return res.status(401).json({message:'Tài khoản không tồn tại.'});
    if (!Number(users[0].history_enabled)) return res.json({recorded: false, message: 'Bạn chưa bật lưu lịch sử.'});
    const [recipes] = await db.query('SELECT id FROM recipes WHERE id=? LIMIT 1', [recipeId]);
    if (!recipes.length) return res.status(404).json({message: 'Món ăn không tồn tại.'});
    await db.query('INSERT INTO recipe_views (user_id,recipe_id) VALUES (?,?)', [req.user.id,recipeId]);
    res.status(201).json({recorded: true});
  } catch (err) {sendServerError(res, err);}
});

// Tài khoản tự xem và quản lý hồ sơ của mình.
// YUMMYDAY_PROFILE_V21_START - doi mat khau va anh dai dien theo tai khoan.
const ydAvatarDir = path.join(uploadsDir, 'avatars');
const ydAvatarStorage = multer({
  storage: multer.memoryStorage(),
  limits: {fileSize: 2 * 1024 * 1024,files:1},
  fileFilter: (req,file,cb) => cb(null, ['image/jpeg','image/png','image/webp'].includes(file.mimetype)),
});
function ydAvatarFileType(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
  if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'jpg';
  if (buffer.length >= 12 && buffer.toString('ascii',0,4)==='RIFF' && buffer.toString('ascii',8,12)==='WEBP') return 'webp';
  return null;
}
function ydProfileAvatarUrl(userId) {
  for (const ext of ['jpg','png','webp']) {
    const file = path.join(ydAvatarDir, `user-${Number(userId)}.${ext}`);
    try {
      const stat = fs.statSync(file);
      if (stat.isFile()) return `/uploads/avatars/user-${Number(userId)}.${ext}?v=${Math.floor(stat.mtimeMs)}`;
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('YummyDay avatar:',error.message);
    }
  }
  return null;
}

app.post('/api/me/avatar', requireAuth, (req, res) => {
  ydAvatarStorage.single('avatar')(req, res, async (error) => {
    if (error) {
      return res.status(400).json({
        message: 'Ảnh phải là JPG, PNG hoặc WebP, tối đa 2 MB.'
      });
    }

    if (!req.file?.buffer) {
      return res.status(400).json({
        message: 'Vui lòng chọn ảnh hợp lệ.'
      });
    }

    const type = ydAvatarFileType(req.file.buffer);
    const mimeType = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp'
    }[type];

    if (!type || req.file.mimetype !== mimeType) {
      return res.status(400).json({
        message: 'Định dạng ảnh không hợp lệ.'
      });
    }

    try {
      await fs.promises.mkdir(ydAvatarDir, {
        recursive: true
      });

      const target = path.join(
        ydAvatarDir,
        `user-${req.user.id}.${type}`
      );

      const temporary = `${target}.${Date.now()}.tmp`;

      await fs.promises.writeFile(
        temporary,
        req.file.buffer,
        { flag: 'wx' }
      );

      try {
        await fs.promises.rename(temporary, target);
      } catch (err) {
        await fs.promises.unlink(temporary).catch(() => {});
        throw err;
      }

      // Lưu đường dẫn ảnh vào cơ sở dữ liệu.
      const storedAvatarUrl =
        `/uploads/avatars/user-${req.user.id}.${type}`;

      const [updated] = await db.query(
        'UPDATE users SET avatar_url = ? WHERE id = ?',
        [storedAvatarUrl, req.user.id]
      );

      if (!updated.affectedRows) {
        return res.status(404).json({
          message: 'Tài khoản không còn tồn tại.'
        });
      }

      // Xóa ảnh có định dạng cũ sau khi đã cập nhật DB.
      for (const other of ['jpg', 'png', 'webp']) {
        if (other !== type) {
          await fs.promises.unlink(
            path.join(ydAvatarDir, `user-${req.user.id}.${other}`)
          ).catch(err => {
            if (err.code !== 'ENOENT') {
              console.warn('Avatar cleanup:', err.message);
            }
          });
        }
      }

      return res.json({
        message: 'Đã cập nhật ảnh đại diện.',
        avatar_url: ydProfileAvatarUrl(req.user.id)
      });

    } catch (err) {
      return sendServerError(res, err);
    }
  });
});
// YUMMYDAY_PROFILE_V21_END

app.get('/api/me/profile', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.query(`SELECT id,username,email,role,full_name,phone,created_at,last_login_at,history_enabled
      FROM users WHERE id=? LIMIT 1`,[req.user.id]);
    if (!rows.length) return res.status(404).json({message:'Tài khoản không tồn tại.'});
    res.json({data: {...rows[0], avatar_url: ydProfileAvatarUrl(req.user.id)}});
  } catch(err) {sendServerError(res,err);}
});
app.put('/api/me/profile', requireAuth, async (req,res) => {
  const profile = profileFields(req.body);
  if (!profile || typeof req.body?.history_enabled !== 'boolean')
    return res.status(400).json({message:'Thông tin hồ sơ không hợp lệ.'});
  try {
    await db.query('UPDATE users SET full_name=?,phone=?,history_enabled=? WHERE id=?',
      [profile.fullName || null, profile.phone || null, req.body.history_enabled ? 1 : 0, req.user.id]);
    res.json({message:'Đã cập nhật hồ sơ và tùy chọn lưu lịch sử.'});
  } catch(err) {sendServerError(res,err);}
});
app.get('/api/me/history', requireAuth, async (req,res) => {
  try {
    const [views] = await db.query(`SELECT v.id,v.recipe_id,r.title,v.viewed_at FROM recipe_views v
      JOIN recipes r ON r.id=v.recipe_id WHERE v.user_id=? ORDER BY v.viewed_at DESC,v.id DESC LIMIT 100`,[req.user.id]);
    const [reviews] = await db.query(`SELECT v.id,v.recipe_id,r.title,v.rating,v.comment,v.created_at FROM reviews v
      JOIN recipes r ON r.id=v.recipe_id WHERE v.user_id=? ORDER BY v.created_at DESC,v.id DESC LIMIT 100`,[req.user.id]);
    const visibleViews=await ydCms.visible('recipe',views,'recipe_id');
    const visibleReviews=await ydCms.visible('recipe',reviews,'recipe_id');
    res.json({views:visibleViews,reviews:visibleReviews});
  } catch(err) {sendServerError(res,err);}
});
app.delete('/api/me/history', requireAuth, async (req,res) => {
  try {
    await db.query('DELETE FROM recipe_views WHERE user_id=?',[req.user.id]);
    res.json({message:'Đã xóa lịch sử xem. Các đánh giá của bạn vẫn được giữ lại.'});
  } catch(err) {sendServerError(res,err);}
});

// Mỗi người dùng có danh sách công thức yêu thích riêng; xác thực JWT ở mọi thao tác.
app.get('/api/me/favorites', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT f.recipe_id, f.saved_at, r.title, r.description, r.image_url
      FROM recipe_favorites f
      JOIN recipes r ON r.id = f.recipe_id
      WHERE f.user_id = ?
      ORDER BY f.saved_at DESC, f.recipe_id DESC`, [req.user.id]);
    res.json({data: await ydCms.visible('recipe',rows,'recipe_id')});
  } catch (err) {sendServerError(res, err);}
});
app.put('/api/me/favorites/:recipeId', requireAuth, async (req, res) => {
  const id = Number(req.params.recipeId);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({message:'ID món ăn không hợp lệ.'});
  try {
    const [recipes] = await db.query('SELECT id FROM recipes WHERE id = ? LIMIT 1', [id]);
    if (!recipes.length) return res.status(404).json({message:'Công thức không tồn tại.'});
    await db.query('INSERT IGNORE INTO recipe_favorites (user_id, recipe_id) VALUES (?,?)', [req.user.id, id]);
    res.json({saved: true, message: 'Đã lưu vào Món yêu thích.'});
  } catch (err) {sendServerError(res, err);}
});
app.delete('/api/me/favorites/:recipeId', requireAuth, async (req, res) => {
  const id = Number(req.params.recipeId);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({message:'ID món ăn không hợp lệ.'});
  try {
    await db.query('DELETE FROM recipe_favorites WHERE user_id = ? AND recipe_id = ?', [req.user.id, id]);
    res.json({saved: false, message: 'Đã bỏ khỏi Món yêu thích.'});
  } catch (err) {sendServerError(res, err);}
});

// Đánh giá món ăn: xem công khai, ghi/sửa đánh giá khi đã đăng nhập.
app.get('/api/recipes/:id/reviews', async (req,res) => {
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<1) return res.status(400).json({message:'ID món không hợp lệ.'});
  try {
    const [reviews]=await db.query(`SELECT v.id,v.rating,v.comment,v.created_at,u.full_name
      FROM reviews v JOIN users u ON u.id=v.user_id WHERE v.recipe_id=? ORDER BY v.id DESC LIMIT 100`,[id]);
    // Public output never contains u.username, phone or email.
    res.json({data:reviews.map(({full_name,...review}) => ({...review,display_name:publicReviewerName(full_name)}))});
  } catch(err){sendServerError(res,err);}
});
app.post('/api/recipes/:id/reviews', requireAuth, async(req,res) => {
  const id=Number(req.params.id);
  const rating=Number(req.body?.rating);
  const comment=String(req.body?.comment ?? '').trim();
  if(!Number.isSafeInteger(id)||id<1||!Number.isInteger(rating)||rating<1||rating>5||comment.length>2000)
    return res.status(400).json({message:'Số sao từ 1 đến 5, bình luận tối đa 2000 ký tự.'});
  try {
    const [recipes]=await db.query('SELECT id FROM recipes WHERE id=? LIMIT 1',[id]);
    if(!recipes.length) return res.status(404).json({message:'Không tìm thấy công thức.'});
    await db.query(`INSERT INTO reviews (user_id,recipe_id,rating,comment) VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE rating=VALUES(rating),comment=VALUES(comment),created_at=CURRENT_TIMESTAMP`,
      [req.user.id,id,rating,comment || null]);
    res.json({message:'Đã lưu đánh giá của bạn.'});
  } catch(err){sendServerError(res,err);}
});

// YUMMYDAY_SOCIAL_LOGIN_V40
require('./utils/yummyday-social-login-v40').install(app,{db,jwt,jwtSecret:JWT_SECRET,sendServerError});

// YUMMYDAY_AUTH_OTP_V36
require('./utils/yummyday-auth-otp-v36').install(app,{db,jwt,jwtSecret:JWT_SECRET,sendServerError});

// YUMMYDAY_FORGOT_PASSWORD_V44
require('./utils/yummyday-forgot-password-v44').install(app,{db,jwtSecret:JWT_SECRET,sendServerError});

app.post('/api/auth/register', async (req, res) => {
  const {username, email, password} = req.body || {};
  const profile = profileFields(req.body);
  const historyEnabled = req.body?.history_enabled === true;
  const name = String(username || '').trim();
  const mail = String(email || '').trim().toLowerCase();
  if (!profile || name.length < 3 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) ||
      typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return res.status(400).json({message: 'Tên đăng nhập từ 3 ký tự, email hợp lệ, mật khẩu từ 8 đến 72 ký tự.'});
  }
  try {
    const [exists] = await db.query('SELECT id FROM users WHERE email = ? OR username = ? LIMIT 1', [mail, name]);
    if (exists.length) return res.status(409).json({message: 'Email hoặc tên đăng nhập đã được sử dụng.'});
    const hash = await bcrypt.hash(password, 10);
    await db.query(`INSERT INTO users (username,email,password_hash,role,full_name,phone,history_enabled)
      VALUES (?,?,?,?,?,?,?)`, [name,mail,hash,'user',profile.fullName || null,profile.phone || null,historyEnabled ? 1 : 0]);
    res.status(201).json({message: 'Đăng ký thành công! Hãy đăng nhập.'});
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({message: 'Tài khoản đã tồn tại.'});
    sendServerError(res, err);
  }
});

app.post('/api/auth/login', async (req, res) => {
  const {username, password} = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({message: 'Vui lòng nhập tên đăng nhập và mật khẩu.'});
  }
  try {
    const [users] = await db.query('SELECT id, username, password_hash, role, is_active FROM users WHERE username = ? OR email = ? LIMIT 1', [username.trim(), username.trim().toLowerCase()]);
    if (!users.length || !(await bcrypt.compare(password, users[0].password_hash))) {
      return res.status(401).json({message: 'Tên đăng nhập hoặc mật khẩu không đúng.'});
    }
    const user = users[0];
    if (!Number(user.is_active)) return res.status(403).json({message:'Tài khoản của bạn đã bị tạm khóa. Liên hệ quản trị viên.'});
    await db.query('UPDATE users SET last_login_at=NOW() WHERE id=?',[user.id]);
    const token = issueSessionToken(jwt, JWT_SECRET, user);
    res.json({message: 'Đăng nhập thành công!', token, user: {id: user.id, username: user.username, role: user.role}});
  } catch (err) { sendServerError(res, err); }
});

// ===== API ADMIN (đã gộp vào server.js để chỉ thay một file) =====

function positiveId(raw) {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
function textValue(value, max = 255) {
  if (typeof value !== 'string') return null;
  const valueTrim = value.trim();
  return valueTrim.length <= max ? valueTrim : null;
}
function parsePage(req) {
  const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
  const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 10));
  const search = String(req.query.search || '').trim().slice(0, 100);
  return {page, limit, search, offset: (page - 1) * limit};
}
function paginate(rows, count, paging) {
  return {data: rows, total: Number(count), page: paging.page, limit: paging.limit,
    pages: Math.max(1, Math.ceil(Number(count) / paging.limit))};
}
// YUMMYDAY_INGREDIENT_RULES_V1 – nguyên liệu bắt buộc, tùy chọn và nhóm thay thế OR.
function parseRecipeIngredients(body) {
  let items;
  try { items = JSON.parse(body.ingredients || body.ingredient_ids || '[]'); }
  catch (_) { return null; }
  if (!Array.isArray(items) || !items.length || items.length > 100) return null;
  const normalized = [];
  for (const item of items) {
    const id = typeof item === 'number' ? item : Number(item?.id ?? item?.ingredient_id);
    const quantity = typeof item === 'number' ? '' : (item?.quantity ?? '');
    const flag = typeof item === 'number' ? false : (item?.is_optional ?? false);
    if (!Number.isSafeInteger(id) || id < 1 || typeof quantity !== 'string' || quantity.length > 50) return null;
    if (![false, true, 0, 1, '0', '1'].includes(flag)) return null;
    const optional = flag === true || flag === 1 || flag === '1';
    const rawGroup = typeof item === 'number' ? null : item?.alternative_group;
    const group = optional || rawGroup == null || String(rawGroup).trim() === '' ? null : String(rawGroup).trim();
    if (group && !/^[A-Za-z0-9_-]{1,40}$/.test(group)) return null;
    normalized.push({id, quantity:quantity.trim(), is_optional:optional ? 1 : 0, alternative_group:group});
  }
  if (new Set(normalized.map(item => item.id)).size !== normalized.length) return null;
  if (!normalized.some(item => item.is_optional === 0)) return null;
  return normalized;
}
function validImageUrl(value) {
  if (!value) return true;
  if (typeof value !== 'string' || value.length > 255) return false;
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(value)) return true;
  try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol); }
  catch (_) { return false; }
}
function isRealImage(file) {
  if (!file) return true;
  try {
    const fd = fs.openSync(file.path, 'r');
    const buffer = Buffer.alloc(8);
    const count = fs.readSync(fd, buffer, 0, 8, 0);
    fs.closeSync(fd);
    if (count < 3) return false;
    const jpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const png = buffer.equals(Buffer.from([137,80,78,71,13,10,26,10]));
    return jpg || png;
  } catch (_) { return false; }
}
function createAdminRouter({db, upload, removeUploadedFile, requireAuth, requireAdmin, bcrypt, uploadsDir}) {
  const router = express.Router();
  router.use(requireAuth, requireAdmin);
  const error = (res, err) => {
    console.error('[admin]', err);
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({message: 'Tên hoặc email này đã tồn tại.'});
    if (err.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({message: 'Dữ liệu đang được sử dụng, không thể xóa.'});
    return res.status(500).json({message: 'Lỗi máy chủ, vui lòng kiểm tra MySQL hoặc thử lại.'});
  };
  const cleanUpload = file => removeUploadedFile(file);
  function oldImageCleanup(url) {
    if (!url || !/^\/uploads\/[a-zA-Z0-9._-]+$/.test(url)) return;
    const filename = path.basename(url);
    fs.unlink(path.join(uploadsDir, filename), () => {});
  }
  function recipeBody(req, res) {
    const title = textValue(req.body?.title, 150);
    const description = textValue(req.body?.description ?? '', 4000);
    const instructions = textValue(req.body?.instructions, 20000);
    const ingredients = parseRecipeIngredients(req.body || {});
    const imageUrl = textValue(req.body?.image_url ?? '', 255);
    const cookingMethod = String(req.body?.cooking_method || '').trim();
    const vegetarianRaw = String(req.body?.is_vegetarian ?? '0');
    const vegetarianOk = vegetarianRaw === '0' || vegetarianRaw === '1';
    if (!vegetarianOk || !title || !instructions || description === null || !ingredients || imageUrl === null || !validImageUrl(imageUrl) || !validCookingMethod(cookingMethod)) {
      cleanUpload(req.file);
      res.status(400).json({message: 'Nhập tên, cách làm, ít nhất một nguyên liệu, danh mục chế biến và URL ảnh hợp lệ.'});
      return null;
    }
    if (req.file && !isRealImage(req.file)) {
      cleanUpload(req.file);
      res.status(400).json({message: 'Nội dung file không phải ảnh JPG/PNG hợp lệ.'});
      return null;
    }
    return {title, description, instructions, ingredients, imageUrl, cookingMethod, isVegetarian: Number(vegetarianRaw)};
  }
  async function verifyIngredientIds(conn, ingredients) {
    const [rows] = await conn.query('SELECT id FROM ingredients WHERE id IN (?)', [ingredients.map(i => i.id)]);
    return rows.length === ingredients.length;
  }

  // Upload một ảnh minh họa từng bước. Chỉ Admin đã đăng nhập được phép.
  router.post('/guide-images', upload.single('guideImage'), (req, res) => {
    if (!req.file || !isRealImage(req.file)) {
      cleanUpload(req.file);
      return res.status(400).json({message: 'Hãy chọn ảnh JPG/PNG hợp lệ (tối đa 4 MB).'});
    }
    return res.status(201).json({image_url: `/uploads/${req.file.filename}`});
  });

  // Lưu bài hướng dẫn chi tiết (nhiều cách nấu, từng bước, ảnh và mục lục).
  // Dùng riêng một API để không làm ảnh hưởng thao tác thêm/sửa món hiện có.
  router.put('/recipes/:id/guide', async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({message: 'ID món ăn không hợp lệ.'});
    const body = req.body || {};
    const intro = body.introduction;
    const methods = body.methods;
    const prep = body.prep_minutes;
    const cook = body.cook_minutes;
    const servings = body.servings;
    const difficulty = body.difficulty;
    const minutesOk = n => Number.isInteger(n) && n >= 0 && n <= 1440;
    const stringOk = (s, limit) => typeof s === 'string' && s.length <= limit;
    const methodOk = m => m && stringOk(m.title, 160) && !!m.title.trim() &&
      stringOk(m.introduction || '', 3000) && stringOk(m.ingredients_text || '', 5000) &&
      Array.isArray(m.steps) && m.steps.length >= 1 && m.steps.length <= 30 &&
      m.steps.every(s => s && stringOk(s.title || '', 200) &&
        stringOk(s.description, 10000) && !!s.description.trim() &&
        stringOk(s.image_url || '', 255) && validImageUrl(s.image_url || '') &&
        stringOk(s.caption || '', 300));
    if (!minutesOk(prep) || !minutesOk(cook) || !stringOk(servings, 60) ||
        !['Dễ', 'Trung bình', 'Khó'].includes(difficulty) ||
        !stringOk(intro, 6000) || !Array.isArray(methods) ||
        methods.length < 1 || methods.length > 12 || !methods.every(methodOk)) {
      return res.status(400).json({message: 'Dữ liệu hướng dẫn chưa hợp lệ. Hãy nhập ít nhất một cách nấu và một bước có nội dung.'});
    }
    const json = JSON.stringify({introduction: intro, methods});
    if (Buffer.byteLength(json, 'utf8') > 120000) {
      return res.status(400).json({message: 'Nội dung hướng dẫn vượt giới hạn 120 KB.'});
    }
    try {
      const [exists] = await db.query('SELECT id FROM recipes WHERE id=? LIMIT 1',[id]);
      if (!exists.length) return res.status(404).json({message: 'Món ăn không tồn tại.'});
      await db.query(`
        INSERT INTO recipe_guides
          (recipe_id, prep_minutes, cook_minutes, servings, difficulty, guide_json)
        VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          prep_minutes=VALUES(prep_minutes),
          cook_minutes=VALUES(cook_minutes),
          servings=VALUES(servings),
          difficulty=VALUES(difficulty),
          guide_json=VALUES(guide_json)
      `, [id, prep, cook, servings.trim(), difficulty, json]);
      return res.json({message: 'Đã lưu đầy đủ hướng dẫn nấu ăn và các hình minh họa.'});
    } catch (err) { return error(res, err); }
  });

  router.get('/me', (req, res) => res.json({data: req.user}));
  router.get(['/stats', '/stats/full'], async (_req, res) => {
    try {
      const [rows] = await db.query(`
        SELECT (SELECT COUNT(*) FROM recipes) AS recipes,
               (SELECT COUNT(*) FROM ingredients) AS ingredients,
               (SELECT COUNT(*) FROM users) AS users,
               (SELECT COUNT(*) FROM reviews) AS reviews,
               (SELECT COUNT(*) FROM recipe_views) AS views,
               (SELECT ROUND(AVG(rating), 1) FROM reviews) AS avg_rating`);
      const [recent] = await db.query('SELECT id, title, created_at FROM recipes ORDER BY id DESC LIMIT 5');
      const [topViewed] = await db.query(`SELECT r.id,r.title,COUNT(v.id) AS views FROM recipes r
        JOIN recipe_views v ON v.recipe_id=r.id GROUP BY r.id,r.title ORDER BY views DESC,r.id DESC LIMIT 5`);
      const [topRated] = await db.query(`SELECT r.id,r.title,ROUND(AVG(v.rating),1) AS average,COUNT(*) AS reviews
        FROM recipes r JOIN reviews v ON v.recipe_id=r.id GROUP BY r.id,r.title
        ORDER BY average DESC,reviews DESC LIMIT 5`);
      res.json({...rows[0], recent, topViewed, topRated});
    } catch (err) { error(res, err); }
  });

  // MÓN ĂN: liệt kê, chi tiết, thêm, sửa, xóa + liên kết nguyên liệu (transaction).
  router.get('/recipes', async (req, res) => {
    const p = parsePage(req);
    const where = p.search ? 'WHERE r.title LIKE ?' : '';
    const params = p.search ? [`%${p.search}%`] : [];
    try {
      const [counts] = await db.query(`SELECT COUNT(*) AS n FROM recipes r ${where}`, params);
      const [rows] = await db.query(`
        SELECT r.id, r.title, r.description, r.image_url, r.created_at, r.cooking_method, r.is_vegetarian,
               (SELECT COUNT(*) FROM recipe_ingredients ri WHERE ri.recipe_id = r.id) AS ingredient_count,
               (SELECT ROUND(AVG(v.rating),1) FROM reviews v WHERE v.recipe_id = r.id) AS avg_rating
        FROM recipes r ${where} ORDER BY r.id DESC LIMIT ? OFFSET ?`, [...params, p.limit, p.offset]);
      res.json(paginate(rows, counts[0].n, p));
    } catch (err) { error(res, err); }
  });
  router.get('/recipes/:id', async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({message: 'ID món ăn không hợp lệ.'});
    try {
      const [recipes] = await db.query('SELECT * FROM recipes WHERE id = ?', [id]);
      if (!recipes.length) return res.status(404).json({message: 'Không tìm thấy món ăn.'});
      const [ingredients] = await db.query(`SELECT i.id, i.name, ri.quantity, ri.is_optional, ri.alternative_group
        FROM recipe_ingredients ri JOIN ingredients i ON i.id=ri.ingredient_id
        WHERE ri.recipe_id=? ORDER BY i.name`, [id]);
      const [guideRows] = await db.query(
        'SELECT prep_minutes,cook_minutes,servings,difficulty,guide_json FROM recipe_guides WHERE recipe_id=?', [id]
      );
      res.json({data: {...recipes[0], ingredients, guide: guideRows.length ? readStoredGuide(guideRows[0]) : null}});
    } catch (err) { error(res, err); }
  });
  router.post('/recipes', upload.single('recipeImage'), async (req, res) => {
    const body = recipeBody(req, res);
    if (!body) return;
    let conn;
    try {
      conn = await db.getConnection();
      await conn.beginTransaction();
      if (!(await verifyIngredientIds(conn, body.ingredients))) {
        await conn.rollback(); cleanUpload(req.file);
        return res.status(400).json({message: 'Có nguyên liệu không tồn tại trong CSDL.'});
      }
      const image = req.file ? `/uploads/${req.file.filename}` : (body.imageUrl || null);
      const [result] = await conn.query('INSERT INTO recipes (title,description,instructions,image_url,cooking_method,is_vegetarian) VALUES (?,?,?,?,?,?)',
        [body.title,body.description,body.instructions,image,body.cookingMethod,body.isVegetarian]);
      await conn.query('INSERT INTO recipe_ingredients (recipe_id,ingredient_id,quantity,is_optional,alternative_group) VALUES ?',
        [body.ingredients.map(i => [result.insertId,i.id,i.quantity || null,i.is_optional,i.alternative_group])]);
      await conn.commit();
      res.status(201).json({message: 'Đã thêm món ăn và nguyên liệu.', id: result.insertId});
    } catch (err) {
      if (conn) await conn.rollback().catch(() => {});
      cleanUpload(req.file); error(res, err);
    } finally { if (conn) conn.release(); }
  });
  router.put('/recipes/:id', upload.single('recipeImage'), async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) { cleanUpload(req.file); return res.status(400).json({message:'ID món ăn không hợp lệ.'}); }
    const body = recipeBody(req, res);
    if (!body) return;
    let conn, previousImage;
    try {
      conn = await db.getConnection();
      await conn.beginTransaction();
      const [found] = await conn.query('SELECT image_url FROM recipes WHERE id=? FOR UPDATE', [id]);
      if (!found.length) {
        await conn.rollback(); cleanUpload(req.file);
        return res.status(404).json({message:'Món ăn không tồn tại.'});
      }
      previousImage = found[0].image_url;
      if (!(await verifyIngredientIds(conn, body.ingredients))) {
        await conn.rollback(); cleanUpload(req.file);
        return res.status(400).json({message:'Có nguyên liệu không tồn tại.'});
      }
      // Nếu không tải ảnh và không nhập URL mới, giữ ảnh cũ.
      const image = req.file ? `/uploads/${req.file.filename}` : (req.body?.remove_image === '1' ? null : (body.imageUrl || previousImage));
      await conn.query('UPDATE recipes SET title=?, description=?, instructions=?, image_url=?, cooking_method=?, is_vegetarian=? WHERE id=?',
        [body.title, body.description, body.instructions, image, body.cookingMethod, body.isVegetarian, id]);
      await conn.query('DELETE FROM recipe_ingredients WHERE recipe_id=?', [id]);
      await conn.query('INSERT INTO recipe_ingredients (recipe_id,ingredient_id,quantity,is_optional,alternative_group) VALUES ?',
        [body.ingredients.map(i => [id, i.id, i.quantity || null,i.is_optional,i.alternative_group])]);
      await conn.commit();
      if (previousImage && image !== previousImage) oldImageCleanup(previousImage);
      res.json({message:'Đã cập nhật món ăn và nguyên liệu.'});
    } catch (err) {
      if (conn) await conn.rollback().catch(() => {});
      cleanUpload(req.file); error(res, err);
    } finally {if (conn) conn.release();}
  });
  router.delete('/recipes/:id', async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({message: 'ID không hợp lệ.'});
    try {
      const [old] = await db.query('SELECT image_url FROM recipes WHERE id=?', [id]);
      if (!old.length) return res.status(404).json({message: 'Không tìm thấy món.'});
      // recipe_ingredients và reviews có FK ON DELETE CASCADE theo schema đã gửi.
      const [result] = await db.query('DELETE FROM recipes WHERE id=?', [id]);
      if (!result.affectedRows) return res.status(404).json({message:'Món đã bị xóa.'});
      oldImageCleanup(old[0].image_url);
      res.json({message: 'Đã xóa món ăn (các đánh giá liên quan cũng bị xóa).'});
    } catch (err) { error(res, err); }
  });


  // ===== QUẢN LÝ DỤNG CỤ BẾP =====
  router.get('/kitchen-tools', async (_req, res) => {
    try {
      const [rows] = await db.query(`SELECT t.*,
        (SELECT COUNT(*) FROM recipe_kitchen_tools rt WHERE rt.tool_id=t.id) AS recipe_count
        FROM kitchen_tools t ORDER BY t.category,t.name`);
      res.json({data:rows});
    } catch(err){ error(res,err); }
  });

  function kitchenToolFields(req, res) {
    const names = [['name',120],['category',60],['description',5000],
      ['usage_guide',10000],['cleaning_guide',10000],['safety_notes',10000]];
    const data = {};
    for (const [field, max] of names) {
      const value = textValue(req.body?.[field] ?? '',max);
      if (value===null || (['name','category'].includes(field) && !value)) {
        removeUploadedFile(req.file);
        res.status(400).json({message:'Thông tin dụng cụ không hợp lệ hoặc quá dài.'});
        return null;
      }
      data[field] = value;
    }
    const url = textValue(req.body?.image_url ?? '', 255);
    if (url === null || !validImageUrl(url) || (req.file && !isRealImage(req.file))) {
      removeUploadedFile(req.file);
      res.status(400).json({message:'Ảnh phải là JPG/PNG thật hoặc URL ảnh hợp lệ.'});
      return null;
    }
    data.image_url=url||null;
    return data;
  }

  router.post('/kitchen-tools', upload.single('toolImage'), async (req,res) => {
    const d=kitchenToolFields(req,res); if(!d)return;
    try {
      const image=req.file?`/uploads/${req.file.filename}`:d.image_url;
      const [result]=await db.query(`INSERT INTO kitchen_tools
        (name,category,description,usage_guide,cleaning_guide,safety_notes,image_url)
        VALUES (?,?,?,?,?,?,?)`,[d.name,d.category,d.description,d.usage_guide,d.cleaning_guide,d.safety_notes,image]);
      res.status(201).json({message:'Đã thêm dụng cụ.',id:result.insertId});
    } catch(err){ removeUploadedFile(req.file);error(res,err); }
  });

  router.put('/kitchen-tools/:id',upload.single('toolImage'),async(req,res)=>{
    const id=positiveId(req.params.id);
    if(!id){removeUploadedFile(req.file);return res.status(400).json({message:'ID không hợp lệ.'});}
    const d=kitchenToolFields(req,res);if(!d)return;
    try {
      const [rows]=await db.query('SELECT image_url FROM kitchen_tools WHERE id=?',[id]);
      if(!rows.length){removeUploadedFile(req.file);return res.status(404).json({message:'Dụng cụ không tồn tại.'});}
      const image=req.file?`/uploads/${req.file.filename}`:(req.body?.remove_image==='1'?null:(d.image_url||rows[0].image_url));
      await db.query(`UPDATE kitchen_tools SET name=?,category=?,description=?,usage_guide=?,
        cleaning_guide=?,safety_notes=?,image_url=? WHERE id=?`,
        [d.name,d.category,d.description,d.usage_guide,d.cleaning_guide,d.safety_notes,image,id]);
      if(image!==rows[0].image_url)oldImageCleanup(rows[0].image_url);
      res.json({message:'Đã sửa dụng cụ.'});
    } catch(err){removeUploadedFile(req.file);error(res,err);}
  });

  router.delete('/kitchen-tools/:id',async(req,res)=>{
    const id=positiveId(req.params.id);
    if(!id)return res.status(400).json({message:'ID không hợp lệ.'});
    try {
      const [rows]=await db.query('SELECT image_url FROM kitchen_tools WHERE id=?',[id]);
      if(!rows.length)return res.status(404).json({message:'Không tìm thấy dụng cụ.'});
      await db.query('DELETE FROM kitchen_tools WHERE id=?',[id]);
      oldImageCleanup(rows[0].image_url);
      res.json({message:'Đã xóa dụng cụ và các liên kết tới món ăn.'});
    }catch(err){error(res,err);}
  });

  router.get('/recipes/:id/kitchen-tools',async(req,res)=>{
    const id=positiveId(req.params.id);
    if(!id)return res.status(400).json({message:'ID món không hợp lệ.'});
    try {
      const [items]=await db.query('SELECT tool_id FROM recipe_kitchen_tools WHERE recipe_id=?',[id]);
      res.json({data:items.map(x=>Number(x.tool_id))});
    }catch(err){error(res,err);}
  });

  router.put('/recipes/:id/kitchen-tools',async(req,res)=>{
    const id=positiveId(req.params.id);
    const ids=req.body?.tool_ids;
    if(!id || !Array.isArray(ids)||ids.length>50 ||
       !ids.every(v=>Number.isSafeInteger(v)&&v>0) || new Set(ids).size!==ids.length)
      return res.status(400).json({message:'Danh sách dụng cụ không hợp lệ.'});
    let conn;
    try {
      conn=await db.getConnection();await conn.beginTransaction();
      const [r]=await conn.query('SELECT id FROM recipes WHERE id=? FOR UPDATE',[id]);
      if(!r.length){await conn.rollback();return res.status(404).json({message:'Món ăn không tồn tại.'});}
      if(ids.length){
        const [found]=await conn.query('SELECT id FROM kitchen_tools WHERE id IN (?)',[ids]);
        if(found.length!==ids.length){await conn.rollback();return res.status(400).json({message:'Có dụng cụ không tồn tại.'});}
      }
      await conn.query('DELETE FROM recipe_kitchen_tools WHERE recipe_id=?',[id]);
      if(ids.length) await conn.query('INSERT INTO recipe_kitchen_tools (recipe_id,tool_id) VALUES ?',
        [ids.map(toolId=>[id,toolId])]);
      await conn.commit();res.json({message:'Đã lưu dụng cụ cho món ăn.'});
    }catch(err){if(conn)await conn.rollback().catch(()=>{});error(res,err);}
    finally{if(conn)conn.release();}
  });

  // Chỉ liên kết từ khóa rất rõ ở TÊN món, không tự đoán cho tất cả công thức.
  router.post('/kitchen-tools/auto-map',async(_req,res)=>{
    try {
      const [result]=await db.query(`INSERT IGNORE INTO recipe_kitchen_tools (recipe_id,tool_id)
        SELECT r.id,t.id FROM recipes r JOIN kitchen_tools t ON
           (t.name='Nồi nấu ăn' AND (r.title LIKE '%canh%' OR r.title LIKE '%súp%' OR
             r.title LIKE '%cháo%' OR r.title LIKE 'Kho %' OR r.title LIKE '% kho' OR r.title LIKE '% kho %' OR r.title LIKE '%hầm%' OR r.title LIKE '%luộc%'))
        OR (t.name='Chảo chống dính' AND (r.title LIKE '%xào%' OR r.title LIKE '%chiên%' OR
             r.title LIKE '%rán%' OR r.title LIKE '%rang%' OR r.title LIKE '%áp chảo%'))
        OR (t.name='Nồi hấp' AND r.title LIKE '%hấp%')
        OR (t.name='Nồi chiên không dầu' AND r.title LIKE '%nồi chiên không dầu%')
        OR (t.name='Máy xay sinh tố' AND r.title LIKE '%sinh tố%')
        OR (t.name='Lò nướng' AND r.title LIKE '%lò nướng%')
        OR (t.name='Bếp nướng' AND r.title LIKE '%nướng%')
        OR (t.name='Nồi lẩu' AND r.title LIKE '%lẩu%')`);
      res.json({message:'Đã đề xuất liên kết theo tên món. Hãy vào Sửa món để kiểm tra.',inserted:Number(result.affectedRows)||0});
    }catch(err){error(res,err);}
  });
  // ===== HẾT QUẢN LÝ DỤNG CỤ =====

  // NGUYÊN LIỆU
  // Trang admin.html hiện tại tự tìm kiếm và phân trang ở trình duyệt,
  // vì vậy trả toàn bộ danh mục nguyên liệu, không chỉ 10 dòng đầu.
  router.get('/ingredients', async (req, res) => {
    try {
      const [rows] = await db.query(`SELECT i.id,i.name,i.image_url,i.created_at,
        (SELECT COUNT(*) FROM recipe_ingredients ri WHERE ri.ingredient_id=i.id) AS recipe_count
        FROM ingredients i ORDER BY i.name ASC`);
      res.json({data: rows, total: rows.length});
    } catch (err) {error(res, err);}
  });
  function ingredientBody(req, res) {
    const name = textValue(req.body?.name, 100);
    const imageUrl = textValue(req.body?.image_url ?? '', 255);
    if (!name || !validImageUrl(imageUrl)) {
      cleanUpload(req.file);
      res.status(400).json({message:'Tên nguyên liệu (tối đa 100 ký tự) và URL ảnh phải hợp lệ.'}); return null;
    }
    if (req.file && !isRealImage(req.file)) {
      cleanUpload(req.file); res.status(400).json({message:'Ảnh JPG/PNG không hợp lệ.'}); return null;
    }
    return {name,imageUrl};
  }
  router.post('/ingredients', upload.single('ingredientImage'), async (req, res) => {
    const body = ingredientBody(req,res);
    if (!body) return;
    const image = req.file ? `/uploads/${req.file.filename}` : body.imageUrl || null;
    try {
      const [result] = await db.query('INSERT INTO ingredients (name,image_url) VALUES (?,?)', [body.name,image]);
      res.status(201).json({message:'Đã thêm nguyên liệu.',id:result.insertId});
    } catch (err) {cleanUpload(req.file);error(res,err);}
  });
  router.put('/ingredients/:id', upload.single('ingredientImage'), async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) {cleanUpload(req.file);return res.status(400).json({message:'ID không hợp lệ.'});}
    const body = ingredientBody(req,res);
    if (!body) return;
    try {
      const [old] = await db.query('SELECT image_url FROM ingredients WHERE id=?', [id]);
      if (!old.length) {cleanUpload(req.file);return res.status(404).json({message:'Không tìm thấy nguyên liệu.'});}
      const image = req.file ? `/uploads/${req.file.filename}` : (req.body?.remove_image === '1' ? null : (body.imageUrl || old[0].image_url));
      await db.query('UPDATE ingredients SET name=?,image_url=? WHERE id=?', [body.name,image,id]);
      if (old[0].image_url && old[0].image_url !== image) oldImageCleanup(old[0].image_url);
      res.json({message:'Đã cập nhật nguyên liệu.'});
    } catch (err) {cleanUpload(req.file);error(res,err);}
  });
  router.delete('/ingredients/:id', async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({message:'ID không hợp lệ.'});
    try {
      const [rows] = await db.query(`SELECT i.image_url,
        (SELECT COUNT(*) FROM recipe_ingredients ri WHERE ri.ingredient_id=i.id) AS n
        FROM ingredients i WHERE i.id=?`, [id]);
      if (!rows.length) return res.status(404).json({message:'Nguyên liệu không tồn tại.'});
      if (Number(rows[0].n) > 0) return res.status(409).json({message:'Nguyên liệu đang có trong công thức. Hãy sửa các món liên quan trước khi xóa.'});
      const [deleted] = await db.query('DELETE FROM ingredients WHERE id=?', [id]);
      if (!deleted.affectedRows) return res.status(404).json({message:'Nguyên liệu đã bị xóa.'});
      oldImageCleanup(rows[0].image_url);
      res.json({message:'Đã xóa nguyên liệu.'});
    } catch (err) {error(res,err);}
  });

  // NGƯỜI DÙNG: không công khai password_hash; bảo vệ admin cuối cùng và tài khoản đang sử dụng.
  // Giao diện Admin hiện tại tự lọc/phân trang danh sách tài khoản.
  router.get('/users', async (req,res) => {
    try {
      const [rows] = await db.query(`SELECT u.id,u.username,u.full_name,u.phone,u.email,u.role,u.created_at,u.last_login_at,
        u.history_enabled,u.is_active,
        (SELECT COUNT(*) FROM recipe_views rv WHERE rv.user_id=u.id) AS view_count,
        (SELECT COUNT(*) FROM reviews v WHERE v.user_id=u.id) AS review_count
        FROM users u ORDER BY u.id DESC`);
      res.json({data: rows, total: rows.length});
    } catch (err) {error(res,err);}
  });
  // Hồ sơ + lịch sử theo dõi của một tài khoản (chỉ Admin được truy cập).
  router.get('/users/:id/activity', async (req,res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({message:'ID tài khoản không hợp lệ.'});
    try {
      const [found] = await db.query(`SELECT id,username,email,full_name,phone,role,created_at,last_login_at,history_enabled,is_active
        FROM users WHERE id=?`,[id]);
      if (!found.length) return res.status(404).json({message:'Không tìm thấy tài khoản.'});
      const [[viewCount],[reviewCount],[views],[reviews]] = await Promise.all([
        db.query('SELECT COUNT(*) AS n FROM recipe_views WHERE user_id=?',[id]),
        db.query('SELECT COUNT(*) AS n FROM reviews WHERE user_id=?',[id]),
        db.query(`SELECT v.id,v.recipe_id,r.title,v.viewed_at FROM recipe_views v
          JOIN recipes r ON r.id=v.recipe_id WHERE v.user_id=? ORDER BY v.id DESC LIMIT 100`,[id]),
        db.query(`SELECT v.id,v.recipe_id,r.title,v.rating,v.comment,v.created_at FROM reviews v
          JOIN recipes r ON r.id=v.recipe_id WHERE v.user_id=? ORDER BY v.id DESC LIMIT 100`,[id])
      ]);
      res.json({user:found[0],totalViews:viewCount[0].n,totalReviews:reviewCount[0].n,views,reviews});
    } catch(err){error(res,err);}
  });
  function validateUser(body, creation = false) {
    const username = textValue(body?.username,100);
    const email = textValue(body?.email,100);
    const fullName = textValue(body?.full_name ?? '',150);
    const phone = textValue(body?.phone ?? '',20);
    const role = body?.role;
    const isActive = body?.is_active !== false;
    const password = body?.password;
    if (!username || username.length < 3 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      fullName === null || phone === null || (phone && !/^[0-9+().\s-]{6,20}$/.test(phone)) ||
      !['user','admin'].includes(role) ||
      (creation && (typeof password !== 'string' || password.length < 8 || password.length > 72)) ||
      (!creation && password !== undefined && password !== '' && (typeof password !== 'string' || password.length < 8 || password.length > 72))) return null;
    return {username,email:email.toLowerCase(),fullName,phone,role,password,isActive};
  }
  router.post('/users', async (req,res) => {
    const body = validateUser(req.body,true);
    if (!body) return res.status(400).json({message:'Tên tối thiểu 3 ký tự, email hợp lệ, mật khẩu 8–72 ký tự và vai trò hợp lệ.'});
    try {
      const [existing] = await db.query('SELECT id FROM users WHERE username=? OR email=?', [body.username,body.email]);
      if (existing.length) return res.status(409).json({message:'Tên đăng nhập hoặc email đã tồn tại.'});
      const hash = await bcrypt.hash(body.password,10);
      const [result] = await db.query('INSERT INTO users (username,email,password_hash,role,full_name,phone,is_active) VALUES (?,?,?,?,?,?,?)',
        [body.username,body.email,hash,body.role,body.fullName || null,body.phone || null,body.isActive ? 1 : 0]);
      res.status(201).json({message:'Đã tạo tài khoản.',id:result.insertId});
    } catch (err) {error(res,err);}
  });
  router.put('/users/:id', async (req,res) => {
    const id = positiveId(req.params.id);
    const body = validateUser(req.body);
    if (!id || !body) return res.status(400).json({message:'Dữ liệu người dùng không hợp lệ.'});
    let conn;
    try {
      conn = await db.getConnection();
      await conn.beginTransaction();
      const [found] = await conn.query('SELECT id,role FROM users WHERE id=? FOR UPDATE', [id]);
      if (!found.length) {await conn.rollback();return res.status(404).json({message:'Không tìm thấy tài khoản.'});}
      if (id === Number(req.user.id) && (body.role !== 'admin' || !body.isActive)) {
        await conn.rollback();return res.status(403).json({message:'Không thể tự khóa hoặc hạ quyền tài khoản đang đăng nhập.'});
      }
      if (found[0].role === 'admin' && (body.role !== 'admin' || !body.isActive)) {
        const [admins] = await conn.query("SELECT id FROM users WHERE role='admin' AND is_active=1 AND id<>? FOR UPDATE", [id]);
        if (admins.length === 0) {await conn.rollback();return res.status(409).json({message:'Phải giữ lại ít nhất một Admin.'});}
      }
      const [existing] = await conn.query('SELECT id FROM users WHERE (username=? OR email=?) AND id<>? LIMIT 1',
        [body.username,body.email,id]);
      if (existing.length) {await conn.rollback();return res.status(409).json({message:'Tên đăng nhập/email đã có tài khoản khác dùng.'});}
      if (body.password) {
        const hash = await bcrypt.hash(body.password,10);
        await conn.query('UPDATE users SET username=?,email=?,role=?,full_name=?,phone=?,is_active=?,password_hash=? WHERE id=?',
          [body.username,body.email,body.role,body.fullName || null,body.phone || null,body.isActive ? 1 : 0,hash,id]);
      } else {
        await conn.query('UPDATE users SET username=?,email=?,role=?,full_name=?,phone=?,is_active=? WHERE id=?',
          [body.username,body.email,body.role,body.fullName || null,body.phone || null,body.isActive ? 1 : 0,id]);
      }
      await conn.commit();
      res.json({message:'Đã cập nhật tài khoản.'});
    } catch (err) {if (conn) await conn.rollback().catch(()=>{});error(res,err);}
    finally {if (conn) conn.release();}
  });
  router.delete('/users/:id', async (req,res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({message:'ID không hợp lệ.'});
    if (id === Number(req.user.id)) return res.status(403).json({message:'Không thể tự xóa tài khoản đang đăng nhập.'});
    let conn;
    try {
      conn = await db.getConnection();
      await conn.beginTransaction();
      const [found] = await conn.query('SELECT role FROM users WHERE id=? FOR UPDATE',[id]);
      if (!found.length) {await conn.rollback();return res.status(404).json({message:'Không tìm thấy người dùng.'});}
      if (found[0].role === 'admin') {
        const [admins] = await conn.query("SELECT id FROM users WHERE role='admin' AND is_active=1 AND id<>? FOR UPDATE", [id]);
        if (admins.length === 0) {await conn.rollback();return res.status(409).json({message:'Không thể xóa Admin cuối cùng.'});}
      }
      await conn.query('DELETE FROM users WHERE id=?',[id]);
      await conn.commit();
      res.json({message:'Đã xóa tài khoản và các đánh giá của tài khoản này.'});
    } catch (err) {if(conn) await conn.rollback().catch(()=>{});error(res,err);}
    finally {if(conn) conn.release();}
  });


  // Tương thích biểu mẫu sửa họ tên/SĐT của Admin phiên bản trước.
  router.patch('/users/:id', async (req,res) => {
    const id = positiveId(req.params.id);
    const fullName = textValue(req.body?.full_name ?? '', 150);
    const phone = textValue(req.body?.phone ?? '', 20);
    if (!id || fullName === null || phone === null ||
        (phone && !/^[0-9+().\s-]{6,20}$/.test(phone))) {
      return res.status(400).json({message:'Họ tên hoặc số điện thoại không hợp lệ.'});
    }
    try {
      const [result] = await db.query(
        'UPDATE users SET full_name=?,phone=? WHERE id=?',
        [fullName || null,phone || null,id]);
      if (!result.affectedRows) return res.status(404).json({message:'Không tìm thấy tài khoản.'});
      res.json({message:'Cập nhật hồ sơ thành công.'});
    } catch (err) {error(res,err);}
  });

  // ĐÁNH GIÁ: xem và xóa bình luận/đánh giá vi phạm, không sửa ý kiến của người dùng.
  router.get('/reviews', async (req,res) => {
    const p = parsePage(req);
    const where = p.search ? 'WHERE u.username LIKE ? OR r.title LIKE ? OR v.comment LIKE ?' : '';
    const params = p.search ? Array(3).fill(`%${p.search}%`) : [];
    try {
      const [counts] = await db.query(`SELECT COUNT(*) AS n FROM reviews v
        JOIN users u ON u.id=v.user_id JOIN recipes r ON r.id=v.recipe_id ${where}`,params);
      const [rows] = await db.query(`SELECT v.id,v.rating,v.comment,v.created_at,
        v.user_id,u.username,v.recipe_id,r.title AS recipe_title FROM reviews v
        JOIN users u ON u.id=v.user_id JOIN recipes r ON r.id=v.recipe_id
        ${where} ORDER BY v.id DESC LIMIT ? OFFSET ?`, [...params,p.limit,p.offset]);
      res.json(paginate(rows,counts[0].n,p));
    } catch(err) {error(res,err);}
  });
  router.delete('/reviews/:id', async (req,res) => {
    const id = positiveId(req.params.id);
    if (!id) return res.status(400).json({message:'ID không hợp lệ.'});
    try {
      const [result] = await db.query('DELETE FROM reviews WHERE id=?',[id]);
      if (!result.affectedRows) return res.status(404).json({message:'Không tìm thấy đánh giá.'});
      res.json({message:'Đã xóa đánh giá.'});
    } catch(err) {error(res,err);}
  });
  // =====================================================
  // NHẬP HÀNG LOẠT / DUYỆT MÓN TỪ DỮ LIỆU JSON
  // Bản nháp tách khỏi recipes: không hiển thị công khai.
  // =====================================================

  function checkDraft(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const sourceId = String(d.source_id || '').trim();
    const title = String(d.title || '').trim();
    const category = String(d.category || '').trim();
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(sourceId) ||
        title.length < 2 || title.length > 150 || category.length > 100 ||
        !Array.isArray(d.ingredients) || d.ingredients.length < 1 || d.ingredients.length > 60) return null;
    const ingredients = [];
    for (const ingredient of d.ingredients) {
      const name = String(ingredient?.name || '').trim();
      const unit = String(ingredient?.unit || '').trim();
      const qty = ingredient?.quantity;
      if (!name || name.length > 100 || unit.length > 35 ||
          (qty != null && qty !== '' && (!Number.isFinite(Number(qty)) || Number(qty) < 0))) return null;
      ingredients.push({name, quantity: qty ?? '', unit});
    }
    return {sourceId, title, category, ingredients};
  }

  router.post('/import-drafts/batch', async (req, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items) || !items.length || items.length > 20) {
      return res.status(400).json({message: 'Mỗi lần nhập từ 1 đến 20 món.'});
    }
    const checked = items.map(checkDraft);
    if (checked.some(x => !x) || new Set(checked.map(x => x.sourceId)).size !== checked.length) {
      return res.status(400).json({message: 'Có món không hợp lệ hoặc trùng mã nguồn trong lô.'});
    }
    let conn;
    try {
      conn = await db.getConnection();
      await conn.beginTransaction();
      let inserted = 0;
      for (const x of checked) {
        const [r] = await conn.query(
          `INSERT IGNORE INTO yummyday_import_drafts
           (source_id,title,category,ingredients_json,review_status,source_name)
           VALUES (?,?,?,?,'cho_duyet','PTIT-KLTN')`,
          [x.sourceId, x.title, x.category, JSON.stringify(x.ingredients)]
        );
        inserted += r.affectedRows;
      }
      await conn.commit();
      res.json({inserted, skipped: checked.length - inserted});
    } catch (err) {
      if (conn) await conn.rollback().catch(() => {});
      error(res, err);
    } finally {
      if (conn) conn.release();
    }
  });

  router.get('/import-drafts', async (req, res) => {
    const p = parsePage(req);
    const status = String(req.query.status || 'cho_duyet');
    if (!['all', 'cho_duyet', 'da_duyet', 'bo_qua'].includes(status)) {
      return res.status(400).json({message: 'Trạng thái không hợp lệ.'});
    }
    const conditions = [];
    const values = [];
    if (status !== 'all') { conditions.push('d.review_status = ?'); values.push(status); }
    if (p.search) { conditions.push('(d.title LIKE ? OR d.source_id LIKE ?)'); values.push(`%${p.search}%`, `%${p.search}%`); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    try {
      const [counts] = await db.query(`SELECT COUNT(*) AS n FROM yummyday_import_drafts d ${where}`, values);
      const [rows] = await db.query(
        `SELECT d.source_id, d.title, d.category, d.review_status,
                p.recipe_id AS published_recipe_id,
                v.source_id AS has_saved_content
         FROM yummyday_import_drafts d
         LEFT JOIN yummyday_import_publications p ON p.source_id = d.source_id
         LEFT JOIN yummyday_review_payloads v ON v.source_id = d.source_id
         ${where} ORDER BY d.source_id ASC LIMIT ? OFFSET ?`,
        [...values, p.limit, p.offset]
      );
      res.json(paginate(rows, counts[0].n, p));
    } catch (err) { error(res, err); }
  });

  // 54 món lưu nháp: xem nội dung gốc và ảnh chỉ dành cho Admin.
  // Ảnh lưu tại thư mục dự án/anh_minh_hoa/dishXXXX.jpg, chưa xuất bản công khai.
  const stagedPhotoPath = sourceId => {
    if (!/^dish\d{3,30}$/.test(sourceId)) return null;
    const candidate = path.join(__dirname, 'anh_minh_hoa', `${sourceId}.jpg`);
    try {
      const stat = fs.statSync(candidate);
      if (!stat.isFile() || stat.size < 4 || stat.size > 4 * 1024 * 1024) return null;
      const fd = fs.openSync(candidate, 'r');
      const sig = Buffer.alloc(3);
      try { fs.readSync(fd, sig, 0, 3, 0); } finally { fs.closeSync(fd); }
      return sig[0] === 255 && sig[1] === 216 && sig[2] === 255 ? candidate : null;
    } catch { return null; }
  };

  router.get('/import-drafts/:sourceId/review-image', async (req, res) => {
    const sourceId = req.params.sourceId;
    if (!/^dish\d{3,30}$/.test(sourceId)) return res.status(400).json({message:'Mã món không hợp lệ.'});
    try {
      const [rows] = await db.query('SELECT source_id FROM yummyday_review_payloads WHERE source_id=? LIMIT 1', [sourceId]);
      if (!rows.length) return res.status(404).json({message:'Chưa có ảnh lưu nháp.'});
      const filepath = stagedPhotoPath(sourceId);
      if (!filepath) return res.status(404).json({message:'Không tìm thấy ảnh trong anh_minh_hoa.'});
      res.set('Cache-Control', 'private, no-store');
      res.type('image/jpeg');
      return res.sendFile(filepath);
    } catch (err) { return error(res, err); }
  });

  // Chỉnh sửa nội dung đang chờ duyệt; chỉ cập nhật bảng nháp và payload.
  // Không tạo recipes, không đưa ảnh vào uploads, không xuất bản.
  router.put('/import-drafts/:sourceId/review-payload', async (req, res) => {
    const sourceId = req.params.sourceId;
    if (!/^dish\d{3,30}$/.test(sourceId)) return res.status(400).json({message:'Mã món không hợp lệ.'});
    const x = req.body || {};
    const intro = typeof x.introduction === 'string' ? x.introduction.trim() : '';
    const prep = x.prep_minutes, cook = x.cook_minutes;
    const servings = typeof x.servings === 'string' ? x.servings.trim() : '';
    const diff = x.difficulty;
    const ingredients = Array.isArray(x.ingredients) ? x.ingredients : [];
    const steps = Array.isArray(x.steps) ? x.steps : [];
    if (intro.length > 3000 || !Number.isInteger(prep) || prep < 0 || prep > 1440 ||
        !Number.isInteger(cook) || cook < 0 || cook > 1440 ||
        !servings || servings.length > 60 || !['Dễ','Trung bình','Khó'].includes(diff) ||
        ingredients.length < 1 || ingredients.length > 60 ||
        ingredients.some(i => !i || typeof i.name !== 'string' || !i.name.trim() || i.name.trim().length > 100 ||
          typeof i.quantity !== 'string' || i.quantity.trim().length > 50 ||
          typeof i.unit !== 'string' || i.unit.length > 35) ||
        steps.length < 2 || steps.length > 25 || steps.some(s => !s || typeof s.title !== 'string' ||
          s.title.trim().length > 150 || typeof s.description !== 'string' ||
          s.description.trim().length < 25 || s.description.length > 5000)) {
      return res.status(400).json({message:'Dữ liệu nháp chưa hợp lệ: hãy kiểm tra nguyên liệu, thời gian và ít nhất 2 bước nấu.'});
    }
    let conn;
    try {
      conn = await db.getConnection();
      await conn.beginTransaction();
      const [drafts] = await conn.query('SELECT source_id,review_status FROM yummyday_import_drafts WHERE source_id=? FOR UPDATE',[sourceId]);
      if (!drafts.length || drafts[0].review_status !== 'cho_duyet') {
        await conn.rollback();
        return res.status(409).json({message:'Chỉ sửa được món đang chờ duyệt.'});
      }
      const [stored] = await conn.query('SELECT payload_json FROM yummyday_review_payloads WHERE source_id=? FOR UPDATE',[sourceId]);
      if (!stored.length) {
        await conn.rollback();
        return res.status(404).json({message:'Món này chưa có dữ liệu chi tiết đã lưu.'});
      }
      const payload = JSON.parse(stored[0].payload_json);
      const oldGuide = payload.guide && typeof payload.guide === 'object' ? payload.guide : {};
      const oldMethod = Array.isArray(oldGuide.methods) && oldGuide.methods[0] ? oldGuide.methods[0] : {};
      const oldSteps = Array.isArray(oldMethod.steps) ? oldMethod.steps : [];
      const cleanIngredients = ingredients.map(i => ({name:i.name.trim(), quantity:i.quantity.trim(),unit:i.unit.trim()}));
      const cleanSteps = steps.map((s,idx) => ({
        title:s.title.trim(), description:s.description.trim(),
        image_url: oldSteps[idx]?.image_url || '',caption:oldSteps[idx]?.caption || ''
      }));
      payload.description = intro;
      payload.ingredients = cleanIngredients;
      payload.instructions = cleanSteps.map((s,i) => `Bước ${i+1}. ${s.title}: ${s.description}`).join('\n\n');
      payload.guide = {
        ...oldGuide, introduction:intro,prep_minutes:prep,cook_minutes:cook,
        servings,difficulty:diff,methods:[{
          ...oldMethod, title:oldMethod.title || `Cách 1. ${payload.title}`,
          ingredients_text:cleanIngredients.map(i => `${i.name}: ${[i.quantity,i.unit].filter(Boolean).join(' ')}`).join('\n'),
          steps:cleanSteps
        },...(Array.isArray(oldGuide.methods) ? oldGuide.methods.slice(1) : [])]
      };
      await conn.query('UPDATE yummyday_import_drafts SET ingredients_json=? WHERE source_id=?',[
        JSON.stringify(cleanIngredients),sourceId
      ]);
      await conn.query(`UPDATE yummyday_review_payloads
        SET payload_json=?,verification_status='da_bien_tap' WHERE source_id=?`,
        [JSON.stringify(payload),sourceId]);
      await conn.commit();
      return res.json({message:'Đã lưu các chỉnh sửa vào bản nháp. Món chưa được xuất bản.'});
    } catch (err) {
      if (conn) await conn.rollback().catch(()=>{});
      return error(res, err);
    } finally { if (conn) conn.release(); }
  });

  router.get('/import-drafts/:sourceId', async (req, res) => {
    const sourceId = req.params.sourceId;
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(sourceId)) return res.status(400).json({message: 'Mã nguồn không hợp lệ.'});
    try {
      const [rows] = await db.query(
        `SELECT d.source_id, d.title, d.category, d.ingredients_json,
                d.review_status, p.recipe_id AS published_recipe_id
         FROM yummyday_import_drafts d
         LEFT JOIN yummyday_import_publications p ON p.source_id = d.source_id
         WHERE d.source_id = ? LIMIT 1`, [sourceId]
      );
      if (!rows.length) return res.status(404).json({message: 'Không tìm thấy bản nháp.'});
      const {ingredients_json, ...draft} = rows[0];
      const [saved] = await db.query(`SELECT payload_json,source_url,image_kind,verification_status
        FROM yummyday_review_payloads WHERE source_id=? LIMIT 1`,[sourceId]);
      let review = null;
      if (saved.length) {
        const payload = JSON.parse(saved[0].payload_json);
        const guide = payload.guide || {};
        const firstMethod = Array.isArray(guide.methods) ? guide.methods[0] : null;
        review = {
          introduction: guide.introduction || payload.description || '',
          prep_minutes: guide.prep_minutes ?? 15,
          cook_minutes: guide.cook_minutes ?? 20,
          servings: guide.servings || '2 người',
          difficulty: guide.difficulty || 'Dễ',
          steps: Array.isArray(firstMethod?.steps) ? firstMethod.steps.map(s => ({
            title: String(s.title || ''),description: String(s.description || '')
          })) : [],
          source_url:saved[0].source_url || '',
          image_kind:saved[0].image_kind || '',
          verification_status:saved[0].verification_status || 'chua_xac_minh',
          image_available:!!stagedPhotoPath(sourceId)
        };
      }
      return res.json({data: {...draft, ingredients: JSON.parse(ingredients_json), review}});
    } catch (err) { error(res, err); }
  });

  router.post('/import-drafts/:sourceId/skip', async (req, res) => {
    const sourceId = req.params.sourceId;
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(sourceId)) return res.status(400).json({message: 'Mã không hợp lệ.'});
    try {
      const [result] = await db.query(
        `UPDATE yummyday_import_drafts SET review_status = 'bo_qua'
         WHERE source_id = ? AND review_status = 'cho_duyet'`, [sourceId]
      );
      if (!result.affectedRows) return res.status(409).json({message: 'Món không ở trạng thái chờ duyệt.'});
      res.json({message: 'Đã chuyển vào danh sách bỏ qua.'});
    } catch (err) { error(res, err); }
  });

  router.post('/import-drafts/:sourceId/reopen', async (req, res) => {
    const sourceId = req.params.sourceId;
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(sourceId)) return res.status(400).json({message: 'Mã không hợp lệ.'});
    try {
      const [result] = await db.query(
        `UPDATE yummyday_import_drafts SET review_status = 'cho_duyet'
         WHERE source_id = ? AND review_status = 'bo_qua'`, [sourceId]
      );
      if (!result.affectedRows) return res.status(409).json({message: 'Không thể khôi phục bản nháp.'});
      res.json({message: 'Đã đưa món trở lại danh sách chờ duyệt.'});
    } catch (err) { error(res, err); }
  });

  router.post('/import-drafts/:sourceId/publish', upload.single('recipeImage'), async (req, res) => {
    const sourceId = req.params.sourceId;
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(sourceId)) {
      cleanUpload(req.file);
      return res.status(400).json({message: 'Mã nguồn không hợp lệ.'});
    }
    const introduction = String(req.body?.introduction || '').trim();
    const prep = Number(req.body?.prep_minutes);
    const cook = Number(req.body?.cook_minutes);
    const servings = String(req.body?.servings || '').trim();
    const difficulty = String(req.body?.difficulty || 'Dễ');
    const cookingMethod = String(req.body?.cooking_method || '').trim();
    const vegetarianRaw = String(req.body?.is_vegetarian ?? '0');
    if (!['0','1'].includes(vegetarianRaw)) {
      cleanUpload(req.file);
      return res.status(400).json({message:'Phân loại món chay không hợp lệ.'});
    }
    const isVegetarian = Number(vegetarianRaw);
    let steps;
    try { steps = JSON.parse(req.body?.steps_json || '[]'); } catch { steps = []; }
    const stepsOk = Array.isArray(steps) && steps.length >= 2 && steps.length <= 25 &&
      steps.every(s => s && typeof s.title === 'string' && s.title.trim().length <= 150 &&
        typeof s.description === 'string' && s.description.trim().length >= 25 && s.description.length <= 5000);
    const useStagedImage = req.body?.use_staged_image === '1';
    if ((!req.file && !useStagedImage) || (req.file && !isRealImage(req.file)) ||
        req.body?.review_confirmed !== 'yes' || !stepsOk || introduction.length > 3000 ||
        !Number.isInteger(prep) || prep < 0 || prep > 1440 ||
        !Number.isInteger(cook) || cook < 0 || cook > 1440 ||
        !servings || servings.length > 60 || !['Dễ','Trung bình','Khó'].includes(difficulty) ||
        !validCookingMethod(cookingMethod)) {
      cleanUpload(req.file);
      return res.status(400).json({message: 'Cần ảnh hợp lệ, xác nhận đã rà soát, ít nhất 2 bước nấu và thông tin món đầy đủ.'});
    }
    let conn;
    let stagedImageCopy = null;
    let recipeImageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    try {
      if (!req.file && useStagedImage) {
        // Dùng ảnh lưu nháp chỉ khi người quản trị chủ động chọn và xác nhận.
        const [saved] = await db.query('SELECT source_id FROM yummyday_review_payloads WHERE source_id=? LIMIT 1',[sourceId]);
        const localPhoto = saved.length ? stagedPhotoPath(sourceId) : null;
        if (!localPhoto) return res.status(400).json({message:'Thiếu ảnh minh họa, hãy tải ảnh JPG/PNG khác lên.'});
        const fileName = `review-${sourceId}-${Date.now()}-${require('crypto').randomBytes(4).toString('hex')}.jpg`;
        stagedImageCopy = path.join(uploadsDir, fileName);
        await fs.promises.copyFile(localPhoto, stagedImageCopy);
        recipeImageUrl = `/uploads/${fileName}`;
      }
      conn = await db.getConnection();
      await conn.beginTransaction();
      const [drafts] = await conn.query(
        'SELECT * FROM yummyday_import_drafts WHERE source_id = ? FOR UPDATE', [sourceId]
      );
      if (!drafts.length || drafts[0].review_status !== 'cho_duyet') {
        await conn.rollback(); cleanUpload(req.file);
        if (stagedImageCopy) await fs.promises.unlink(stagedImageCopy).catch(()=>{});
        return res.status(409).json({message: 'Bản nháp không còn ở trạng thái chờ duyệt.'});
      }
      const draft = drafts[0];
      const [same] = await conn.query('SELECT id FROM recipes WHERE title = ? LIMIT 1', [draft.title]);
      if (same.length) {
        await conn.rollback(); cleanUpload(req.file);
        if (stagedImageCopy) await fs.promises.unlink(stagedImageCopy).catch(()=>{});
        return res.status(409).json({message: 'Tên món đã tồn tại trong danh sách công khai. Hãy kiểm tra món trùng trước khi duyệt.'});
      }
      const ingredients = JSON.parse(draft.ingredients_json);
      if (!Array.isArray(ingredients) || !ingredients.length || ingredients.length > 60) throw new Error('Bản nháp thiếu nguyên liệu.');
      const ingredientLinks = new Map();
      for (const i of ingredients) {
        const name = String(i.name || '').trim();
        const qty = i.quantity === '' || i.quantity == null ? '' : String(i.quantity);
        const quantity = [qty, String(i.unit || '').trim()].filter(Boolean).join(' ');
        if (!name || name.length > 100 || quantity.length > 50) throw new Error('Có nguyên liệu hoặc định lượng không hợp lệ.');
        let [found] = await conn.query('SELECT id FROM ingredients WHERE name = ? ORDER BY id LIMIT 1', [name]);
        let ingredientId;
        if (found.length) ingredientId = found[0].id;
        else {
          const [newIngredient] = await conn.query('INSERT INTO ingredients (name,image_url) VALUES (?,NULL)', [name]);
          ingredientId = newIngredient.insertId;
        }
        // Một số món trong nguồn ghi cùng nguyên liệu nhiều lần;
        // gộp lại để không vi phạm khóa chính (recipe_id,ingredient_id).
        const prev = ingredientLinks.get(ingredientId);
        const combined = prev ? (quantity ? `${prev} + ${quantity}` : prev) : quantity;
        if (combined && combined.length > 50) throw new Error('Định lượng sau khi gộp quá dài: ' + name);
        ingredientLinks.set(ingredientId, combined || null);
      }
      const desc = introduction || `Hướng dẫn chế biến ${draft.title}.`;
      const textInstructions = steps.map((s, n) =>
        `Bước ${n + 1}${s.title.trim() ? ' – ' + s.title.trim() : ''}: ${s.description.trim()}`
      ).join('\n\n');
      const [result] = await conn.query(
        `INSERT INTO recipes (title,description,instructions,image_url,cooking_method,is_vegetarian)
         VALUES (?,?,?,?,?,?)`,
        [draft.title, desc, textInstructions, recipeImageUrl, cookingMethod, isVegetarian]
      );
      const recipeId = result.insertId;
      const links = [...ingredientLinks.entries()].map(([ingId, qty]) => [recipeId, ingId, qty]);
      await conn.query(
        'INSERT INTO recipe_ingredients (recipe_id,ingredient_id,quantity) VALUES ?', [links]
      );
      const guide = {
        introduction: desc,
        methods: [{
          title: `Cách 1. ${draft.title}`,
          introduction: '',
          ingredients_text: ingredients.map(i =>
            `${i.quantity === '' || i.quantity == null ? '' : i.quantity + ' '}${i.unit || ''} ${i.name}`.trim()
          ).join('\n'),
          steps: steps.map(s => ({title: s.title.trim(), description: s.description.trim(), image_url: '', caption: ''}))
        }]
      };
      await conn.query(
        `INSERT INTO recipe_guides
         (recipe_id,prep_minutes,cook_minutes,servings,difficulty,guide_json)
         VALUES (?,?,?,?,?,?)`,
        [recipeId, prep, cook, servings, difficulty, JSON.stringify(guide)]
      );
      await conn.query(
        'INSERT INTO yummyday_import_publications (source_id,recipe_id) VALUES (?,?)',
        [sourceId, recipeId]
      );
      await conn.query(
        `UPDATE yummyday_import_drafts SET review_status='da_duyet' WHERE source_id=?`, [sourceId]
      );
      await conn.commit();
      return res.status(201).json({message: 'Đã xuất bản và tạo công thức đầy đủ.', recipe_id: recipeId});
    } catch (err) {
      if (conn) await conn.rollback().catch(() => {});
      cleanUpload(req.file);
      if (stagedImageCopy) await fs.promises.unlink(stagedImageCopy).catch(()=>{});
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({message: 'Món hoặc nguyên liệu đã tồn tại. Hãy kiểm tra trùng lặp.'});
      }
      return error(res, err);
    } finally {
      if (conn) conn.release();
    }
  });

  return router;
}


// Bộ API quản trị: thống kê, CRUD món ăn, nguyên liệu, người dùng, đánh giá.
app.use('/api/admin', createAdminRouter({
  db, upload, removeUploadedFile, requireAuth, requireAdmin, bcrypt, uploadsDir
}));

// Chỉ Admin: nhập công thức nguồn TheMealDB vào bản nháp để duyệt, không dùng AI.
app.use('/api/admin/recipe-sources', createRecipeSourceRouter({db, requireAuth, requireAdmin}));

// YUMMYDAY_ADMIN_PRO_2026_V1 - Bổ sung API chỉ dành cho Admin, không thay đổi API cũ
require('./utils/yummyday-admin-pro-routes')(app, db, requireAuth, requireAdmin);
// YUMMYDAY_HOME_TODAY_V67
require('./utils/yummyday-home-today-v67').register(app,db,requireAuth,requireAdmin,ydTodayStore);


// YUMMYDAY_CONTACT_V1 — Đăng ký API liên hệ, bảo vệ Admin bằng xác thực hiện tại.
app.use('/api/contact', require('./yummyday-contact-routes')({db, requireAuth, requireAdmin}));

app.use((err, req, res, next) => {
  console.error(err);
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({message: 'Ảnh không được vượt quá 4MB.'});
  }
  res.status(400).json({message: err.message || 'Yêu cầu không hợp lệ.'});
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`YummyDay: http://localhost:${PORT}`));
}
module.exports = app;