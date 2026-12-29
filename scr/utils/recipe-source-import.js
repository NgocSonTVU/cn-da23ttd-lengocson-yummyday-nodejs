'use strict';
// YummyDay TheMealDB source importer: staged drafts only, never auto publish.
// Node.js 18+ (global fetch), no additional npm packages required.
const MEAL_DB = 'https://www.themealdb.com/api/json/v1/1';
const MAX_BATCH = 3;
const inFlight = new Set();

function sourceIdFromMealId(value) {
  const id = String(value ?? '');
  if (!/^\d{1,8}$/.test(id) || Number(id) <= 0) return null;
  // Disjoint from legacy dish0001/dish4424 series; matches existing review editor's /^dish\d+$/.
  return `dish9${id.padStart(8, '0')}`;
}

function normalizeMeal(record) {
  if (!record || !sourceIdFromMealId(record.idMeal)) return null;
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const name = String(record[`strIngredient${i}`] || '').trim();
    if (!name) continue;
    const measure = String(record[`strMeasure${i}`] || '').trim();
    ingredients.push({name, measure});
  }
  const instructions = String(record.strInstructions || '').trim();
  if (ingredients.length < 2 || instructions.length < 80) return null;
  return {
    id: String(record.idMeal),
    title: String(record.strMeal || '').trim().slice(0, 150),
    category: String(record.strCategory || '').trim().slice(0, 100),
    area: String(record.strArea || '').trim().slice(0, 100),
    ingredients,
    instructions: instructions.slice(0, 13000),
    thumbnail: /^https:\/\//.test(record.strMealThumb || '') ? record.strMealThumb : ''
  };
}

function validateNormalized(data) {
  if (!data || typeof data !== 'object') throw new Error('Công thức nguồn không hợp lệ.');
  const s = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
  if (!s(data.title, 150) || !s(data.category, 100) || !s(data.description, 2900) ||
      !Number.isInteger(data.prep_minutes) || data.prep_minutes < 0 || data.prep_minutes > 1440 ||
      !Number.isInteger(data.cook_minutes) || data.cook_minutes < 0 || data.cook_minutes > 1440 ||
      !s(data.servings, 60) || !['Dễ', 'Trung bình', 'Khó'].includes(data.difficulty)) {
    throw new Error('Thông tin công thức nguồn chưa đầy đủ hoặc sai định dạng.');
  }
  if (!Array.isArray(data.ingredients) || data.ingredients.length < 2 || data.ingredients.length > 60 ||
      data.ingredients.some(i => !i || !s(i.name, 100) || typeof i.quantity !== 'string' ||
        i.quantity.length > 50 || typeof i.unit !== 'string' || i.unit.length > 35 ||
        `${i.quantity} ${i.unit}`.trim().length > 50)) {
    throw new Error('Nguyên liệu và định lượng chưa hợp lệ.');
  }
  const unique = new Set(data.ingredients.map(i => i.name.trim().toLocaleLowerCase('vi')));
  if (unique.size !== data.ingredients.length) throw new Error('Tên nguyên liệu nguồn bị trùng.');
  if (!Array.isArray(data.steps) || data.steps.length < 2 || data.steps.length > 25 ||
      data.steps.some(step => !step || !s(step.title, 150) || !s(step.description, 5000) || step.description.trim().length < 25)) {
    throw new Error('Hướng dẫn nguồn chưa đạt ít nhất hai bước cụ thể.');
  }
  return data;
}

async function getJson(url, timeout = 20000) {
  const resp = await fetch(url, {headers:{Accept:'application/json'},signal:AbortSignal.timeout(timeout)});
  if (!resp.ok) throw new Error(`Nguồn công thức trả về HTTP ${resp.status}.`);
  return resp.json();
}
async function getMeal(id) {
  const payload = await getJson(`${MEAL_DB}/lookup.php?i=${encodeURIComponent(id)}`);
  const meal = payload?.meals?.[0];
  return meal && String(meal.idMeal) === String(id) ? normalizeMeal(meal) : null;
}

// This fallback never pretends to translate or verify recipes. It preserves source facts.
function fromSource(meal) {
  const cleaned = String(meal.instructions || '').replace(/\r/g,'').trim();
  // Split at paragraph/sentence boundaries, then combine short fragments for meaningful steps.
  const fragments = cleaned.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map(x=>x.trim()).filter(Boolean);
  const steps=[];
  let buffer='';
  for(const fragment of fragments) {
    buffer = [buffer, fragment].filter(Boolean).join(' ');
    if(buffer.length >= 40) {
      steps.push({title:`Source step ${steps.length+1}`, description:buffer});
      buffer='';
    }
  }
  if(buffer) {
    if(steps.length) steps[steps.length-1].description += ' ' + buffer;
    else steps.push({title:'Source step 1',description:buffer});
  }
  // A large single sentence may be a valid instruction. Keep it, but reviewers need >= 2 steps.
  // Do not manufacture cooking instructions by making up steps.
  if(steps.length < 2) throw new Error('Nguồn chưa đủ 2 bước rõ ràng. Chọn món khác hoặc biên tập thủ công.');
  const ingredients=meal.ingredients.map(i => {
    const measure=String(i.measure || '').trim().replace(/\s+/g,' ');
    const match=measure.match(/^((?:\d+\s+)?\d+(?:[.,/]\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])\s*(.*)$/u);
    const quantity=match ? match[1].slice(0,40) : '';
    const unit=(match ? match[2] : measure).slice(0,35);
    return {name:i.name.slice(0,100),quantity,unit};
  });
  const payload={
    title:meal.title,category:meal.category || 'Chưa phân loại',
    description:`Công thức nguồn TheMealDB: ${meal.title}. Dữ liệu tiếng Anh, chưa qua biên tập tiếng Việt; vui lòng kiểm tra mọi thông số trước khi duyệt.`,
    prep_minutes:0,cook_minutes:0,servings:'Chưa xác định',difficulty:'Trung bình',
    ingredients,steps
  };
  return validateNormalized(payload);
}

function makePayload(meal, normalized) {
  const sourceId = sourceIdFromMealId(meal.id);
  const sourceUrl = `${MEAL_DB}/lookup.php?i=${encodeURIComponent(meal.id)}`;
  const notice = 'Giữ nguyên hướng dẫn tiếng Anh từ nguồn, chưa dịch hay kiểm chứng; thời gian 0 nghĩa là chưa xác định.';
  const intro = `${normalized.description.trim()}\n\nNguồn dữ liệu: TheMealDB (${sourceUrl}). ${notice} Cần người quản trị rà soát trước khi công khai.`.slice(0, 3000);
  const ing = normalized.ingredients.map(i => ({name:i.name.trim(),quantity:i.quantity.trim(),unit:i.unit.trim()}));
  const steps = normalized.steps.map(s => ({title:s.title.trim(),description:s.description.trim(),image_url:'',caption:''}));
  return {
    sourceId, sourceUrl, sourceName:'TheMealDB goc', title:normalized.title.trim(), category:normalized.category.trim(), ingredients:ing,
    payload:{source_id:sourceId,title:normalized.title.trim(),category:normalized.category.trim(),
      description:intro,source_url:sourceUrl,
      ingredients:ing,
      instructions:steps.map((s,i) => `Bước ${i+1}: ${s.title}\n${s.description}`).join('\n\n'),
      guide:{prep_minutes:normalized.prep_minutes,cook_minutes:normalized.cook_minutes,
        servings:normalized.servings.trim(),difficulty:normalized.difficulty,introduction:intro,
        methods:[{title:`Cách 1. ${normalized.title.trim()}`,introduction:'',
          ingredients_text:ing.map(i => `${i.name}: ${[i.quantity,i.unit].filter(Boolean).join(' ')}`).join('\n'),steps}]},
      verification_status:'chua_xac_minh',image_type:'chua_co_anh',
      notes:'Chưa có ảnh được cấp phép sử dụng; vui lòng tự kiểm tra và tải ảnh khi duyệt.'}
  };
}

async function insertDraft(db, item) {
  let conn;
  try {
    conn=await db.getConnection();
    await conn.beginTransaction();
    const [existing] = await conn.query('SELECT source_id FROM yummyday_import_drafts WHERE source_id=? LIMIT 1',[item.sourceId]);
    if (existing.length) {await conn.rollback();return 'duplicate';}
    const [same] = await conn.query('SELECT id FROM recipes WHERE title=? LIMIT 1',[item.title]);
    if (same.length) {await conn.rollback();return 'duplicate_title';}
    const [insert] = await conn.query(`INSERT IGNORE INTO yummyday_import_drafts
      (source_id,title,category,ingredients_json,review_status,source_name)
      VALUES (?,?,?,?,'cho_duyet',?)`,
      [item.sourceId,item.title,item.category,JSON.stringify(item.ingredients),item.sourceName]);
    if (!insert.affectedRows) {await conn.rollback();return 'duplicate';}
    await conn.query(`INSERT INTO yummyday_review_payloads
      (source_id,payload_json,source_url,image_filename,image_kind,verification_status)
      VALUES (?,?,?,'','chua_co_anh','chua_xac_minh')`,
      [item.sourceId,JSON.stringify(item.payload),item.sourceUrl]);
    await conn.commit();
    return 'inserted';
  } catch (err) {if (conn) await conn.rollback().catch(()=>{});throw err;}
  finally {if (conn) conn.release();}
}

function createRecipeSourceRouter({db,requireAuth,requireAdmin}) {
  const express = require('express');
  const router=express.Router();
  router.use(requireAuth,requireAdmin);
  router.get('/status', (_req,res) => {
    res.json({enabled:true,source:'TheMealDB',max_batch:MAX_BATCH,
      message:'Đang dùng nguồn TheMealDB. Không cần mô hình AI hay API Key.'});
  });
  router.get('/search', async (req,res) => {
    const q=String(req.query.q || '').trim();
    if (q.length<2 || q.length>60) return res.status(400).json({message:'Nhập từ 2 đến 60 ký tự tìm món ăn (ưu tiên tên tiếng Anh).'});
    try {
      const result=await getJson(`${MEAL_DB}/search.php?s=${encodeURIComponent(q)}`);
      const items=(result?.meals || []).slice(0, 20).map(m => ({
        id:String(m.idMeal || ''),title:String(m.strMeal || '').slice(0,150),
        category:String(m.strCategory || '').slice(0,100),
        thumbnail:/^https:\/\//.test(m.strMealThumb || '') ? m.strMealThumb : '',
        source_id:sourceIdFromMealId(m.idMeal)
      })).filter(m => m.source_id);
      res.json({data:items});
    } catch(err) {res.status(502).json({message:`Không kết nối được nguồn công thức: ${err.message}`});}
  });
  router.post('/import', async (req,res) => {
    const ids=req.body?.meal_ids;
    if (!Array.isArray(ids) || ids.length<1 || ids.length>MAX_BATCH ||
        ids.some(x => !sourceIdFromMealId(x)) || new Set(ids.map(String)).size!==ids.length) {
      return res.status(400).json({message:`Chỉ chọn 1-${MAX_BATCH} món hợp lệ, không lặp.`});
    }
    const actor=String(req.user.id);
    if (inFlight.has(actor)) return res.status(429).json({message:'Đang có lượt nhập công thức khác cho tài khoản này.'});
    inFlight.add(actor);
    const summary={inserted:0,skipped:0,failed:0,details:[]};
    try {
      for (const mealId of ids) {
        try {
          const sourceId=sourceIdFromMealId(mealId);
          const [existing]=await db.query('SELECT source_id FROM yummyday_import_drafts WHERE source_id=? LIMIT 1',[sourceId]);
          if (existing.length) {summary.skipped++;summary.details.push({meal_id:String(mealId),status:'Đã có bản nháp'});continue;}
          const meal=await getMeal(String(mealId));
          if (!meal) throw new Error('Nguồn không có đủ nguyên liệu hoặc hướng dẫn.');
          const [same]=await db.query('SELECT id FROM recipes WHERE title=? LIMIT 1',[meal.title]);
          if (same.length) {summary.skipped++;summary.details.push({meal_id:String(mealId),status:'Tên món đã xuất bản'});continue;}
          const recipe=fromSource(meal);
          const status=await insertDraft(db,makePayload(meal,recipe));
          if (status==='inserted') {summary.inserted++;summary.details.push({meal_id:meal.id,status:'Đã tạo bản nháp',title:recipe.title});}
          else {summary.skipped++;summary.details.push({meal_id:meal.id,status:'Bỏ qua món trùng'});}
        } catch (err) {
          console.error('[recipe source import]',String(mealId),err.message);
          summary.failed++;
          summary.details.push({meal_id:String(mealId),status:'Lỗi: '+String(err.message).slice(0,180)});
        }
      }
      res.json(summary);
    } finally {inFlight.delete(actor);}
  });
  return router;
}
module.exports={createRecipeSourceRouter,sourceIdFromMealId,normalizeMeal,validateNormalized,makePayload,fromSource};
