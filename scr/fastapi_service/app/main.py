"""YummyDay – FastAPI phase 2: rank recipes by ingredients from Node.js/MySQL.

This service never reads users, authentication tokens or MySQL itself. Retains all
phase-1 response keys for compatibility with the existing YummyDay interface.
"""
from __future__ import annotations
from typing import Any
from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(
    title="YummyDay – Ingredient Recommendation API",
    version="2.0.0",
    description="Gợi ý món ăn dựa trên nguyên liệu bắt buộc, tùy chọn và nhóm thay thế.",
)


class Ingredient(BaseModel):
    ingredient_id: int = Field(gt=0)
    name: str = Field(min_length=1, max_length=180)
    is_optional: bool | int | None = False
    alternative_group: str | int | None = None
    quantity: str | None = None


class Recipe(BaseModel):
    id: int = Field(gt=0)
    title: str = Field(min_length=1)
    description: str | None = ""
    image_url: str | None = None
    ingredients: list[Ingredient] = Field(max_length=150)


class RankRequest(BaseModel):
    ingredient_ids: list[int] = Field(min_length=1, max_length=100)
    recipes: list[Recipe] = Field(max_length=2000)


def _item(ingredient: Ingredient, selected: set[int]) -> dict[str, Any]:
    return {
        "id": ingredient.ingredient_id,
        "name": ingredient.name,
        "quantity": ingredient.quantity,
        "selected": ingredient.ingredient_id in selected,
    }


def _groups(ingredients: list[Ingredient]) -> tuple[list[list[Ingredient]], list[Ingredient]]:
    """Each alternative group represents one requirement (OR); other groups are AND.

    Alternative groups are scoped to a *single recipe*. Optional ingredients
    never block cooking, even when they carry an alternative_group.
    """
    required: list[list[Ingredient]] = []
    group_indices: dict[str, int] = {}
    optional: list[Ingredient] = []
    for ing in ingredients:
        if bool(ing.is_optional):
            optional.append(ing)
            continue
        group = str(ing.alternative_group).strip() if ing.alternative_group is not None else ""
        if not group or group == "0":
            required.append([ing])
        elif group in group_indices:
            required[group_indices[group]].append(ing)
        else:
            group_indices[group] = len(required)
            required.append([ing])
    return required, optional


def score_recipe(recipe: Recipe, selected: set[int]) -> dict[str, Any]:
    required, optional = _groups(recipe.ingredients)
    matched: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []
    alternative_matches: list[dict[str, Any]] = []

    for group in required:
        chosen = next((ing for ing in group if ing.ingredient_id in selected), None)
        if chosen:
            matched.append(_item(chosen, selected))
            if len(group) > 1:
                alternative_matches.append({
                    "chosen": _item(chosen, selected),
                    "alternatives": [_item(ing, selected) for ing in group],
                })
        else:
            missing.append({
                "id": group[0].ingredient_id,
                "name": " hoặc ".join(ing.name for ing in group),
                "selected": False,
                "alternatives": [_item(ing, selected) for ing in group] if len(group) > 1 else [],
            })

    total = len(required)
    matched_count = len(matched)
    missing_count = len(missing)
    # Percentage is always based on REQUIRED groups; optional ingredients are a tie-breaker.
    percentage = round(matched_count * 100 / total) if total else 0
    can_cook_now = total > 0 and missing_count == 0
    optional_items = [_item(ing, selected) for ing in optional]
    optional_matched = [item for item in optional_items if item["selected"]]

    if total == 0:
        status = "thieu_du_lieu"
        explanation = "Công thức chưa có nguyên liệu bắt buộc được khai báo. Cần Admin kiểm tra."
    elif can_cook_now:
        status = "du_nguyen_lieu"
        explanation = f"Bạn có đủ {total}/{total} nhóm nguyên liệu bắt buộc để nấu món này."
    else:
        status = "thieu_1" if missing_count == 1 else "thieu_2" if missing_count == 2 else "thieu_nhieu"
        missing_names = ", ".join(item["name"] for item in missing[:3])
        if missing_count > 3:
            missing_names += f" và {missing_count - 3} nhóm khác"
        explanation = (f"Bạn có {matched_count}/{total} nhóm nguyên liệu bắt buộc. "
                       f"Cần bổ sung: {missing_names}.")
    if optional_matched:
        explanation += f" Có thêm {len(optional_matched)} nguyên liệu tùy chọn."

    return {
        # Phase-1 contract: keep ALL keys and value types used by YummyDay frontend.
        "id": recipe.id,
        "title": recipe.title,
        "description": recipe.description or "",
        "image_url": recipe.image_url,
        "match_count": matched_count,
        "total_ingredients": total,
        "match_percent": percentage,
        "can_cook_now": can_cook_now,
        "matched_ingredients": matched,
        "missing_ingredients": missing,
        "optional_ingredients": optional_items,
        "missing_optional_ingredients": [item for item in optional_items if not item["selected"]],
        # Phase-2 additions: safe to ignore in existing UI.
        "missing_count": missing_count,
        "recommendation_status": status,
        "recommendation_explanation": explanation,
        "matched_optional_ingredients": optional_matched,
        "alternative_matches": alternative_matches,
    }


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "yummyday-fastapi", "version": "2.0.0"}


@app.post("/rank")
def rank_recipes(payload: RankRequest) -> dict[str, Any]:
    selected = set(payload.ingredient_ids)
    results = [score_recipe(recipe, selected) for recipe in payload.recipes]
    # Priority: cookable > missing 1 group > missing 2 groups > further misses;
    # within a group, prefer better coverage and then optional matches.
    results.sort(key=lambda item: (
        -int(item["can_cook_now"]),
        int(item["recommendation_status"] == "thieu_du_lieu"),
        item["missing_count"],
        -item["match_percent"],
        -item["match_count"],
        -len(item["matched_optional_ingredients"]),
        item["title"].casefold(),
        item["id"],
    ))
    return {"engine": "fastapi", "data": results, "total": len(results)}
