'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {rankRecipes} = require('../utils/recommendation');
const {applyToolCompatibility} = require('../utils/tool-compatibility');

const i = (recipe_id, ingredient_id, name, options={}) => ({recipe_id, ingredient_id, name, ...options});
const r = (id, title) => ({id,title,description:'',image_url:null});

test('Nhom thay the OR khong lam tang tong bat buoc', () => {
  const recipes = [r(1,'Canh nấm')];
  const items = new Map([[1,[
    i(1,1,'Nước'), i(1,2,'Nấm rơm',{alternative_group:'nấm'}),
    i(1,3,'Nấm đùi gà',{alternative_group:'nấm'}),
    i(1,4,'Rau thơm',{is_optional:1}),
  ]]]);
  const out = rankRecipes(recipes,items,[1,3])[0];
  assert.equal(out.match_count,2);
  assert.equal(out.total_ingredients,2);
  assert.equal(out.match_percent,100);
  assert.equal(out.can_cook_now,true);
  assert.equal(out.alternative_matches[0].chosen.name,'Nấm đùi gà');
  assert.equal(out.missing_optional_ingredients[0].name,'Rau thơm');
});

test('Thieu ca nhom thay the chi tinh mot nhom thieu', () => {
  const recipes = [r(2,'Canh nấm')];
  const items = new Map([[2,[i(2,1,'Nước'),i(2,2,'Nấm rơm',{alternative_group:'A'}),i(2,3,'Nấm đùi gà',{alternative_group:'A'})]]]);
  const out = rankRecipes(recipes,items,[1])[0];
  assert.equal(out.match_percent,50);
  assert.equal(out.missing_count,1);
  assert.equal(out.recommendation_status,'thieu_1');
  assert.deepEqual(out.missing_ingredients[0].alternatives.map(v=>v.name),['Nấm rơm','Nấm đùi gà']);
});

test('Khong chon dung cu: ket qua giu thu tu va khong chan mon', () => {
  const rec = rankRecipes([r(1,'Món A')],new Map([[1,[i(1,1,'Trứng')]]]),[1]);
  const out = applyToolCompatibility(rec,[{recipe_id:1,tool_id:5,name:'Nồi hấp'}],[])[0];
  assert.equal(out.can_cook_now,true);
  assert.equal(out.can_cook_with_tools,null);
  assert.equal(out.tool_check_enabled,false);
  assert.equal(out.kitchen_tools[0].name,'Nồi hấp');
  assert.deepEqual(out.missing_tools,[]);
});

test('Co chon dung cu: uu tien mon du ca nguyen lieu va dung cu', () => {
  const rec = rankRecipes([r(1,'Món A'),r(2,'Món B')],new Map([
    [1,[i(1,1,'Trứng')]], [2,[i(2,1,'Trứng')]],
  ]),[1]);
  const rows=[{recipe_id:1,tool_id:7,name:'Nồi hấp'},{recipe_id:2,tool_id:8,name:'Chảo'}];
  const out = applyToolCompatibility(rec,rows,[8]);
  assert.equal(out[0].id,2);
  assert.equal(out[0].can_cook_with_tools,true);
  assert.equal(out[1].can_cook_now,true);
  assert.equal(out[1].can_cook_with_tools,false);
  assert.deepEqual(out[1].missing_tools.map(t=>t.name),['Nồi hấp']);
});

test('Cong thuc chua co dung cu khong the ket luan du dung cu', () => {
  const rec = rankRecipes([r(9,'Món thiếu thông tin')],new Map([[9,[i(9,1,'Trứng')]]]),[1]);
  const out = applyToolCompatibility(rec,[],[5])[0];
  assert.equal(out.tool_data_complete,false);
  assert.equal(out.tool_match_percent,null);
  assert.equal(out.can_cook_with_tools,false);
});

test('Trung ID dung cu va ket qua tu FastAPI khong gay sai phan tram', () => {
  const fastAPI = [{id:9,title:'Món thử',can_cook_now:true,missing_count:0,match_count:1,match_percent:100,missing_ingredients:[]}];
  const rows=[{recipe_id:9,tool_id:1,name:'Dao và thớt'},{recipe_id:9,tool_id:1,name:'Dao và thớt'},{recipe_id:9,tool_id:2,name:'Nồi nấu ăn'}];
  const out=applyToolCompatibility(fastAPI,rows,[1,1])[0];
  assert.equal(out.total_tool_count,2);
  assert.equal(out.matched_tool_count,1);
  assert.equal(out.tool_match_percent,50);
  assert.equal(out.missing_tools.length,1);
});
