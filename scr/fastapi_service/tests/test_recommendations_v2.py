from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def ing(id, name, optional=False, group=None):
    return {"ingredient_id": id, "name": name, "is_optional": optional, "alternative_group": group}


def dish(id, title, ingredients):
    return {"id": id, "title": title, "ingredients": ingredients}


def rank(selected, recipes):
    response = client.post('/rank', json={"ingredient_ids": selected, "recipes": recipes})
    assert response.status_code == 200, response.text
    return response.json()['data']


def test_health():
    assert client.get('/health').json()['version'] == '2.0.0'


def test_exact_match():
    out = rank([1, 2], [dish(3, 'Thịt kho trứng', [ing(1, 'Thịt'), ing(2, 'Trứng')])])[0]
    assert out['can_cook_now'] and out['match_percent'] == 100
    assert out['recommendation_status'] == 'du_nguyen_lieu'
    assert out['missing_count'] == 0
    assert '2/2' in out['recommendation_explanation']


def test_one_and_two_missing_priority():
    data = rank([1], [
        dish(1, 'Thiếu hai', [ing(1, 'Thịt'), ing(2, 'Trứng'), ing(3, 'Nước mắm')]),
        dish(2, 'Thiếu một', [ing(1, 'Thịt'), ing(2, 'Trứng')]),
        dish(3, 'Đủ', [ing(1, 'Thịt')]),
    ])
    assert [d['id'] for d in data] == [3, 2, 1]
    assert data[1]['recommendation_status'] == 'thieu_1'
    assert data[2]['recommendation_status'] == 'thieu_2'


def test_optional_does_not_block_and_breaks_tie():
    data = rank([1, 3], [
        dish(1, 'A', [ing(1, 'Trứng'), ing(2, 'Hành', optional=True)]),
        dish(2, 'B', [ing(1, 'Trứng'), ing(3, 'Tiêu', optional=True)]),
    ])
    assert data[0]['id'] == 2
    assert data[0]['match_count'] == 1
    assert data[0]['can_cook_now']
    assert data[0]['match_percent'] == 100
    assert data[1]['missing_optional_ingredients'][0]['name'] == 'Hành'


def test_alternative_group_or_not_and():
    result = rank([1, 3], [dish(9, 'Canh nấm', [
        ing(1, 'Nước'), ing(2, 'Nấm rơm', group='nấm'), ing(3, 'Nấm đùi gà', group='nấm')
    ])])[0]
    assert result['total_ingredients'] == 2
    assert result['match_count'] == 2
    assert result['can_cook_now']
    assert result['alternative_matches'][0]['chosen']['name'] == 'Nấm đùi gà'


def test_missing_alternative_has_choices():
    out = rank([1], [dish(9, 'Canh nấm', [
        ing(1, 'Nước'), ing(2, 'Nấm rơm', group=7), ing(3, 'Nấm đùi gà', group=7)
    ])])[0]
    assert out['missing_count'] == 1
    assert out['missing_ingredients'][0]['name'] == 'Nấm rơm hoặc Nấm đùi gà'
    assert len(out['missing_ingredients'][0]['alternatives']) == 2


def test_multiple_alternatives_cannot_inflate_coverage():
    out = rank([1, 2, 3], [dish(10, 'Canh nấm', [
        ing(1, 'Nước'), ing(2, 'Nấm rơm', group='fungus'), ing(3, 'Nấm đùi gà', group='fungus')
    ])])[0]
    assert out['match_count'] == 2 and out['match_percent'] == 100


def test_duplicate_selected_ids_do_not_inflate_coverage():
    out = rank([1, 1, 1], [dish(10, 'Thịt kho', [ing(1, 'Thịt'), ing(2, 'Nước mắm')])])[0]
    assert out['match_percent'] == 50 and out['missing_count'] == 1


def test_no_required_data_is_not_cookable():
    out = rank([1], [dish(11, 'Cần bổ sung dữ liệu', [ing(1, 'Hành', optional=True)])])[0]
    assert out['match_percent'] == 0 and not out['can_cook_now']
    assert out['recommendation_status'] == 'thieu_du_lieu'


def test_invalid_input_422():
    assert client.post('/rank', json={'ingredient_ids': [], 'recipes': []}).status_code == 422


def test_empty_recipes_returns_empty():
    assert rank([1], []) == []


def test_preexisting_response_contract():
    out = rank([1], [dish(1, 'X', [ing(1, 'Thịt')])])[0]
    for key in ['id', 'title', 'description', 'image_url', 'match_count', 'total_ingredients',
                'match_percent', 'can_cook_now', 'matched_ingredients',
                'missing_ingredients', 'optional_ingredients', 'missing_optional_ingredients']:
        assert key in out


def test_deterministic_tie_break_and_no_leakage_between_recipes():
    data = rank([1], [dish(3,'B',[ing(1,'Nấm rơm',group='a'),ing(2,'Nấm sò',group='a')]),
                       dish(2,'A',[ing(1,'Thịt'),ing(3,'Nước mắm',group='a')])])
    assert data[0]['id'] == 3
    assert data[0]['total_ingredients'] == 1
    assert data[1]['missing_count'] == 1


def test_no_required_ranked_after_missing_one():
    data = rank([1], [dish(1, 'Chỉ tùy chọn', [ing(1, 'Hành', optional=True)]),
                      dish(2, 'Thiếu một', [ing(1, 'Thịt'), ing(2, 'Nấm')])])
    assert [x['id'] for x in data] == [2, 1]
