'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {rankRecipes} = require('../utils/recommendation');

const recipe = (id, match_count, total_ingredients) => ({id, match_count, total_ingredients, title: `Món ${id}`});
const ingredient = (recipe_id, ingredient_id, name) => ({recipe_id, ingredient_id, name, quantity: null});

test('Ưu tiên món 100% hơn món có nhiều nguyên liệu khớp nhưng còn thiếu', () => {
  const by = new Map([
    [1, [ingredient(1, 1, 'Trứng'), ingredient(1, 2, 'Cà chua')]],
    [2, [ingredient(2, 1, 'Trứng'), ingredient(2, 2, 'Cà chua'), ingredient(2, 3, 'Hành'), ingredient(2, 4, 'Thịt'), ingredient(2, 5, 'Nấm')]],
  ]);
  const result = rankRecipes([recipe(2, 3, 5), recipe(1, 2, 2)], by, [1,2,3]);
  assert.equal(result[0].id, 1);
  assert.equal(result[0].match_percent, 100);
  assert.equal(result[1].match_percent, 60);
});

test('Liệt kê đúng tên nguyên liệu còn thiếu', () => {
  const by = new Map([[1,[ingredient(1,1,'Trứng'),ingredient(1,2,'Cà chua'),ingredient(1,3,'Hành tây')]]]);
  const result = rankRecipes([recipe(1,1,3)], by,[1]);
  assert.deepEqual(result[0].missing_ingredients.map(i=>i.name),['Cà chua','Hành tây']);
  assert.equal(result[0].can_cook_now,false);
});

test('Trùng ID nguyên liệu đầu vào không làm tăng tỷ lệ khớp', () => {
  const by = new Map([[1,[ingredient(1,1,'Trứng'),ingredient(1,2,'Cà chua')]]]);
  const result = rankRecipes([recipe(1,1,2)],by,[1,1]);
  assert.equal(result[0].match_count,1);
  assert.equal(result[0].match_percent,50);
});

test('Không chia cho 0 nếu công thức không có nguyên liệu', () => {
  const result = rankRecipes([recipe(1,0,0)],new Map(),[]);
  assert.equal(result[0].match_percent,0);
  assert.equal(result[0].can_cook_now,false);
});
