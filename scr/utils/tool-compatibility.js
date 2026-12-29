'use strict';

/**
 * Gan du lieu dung cu cua cac mon vao ket qua goi y.
 * Khong gop dung cu vao phan tram nguyen lieu: 100% nguyen lieu van la 100%.
 * Neu nguoi dung KHONG chon dung cu, bo qua viec chan/xep hang theo dung cu.
 * Neu nguoi dung co chon, mon du nguyen lieu + du dung cu duoc uu tien.
 */
function applyToolCompatibility(recommendations, toolRows, selectedToolIds = []) {
  const selected = new Set((selectedToolIds || []).map(Number));
  const checked = selected.size > 0;
  const toolsByRecipe = new Map();

  for (const row of toolRows || []) {
    const recipeId = Number(row.recipe_id);
    const tool = {id:Number(row.tool_id), name:String(row.name || '')};
    const list = toolsByRecipe.get(recipeId) || [];
    if (!list.some(item => item.id === tool.id)) list.push(tool);
    toolsByRecipe.set(recipeId,list);
  }

  const result = recommendations.map(r => {
    const kitchenTools = toolsByRecipe.get(Number(r.id)) || [];
    const matched = kitchenTools.filter(t => selected.has(t.id));
    const missing = checked ? kitchenTools.filter(t => !selected.has(t.id)) : [];
    const incomplete = kitchenTools.length === 0;
    return {
      ...r,
      kitchen_tools:kitchenTools,
      tool_check_enabled:checked,
      total_tool_count:kitchenTools.length,
      matched_tool_count:checked ? matched.length : null,
      tool_match_percent:!checked || incomplete ? null : Math.round(100*matched.length/kitchenTools.length),
      matched_tools:checked ? matched : [],
      missing_tools:missing,
      tool_data_complete:!incomplete,
      can_cook_with_tools:checked ? (!incomplete && r.can_cook_now === true && missing.length === 0) : null,
    };
  });
  if (!checked) return result; // Bao toan thu tu FastAPI/Node hien tai.

  return result.sort((a,b) =>
    Number(b.can_cook_with_tools) - Number(a.can_cook_with_tools) ||
    Number(b.can_cook_now) - Number(a.can_cook_now) ||
    Number(a.recommendation_status === 'thieu_du_lieu') - Number(b.recommendation_status === 'thieu_du_lieu') ||
    Number(a.missing_count ?? a.missing_ingredients?.length ?? 0) - Number(b.missing_count ?? b.missing_ingredients?.length ?? 0) ||
    a.missing_tools.length - b.missing_tools.length ||
    b.match_percent - a.match_percent ||
    (b.tool_match_percent ?? -1) - (a.tool_match_percent ?? -1) ||
    a.title.localeCompare(b.title,'vi') ||
    Number(a.id) - Number(b.id)
  );
}

module.exports = {applyToolCompatibility};
