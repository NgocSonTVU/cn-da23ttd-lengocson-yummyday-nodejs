'use strict';
// Dùng trong nội bộ Node.js, gọi FastAPI loopback. Nếu Python chưa chạy, trả null
// để server.js quay về thuật toán Node.js cũ và không làm hỏng trang gợi ý.
const URL = process.env.YUMMYDAY_FASTAPI_URL || 'http://127.0.0.1:8000/rank';
const MAX_WAIT_MS = 1800;

async function rankWithFastAPI(recipes, byRecipe, selected) {
  if (process.env.YUMMYDAY_FASTAPI_ENABLED === 'false') return null;
  if (typeof fetch !== 'function') return null;
  const input = recipes.map(recipe => ({
    id: Number(recipe.id),
    title: String(recipe.title),
    description: recipe.description || '',
    image_url: recipe.image_url || null,
    ingredients: (byRecipe.get(Number(recipe.id)) || []).map(item => ({
      ingredient_id: Number(item.ingredient_id),
      name: String(item.name || ''),
      is_optional: Boolean(Number(item.is_optional)),
      alternative_group: item.alternative_group == null ? null : String(item.alternative_group),
      quantity: item.quantity == null ? null : String(item.quantity)
    }))
  }));
  try {
    const response = await fetch(URL, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({ingredient_ids: selected, recipes: input}),
      signal: AbortSignal.timeout(MAX_WAIT_MS),
    });
    if (!response.ok) throw new Error('FastAPI returned HTTP ' + response.status);
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.data) || payload.data.length !== recipes.length) {
      throw new Error('FastAPI trả dữ liệu không hợp lệ');
    }
    const ids = new Set(recipes.map(r => Number(r.id)));
    const seen = new Set();
    if (!payload.data.every(r => r && Number.isInteger(Number(r.id)) && ids.has(Number(r.id))
        && !seen.has(Number(r.id)) && (seen.add(Number(r.id)), true)
        && typeof r.match_percent === 'number' && Array.isArray(r.missing_ingredients))) {
      throw new Error('FastAPI trả danh sách món không hợp lệ');
    }
    return payload.data;
  } catch (err) {
    // Không log dữ liệu người dùng, tránh log spam khi tắt FastAPI.
    if (process.env.YUMMYDAY_FASTAPI_DEBUG === 'true') {
      console.warn('[FastAPI] dùng thuật toán dự phòng:', err.message);
    }
    return null;
  }
}
module.exports = {rankWithFastAPI};
