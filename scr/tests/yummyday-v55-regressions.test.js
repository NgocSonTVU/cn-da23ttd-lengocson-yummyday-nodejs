
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const js=fs.readFileSync(path.join(root,'public/assets/js/yummyday-cooking-v53.js'),'utf8');
const ingredients=fs.readFileSync(path.join(root,'public/assets/js/yummyday-ingredient-explorer.js'),'utf8');
const html=fs.readFileSync(path.join(root,'public/index.html'),'utf8');
test('V55 removes the undefined url expression that crashes ingredient explorer',()=>{
  assert.doesNotMatch(ingredients,/^\s*\(\/\^https:.*url.*\);/m);
  assert.match(ingredients,/const safePhoto = url =>/);
});
test('V55 never accesses a detached cooked status after an async request',()=>{
  assert.match(js,/const stillShowing=\(\)=>/);
  assert.match(js,/if\(stillShowing\(\)\s*&&\s*cookedStatus\.isConnected\)/);
  assert.doesNotMatch(js,/\$\('ydV53CookedStatus'\)\.textContent/);
});
test('V55 handles review form natively before DOM listeners can remove it',()=>{
  assert.match(js,/document\.addEventListener\('submit',event=>\{/);
  assert.match(js,/event\.preventDefault\(\);\s*event\.stopImmediatePropagation\(\);/);
  assert.match(js,/activeReview\(form,id\)/);
  assert.match(js,/reviewRequestPending=true/);
});
test('V55 version-busts assets so Chrome does not reuse old scripts',()=>{
  assert.match(html,/yummyday-cooking-v53\.js\?v=54-fix55/);
  assert.match(html,/yummyday-ingredient-explorer\.js\?v=60"/);
});
