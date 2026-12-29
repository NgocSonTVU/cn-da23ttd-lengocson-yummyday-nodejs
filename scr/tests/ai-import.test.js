'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {sourceIdFromMealId,normalizeMeal,validateNormalized,makePayload,fromSource} = require('../utils/ai-import');
const sampleRaw = {
  idMeal:'52772', strMeal:'Teriyaki Chicken',strCategory:'Chicken',strArea:'Japanese',
  strInstructions:'Prepare the sauce with soy sauce, ginger and sugar. Slice chicken breast into strips. Heat oil in a pan and cook the chicken until fully done. Add the sauce, simmer until glazed, and serve with rice.',
  strIngredient1:'Chicken',strMeasure1:'400 g',strIngredient2:'Soy sauce',strMeasure2:'3 tbsp',
  strIngredient3:'Ginger',strMeasure3:'1 tsp'
};
const sampleNormalized = {
  title:'Gà sốt teriyaki', category:'Món mặn',
  description:'Gà áp chảo kết hợp nước tương và gừng, dùng nóng với cơm. Thời gian và khẩu phần chỉ là ước tính để đối chiếu khi thử nấu.',
  prep_minutes:15,cook_minutes:20,servings:'2 người',difficulty:'Dễ',
  ingredients:[{name:'Thịt gà',quantity:'400',unit:'g'}, {name:'Nước tương',quantity:'3',unit:'muỗng canh'}, {name:'Gừng',quantity:'1',unit:'muỗng cà phê'}],
  steps:[{title:'Sơ chế',description:'Rửa tay, để riêng dụng cụ cho thịt sống và thái thịt gà thành miếng vừa ăn.'},
         {title:'Nấu chín',description:'Cho thịt vào chảo nóng, đảo đều cho tới khi chín kỹ rồi cho nước tương và gừng vào nấu sánh.'}]
};
test('source ID remains compatible with existing YummyDay editor',()=>{
  assert.equal(sourceIdFromMealId('52772'),'dish900052772');
  assert.match(sourceIdFromMealId(52772),/^dish\d{3,30}$/);
  assert.equal(sourceIdFromMealId('fake'),null);
  assert.equal(sourceIdFromMealId('0'),null);
});
test('normalizes source safely',()=>{
  const got=normalizeMeal(sampleRaw);
  assert.equal(got.ingredients.length,3);
  assert.equal(got.id,'52772');
  assert.equal(got.instructions,sampleRaw.strInstructions);
});
test('accepts a complete recipe and converts to existing draft payload',()=>{
  assert.equal(validateNormalized(sampleNormalized).title,'Gà sốt teriyaki');
  const payload=makePayload(normalizeMeal(sampleRaw),sampleNormalized);
  assert.equal(payload.sourceId,'dish900052772');
  assert.equal(payload.payload.guide.methods[0].steps.length,2);
  assert.equal(payload.ingredients[0].quantity,'400');
  assert.equal(payload.payload.image_type,'chua_co_anh');
  assert.ok(payload.payload.description.includes('chưa được kiểm chứng'));
  assert.ok(payload.sourceUrl.startsWith('https://www.themealdb.com/'));
});
test('rejects unsafe/incomplete drafts and duplicate ingredients',()=>{
  assert.throws(()=>validateNormalized({...sampleNormalized,steps:[sampleNormalized.steps[0]]}));
  assert.throws(()=>validateNormalized({...sampleNormalized,ingredients:[sampleNormalized.ingredients[0],sampleNormalized.ingredients[0]]}));
  assert.throws(()=>validateNormalized({...sampleNormalized,cook_minutes:2000}));
  assert.throws(()=>validateNormalized({...sampleNormalized,steps:[{title:'a',description:'short'},sampleNormalized.steps[1]]}));
});

test('source-only mode retains English source and leaves unknown duration explicit',()=>{
  const src=normalizeMeal(sampleRaw);
  const record=fromSource(src);
  assert.equal(record.title,'Teriyaki Chicken');
  assert.equal(record.prep_minutes,0);
  assert.equal(record.cook_minutes,0);
  assert.ok(record.steps.length>=2);
  const payload=makePayload(src,record,'source');
  assert.equal(payload.sourceName,'TheMealDB goc');
  assert.ok(payload.payload.description.includes('CHƯA'));
});
