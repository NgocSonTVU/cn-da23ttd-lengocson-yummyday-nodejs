'use strict';

/**
 * Xep hang mon dua tren cac NHOM nguyen lieu bat buoc.
 * - Bat buoc thuong: AND.
 * - Cung alternative_group trong cung mot mon: OR, chi tinh mot nhom.
 * - is_optional: khong lam giam diem; co the dung de pha hoa.
 * Hoan toan giong hop dong output FastAPI, khi FastAPI khong duoc bat.
 */
function rankRecipes(recipes, ingredientsByRecipe, selectedIds) {
  const selected = new Set((selectedIds || []).map(Number));
  const results = (recipes || []).map(recipe => {
    const ingredients = ingredientsByRecipe.get(Number(recipe.id)) || [];
    const requirements = [];
    const alternativeIndexes = new Map();
    const optional = [];

    for (const raw of ingredients) {
      const item = {
        id: Number(raw.ingredient_id),
        name: String(raw.name || ''),
        quantity: raw.quantity ?? null,
      };
      const group = raw.alternative_group == null ? '' : String(raw.alternative_group).trim();
      if (Number(raw.is_optional) === 1 || raw.is_optional === true) {
        optional.push(item);
      } else if (group && group !== '0') {
        if (!alternativeIndexes.has(group)) {
          alternativeIndexes.set(group, requirements.length);
          requirements.push([]);
        }
        requirements[alternativeIndexes.get(group)].push(item);
      } else {
        requirements.push([item]);
      }
    }

    const matched = [];
    const missing = [];
    const alternativeMatches = [];
    for (const alternatives of requirements) {
      const chosen = alternatives.find(i => selected.has(i.id));
      if (chosen) {
        matched.push({...chosen, selected:true});
        if (alternatives.length > 1) {
          alternativeMatches.push({
            chosen:{...chosen,selected:true},
            alternatives:alternatives.map(i => ({...i,selected:selected.has(i.id)})),
          });
        }
      } else {
        missing.push({
          id: alternatives[0].id,
          name: alternatives.map(i => i.name).join(' hoặc '),
          quantity: alternatives[0].quantity,
          selected: false,
          alternatives: alternatives.length > 1
            ? alternatives.map(i => ({...i,selected:false})) : [],
        });
      }
    }

    const total = requirements.length;
    const matchedOptional = optional.filter(i => selected.has(i.id));
    const optionalItems = optional.map(i => ({...i, selected:selected.has(i.id)}));
    const missingOptional = optionalItems.filter(i => !i.selected);
    const canCook = total > 0 && missing.length === 0;
    const status = total === 0 ? 'thieu_du_lieu' : canCook ? 'du_nguyen_lieu'
      : missing.length === 1 ? 'thieu_1' : missing.length === 2 ? 'thieu_2' : 'thieu_nhieu';
    let explanation;
    if (total === 0) explanation = 'Công thức chưa có nguyên liệu bắt buộc được khai báo. Cần Admin kiểm tra.';
    else if (canCook) explanation = `Bạn có đủ ${total}/${total} nhóm nguyên liệu bắt buộc để nấu món này.`;
    else {
      const names = missing.slice(0,3).map(i => i.name).join(', ');
      explanation = `Bạn có ${matched.length}/${total} nhóm nguyên liệu bắt buộc. Cần bổ sung: ${names}${missing.length > 3 ? ` và ${missing.length - 3} nhóm khác` : ''}.`;
    }
    if (matchedOptional.length) explanation += ` Có thêm ${matchedOptional.length} nguyên liệu tùy chọn.`;

    return {
      ...recipe,
      match_count:matched.length,
      total_ingredients:total,
      match_percent:total ? Math.round(matched.length*100/total) : 0,
      all_ingredient_count:ingredients.length,
      can_cook_now:canCook,
      matched_ingredients:matched,
      missing_ingredients:missing,
      missing_count:missing.length,
      optional_ingredients:optionalItems,
      missing_optional_ingredients:missingOptional,
      matched_optional_ingredients:matchedOptional.map(i => ({...i,selected:true})),
      matched_optional_count:matchedOptional.length,
      recommendation_status:status,
      recommendation_explanation:explanation,
      alternative_matches:alternativeMatches,
    };
  });

  // Thu tu dong nhat voi FastAPI v2.
  return results.sort((a,b) =>
    Number(b.can_cook_now) - Number(a.can_cook_now) ||
    Number(a.recommendation_status === 'thieu_du_lieu') - Number(b.recommendation_status === 'thieu_du_lieu') ||
    a.missing_count - b.missing_count ||
    b.match_percent - a.match_percent ||
    b.match_count - a.match_count ||
    b.matched_optional_count - a.matched_optional_count ||
    a.title.localeCompare(b.title, 'vi') ||
    Number(a.id) - Number(b.id)
  );
}

module.exports = {rankRecipes};
