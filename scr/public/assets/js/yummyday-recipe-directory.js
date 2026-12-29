/* YummyDay - 40 món dạng danh sách chữ. Sử dụng API và modal chi tiết hiện có. */
(() => {
  'use strict';
  const grid = document.getElementById('ydDirectoryGrid');
  if (!grid) return;
  const LIMIT = 40;
  // Ưu tiên các món đa dạng của bộ dữ liệu hiện tại, tự bổ sung món mới nếu cần.
  const featuredIds = [
    10,105,33,103,11,31,43,38,51,8,32,91,
    44,54,70,62,45,104,9,35,106,84,26,74,
    49,36,79,6,52,68,60,94,23,101,
    48,22,50,41,12,72
  ];
  const preferred = new Map(featuredIds.map((id,position)=>[id,position]));
  const collator = new Intl.Collator('vi',{sensitivity:'base'});
  function notice(message) {
    const p = document.createElement('p');
    p.className = 'yd-directory-notice';
    p.textContent = message;
    grid.replaceChildren(p);
  }
  function makeItem(recipe) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'yd-directory-item';
    // index.html lắng nghe [data-recipe-id] để mở đúng modal công thức hiện có.
    button.dataset.recipeId = String(recipe.id);
    button.setAttribute('aria-label', `Xem công thức chi tiết: ${recipe.title}`);
    const text = document.createElement('span');
    text.className = 'yd-directory-title';
    text.textContent = recipe.title;
    button.append(text);
    return button;
  }
  async function load() {
    try {
      const response = await fetch('/api/recipes/by-method/all',{cache:'no-store'});
      if(!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload=await response.json();
      if(!Array.isArray(payload.data)) throw new Error('API không trả về danh sách món');
      const seen=new Set();
      const recipes=payload.data.map(r=>({
        id:Number(r.id),title:String(r.title||'').trim(),hasImage:Boolean(r.image_url)
      })).filter(r=> Number.isSafeInteger(r.id) && r.id>0 && r.title && !seen.has(r.id) && seen.add(r.id));
      // Giữ những công thức được chọn từ trước, ưu tiên ảnh có sẵn khi tự bổ sung.
      recipes.sort((a,b)=>{
        const ar=preferred.has(a.id)?preferred.get(a.id):9999;
        const br=preferred.has(b.id)?preferred.get(b.id):9999;
        return ar-br || Number(b.hasImage)-Number(a.hasImage) || collator.compare(a.title,b.title);
      });
      const chosen=recipes.slice(0,LIMIT);
      if(!chosen.length){notice('Chưa có công thức nào được xuất bản.');return;}
      const fragment=document.createDocumentFragment();
      chosen.forEach(recipe=>fragment.append(makeItem(recipe)));
      grid.replaceChildren(fragment);
    }catch(err){
      console.error('[YummyDay 40 món]',err);
      notice('Không tải được danh sách món. Hãy kiểm tra kết nối và tải lại trang.');
    }
  }
  load();
})();
