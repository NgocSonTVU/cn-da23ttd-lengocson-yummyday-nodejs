from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def ingredient(id, name, optional=False, group=None):
    return {"ingredient_id": id, "name": name, "is_optional": optional, "alternative_group": group}


def recipe(id, title, ingredients):
    return {"id": id, "title": title, "description": "", "image_url": None, "ingredients": ingredients}


def rank(ids, recipes):
    response = client.post("/rank", json={"ingredient_ids": ids, "recipes": recipes})
    assert response.status_code == 200, response.text
    return response.json()["data"]


def test_health():
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_exact_match_comes_first():
    rows = rank([1, 2], [
        recipe(7, "Bò xào nấm", [ingredient(1, "Bò"), ingredient(3, "Nấm")]),
        recipe(8, "Thịt kho trứng", [ingredient(1, "Thịt"), ingredient(2, "Trứng")]),
    ])
    assert rows[0]["id"] == 8
    assert rows[0]["can_cook_now"] is True
    assert rows[0]["match_percent"] == 100
    assert rows[1]["missing_ingredients"][0]["name"] == "Nấm"


def test_optional_ingredient_does_not_block_cooking():
    rows = rank([1], [recipe(8, "Trứng", [ingredient(1, "Trứng"), ingredient(4, "Hành", optional=True)])])
    assert rows[0]["can_cook_now"] is True
    assert rows[0]["total_ingredients"] == 1
    assert rows[0]["missing_optional_ingredients"][0]["name"] == "Hành"


def test_alternative_group_counts_as_one_requirement():
    rows = rank([1, 3], [recipe(3, "Canh nấm", [
        ingredient(1, "Nước"), ingredient(2, "Nấm rơm", group="nam"), ingredient(3, "Nấm đùi gà", group="nam")
    ])])
    assert rows[0]["total_ingredients"] == 2
    assert rows[0]["match_count"] == 2
    assert rows[0]["can_cook_now"] is True


def test_missing_group_mentions_alternatives():
    rows = rank([1], [recipe(3, "Canh nấm", [ingredient(1, "Nước"), ingredient(2, "Nấm rơm", group="nam"), ingredient(3, "Nấm đùi gà", group="nam")])])
    assert rows[0]["missing_ingredients"][0]["name"] == "Nấm rơm hoặc Nấm đùi gà"
    assert rows[0]["match_percent"] == 50


def test_empty_not_allowed():
    r = client.post("/rank", json={"ingredient_ids": [], "recipes": []})
    assert r.status_code == 422


def test_empty_recipes_returns_empty_results():
    r = client.post("/rank", json={"ingredient_ids": [1], "recipes": []})
    assert r.status_code == 200 and r.json()["data"] == []


def test_many_ingredients_do_not_inflate_percent():
    rows = rank([1, 1, 1], [recipe(8, "Thịt kho", [ingredient(1, "Thịt"), ingredient(2, "Nước mắm")])])
    assert rows[0]["match_percent"] == 50
