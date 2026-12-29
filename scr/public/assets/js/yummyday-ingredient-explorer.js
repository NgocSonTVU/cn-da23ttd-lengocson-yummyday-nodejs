/* YummyDay — displays all ingredients, keeps the original slider and checkbox state. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s || '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').trim();
  
const safePhoto = url => {
  const value = String(url || '');

  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(value)) {
    return value;
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  return null;
};

  // YUMMYDAY_V60_PHAN_NHOM_BO_KHAC: uu tien nhom tu MySQL, khong tao nhom Khac.
  const GROUP_LABELS = Object.freeze({
    meat:'Thịt & đồ sống', seafood:'Cá & hải sản', vegetables:'Rau củ',
    beans:'Nấm & các loại đậu', spices:'Gia vị & nước sốt',
    staples:'Bún, mì & đồ khô', dairy:'Trứng & sữa',
    fruit:'Trái cây', liquids:'Đồ uống & nước dùng'
  });
  const category = item => {
    const group = String(item.category || '').toLowerCase().trim();
    if (Object.prototype.hasOwnProperty.call(GROUP_LABELS, group)) return GROUP_LABELS[group];
    const n = norm(item.name);
    if (/^(ca($| (?!chua|rot|tim|phe))|tom($| )|muc($| )|cua($| )|ghe($| )|ngheu($| )|hen($| )|oc($| )|luon($| )|hau($| ))/.test(n)) return GROUP_LABELS.seafood;
    if (/^(thit($| )|heo($| )|bo($| )|ga($| )|vit($| )|suon($| )|gio heo|gan heo|tai heo|than bo|kho bo)/.test(n)) return GROUP_LABELS.meat;
    if (/^(nam($| )|dau hu|dau phu|tau hu|moc nhi|dau phong)/.test(n)) return GROUP_LABELS.beans;
    if (/^(trung($| )|sua($| )|pho mai|bo lat)/.test(n)) return GROUP_LABELS.dairy;
    if (/^(nuoc (loc|dung|uong|cot dua)|bia($| )|ruou($| ))/.test(n)) return GROUP_LABELS.liquids;
    if (/^(me chin|nhan nhuc|qua sau|chuoi($| )|chanh($| )|buoi($| )|xoai($| )|du du)/.test(n)) return GROUP_LABELS.fruit;
    if (/^(mi quang|gao($| )|bun($| )|mi($| )|mien($| )|banh|bot($| )|nep|pho($| ))/.test(n)) return GROUP_LABELS.staples;
    if (/^(chao |mam |tau xi|ngai bun|muoi|duong|dau (an|hao|me)|tuong|ot($| )|giam|nuoc mam|nuoc tuong|sa($| )|toi|tieu)/.test(n)) return GROUP_LABELS.spices;
    if (/^(rau($| )|cai($| )|ca chua|ca rot|bong |bap |bau($| )|gia do|la |mang|mit non|muop|mong toi|su hao|dau bap|khoai|bi($| )|cu |hoa chuoi)/.test(n)) return GROUP_LABELS.vegetables;
    return null; // Van tim duoc qua 'Tat ca' va o tim kiem.
  };
  const placeholder = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180">' +
  '<rect width="180" height="180" rx="30" fill="#e3f0e5"/>' +
  '<circle cx="90" cy="79" r="45" fill="#a5d2b0"/>' +
  '<path d="M61 84l18 19 41-46" stroke="#1c5d35" stroke-width="10" stroke-linecap="round" fill="none"/>' +
  '</svg>'
);
  async function init() {
    const swiper = document.querySelector('.ingredientSwiper');
    if (!swiper || $('ydIgToggle')) return;
    const toolbar = document.createElement('div');
    toolbar.className = 'yd-ig-toolbar';
    toolbar.innerHTML = `<span class="yd-ig-tip">Bạn có thể trượt để khám phá hoặc mở danh sách đầy đủ.</span>
      <button type="button" class="yd-ig-toggle" id="ydIgToggle" aria-expanded="false" aria-controls="ydIgPanel">▦ Xem tất cả nguyên liệu</button>`;
    swiper.parentNode.insertBefore(toolbar, swiper);
    const panel = document.createElement('div');
    panel.id = 'ydIgPanel'; panel.hidden = true; panel.className = 'yd-ig-panel';
    panel.innerHTML = `<div class="yd-ig-panel-head"><h3>🥕 Tất cả nguyên liệu</h3><span class="yd-ig-counter" id="ydIgCounter">Đang tải dữ liệu...</span></div>
      <div class="yd-ig-controls"><input type="search" id="ydIgSearch" placeholder="🔎 Tìm nguyên liệu, ví dụ: cà chua, tôm..." aria-label="Tìm nguyên liệu">
      <select id="ydIgCategory" aria-label="Lọc nhóm nguyên liệu"><option value="">Tất cả nhóm</option></select>
      <button type="button" class="yd-ig-clear" id="ydIgReset">Bỏ chọn hết</button></div>
      <label class="yd-ig-selected-filter"><input type="checkbox" id="ydIgOnlySelected"> Chỉ hiện nguyên liệu đã chọn</label>
      <div id="ydIgGrid" class="yd-ig-grid" role="group" aria-label="Danh sách chọn nguyên liệu"></div>
      <div id="ydIgEmpty" class="yd-ig-empty" hidden>Không tìm thấy nguyên liệu phù hợp.</div>
      <div class="yd-ig-panel-footer"><span id="ydIgSelected">Đã chọn 0 nguyên liệu</span><button type="button" class="yd-ig-close" id="ydIgClose">↑ Thu gọn danh sách</button></div>`;
    swiper.insertAdjacentElement('afterend', panel);
    const grid = $('ydIgGrid');
    let ingredients = [];
    let lastFiltered = [];
    let loaded = false;
    const isChecked = id => !!$('ing_' + id)?.checked;
    const selectedAmount = () => document.querySelectorAll('#ingredients-list .ingredient-checkbox:checked').length;
    function syncSelected(updateFilter = false) {
      const ids = new Set(Array.from(document.querySelectorAll('#ingredients-list .ingredient-checkbox:checked'), el => Number(el.value)));
      grid.querySelectorAll('[data-ingredient-id]').forEach(button => {
        const on = ids.has(Number(button.dataset.ingredientId));
        if ((button.getAttribute('aria-pressed') === 'true') !== on) button.setAttribute('aria-pressed', String(on));
      });
      $('ydIgSelected').textContent = `Đã chọn ${ids.size} nguyên liệu. Lựa chọn này dùng chung với thanh trượt phía trên.`;
      if (updateFilter && $('ydIgOnlySelected').checked) render();
    }
    function render() {
      const q = norm($('ydIgSearch').value);
      const cat = $('ydIgCategory').value;
      lastFiltered = ingredients.filter(it => (!q || norm(it.name).includes(q)) &&
        (!cat || it.displayCategory === cat) && (!$('ydIgOnlySelected').checked || isChecked(it.id)));
      $('ydIgCounter').textContent = `${lastFiltered.length}/${ingredients.length} nguyên liệu`;
      grid.innerHTML = lastFiltered.map(it => {
        const on = isChecked(it.id);
        const photo = safePhoto(it.image_url) || placeholder;
        return `<button type="button" class="yd-ig-card" data-ingredient-id="${it.id}" aria-pressed="${on}">
          <img src="${esc(photo)}" alt="${esc(it.name)}" loading="lazy" onerror="this.onerror=null;this.src='${placeholder}'">
          <strong>${esc(it.name)}</strong></button>`;
      }).join('');
      $('ydIgEmpty').hidden = lastFiltered.length !== 0;
      syncSelected();
    }
    function togglePanel(open) {
      panel.hidden = !open;
      $('ydIgToggle').setAttribute('aria-expanded', String(open));
      $('ydIgToggle').textContent = open ? '↑ Thu gọn danh sách' : `▦ Xem tất cả ${ingredients.length || ''} nguyên liệu`;
      if (open) {
        if (loaded) render();
        setTimeout(() => {$('ydIgSearch').focus();panel.scrollIntoView({behavior:'smooth',block:'nearest'});},80);
      }
    }
    $('ydIgToggle').addEventListener('click', () => togglePanel(panel.hidden));
    $('ydIgClose').addEventListener('click', () => togglePanel(false));
    $('ydIgSearch').addEventListener('input', render);
    $('ydIgCategory').addEventListener('change', render);
    $('ydIgOnlySelected').addEventListener('change', render);
    $('ydIgReset').addEventListener('click', () => {
      document.querySelectorAll('#ingredients-list .ingredient-checkbox:checked').forEach(el => {el.checked = false;el.dispatchEvent(new Event('change',{bubbles:true}));});
      render();
    });
    grid.addEventListener('click', event => {
      const btn = event.target.closest('[data-ingredient-id]');
      if (!btn) return;
      const el = $('ing_' + btn.dataset.ingredientId);
      if (!el) {alert('Thanh nguyên liệu đang tải. Hãy thử lại.');return;}
      el.checked = !el.checked;
      el.dispatchEvent(new Event('change',{bubbles:true}));
      syncSelected(true);
    });
    document.addEventListener('change', event => {
      if (event.target.matches?.('#ingredients-list .ingredient-checkbox')) syncSelected(true);
    });
    try {
      const response = await fetch('/api/ingredients');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result = await response.json();
      if (!Array.isArray(result.data)) throw new Error('Dữ liệu nguyên liệu không đúng định dạng.');
      ingredients = result.data.filter(it => Number.isInteger(Number(it.id)) && Number(it.id)>0).map(it => ({id:Number(it.id),name:String(it.name || ''),image_url:it.image_url,category:it.category,displayCategory:category(it)})).sort((a,b)=>a.name.localeCompare(b.name,'vi'));
      const cats = [...new Set(ingredients.map(it => it.displayCategory).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'vi'));
      $('ydIgCategory').insertAdjacentHTML('beforeend',cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join(''));
      loaded = true;
      $('ydIgToggle').textContent = `▦ Xem tất cả ${ingredients.length} nguyên liệu`;
      render();
    } catch(err) {
      $('ydIgCounter').textContent = 'Không tải được nguyên liệu';
      $('ydIgEmpty').hidden = false;
      $('ydIgEmpty').textContent = 'Lỗi tải dữ liệu từ MySQL: ' + err.message;
    }
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init);
  else init();
})();
