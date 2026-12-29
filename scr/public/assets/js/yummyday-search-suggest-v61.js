/* YummyDay V61 - goi y cong thuc khi go ten mon.
   Lay cong thuc da xuat ban tu API public hien co, khong can doi MySQL/server.
   Link ket qua den /index.html?recipe=<id> de mo modal cong thuc dung ID. */
(function (factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => api.mount(document, window), {once:true});
    } else api.mount(document, window);
  }
})(function () {
  'use strict';
  const LIMIT = 8;
  const CACHE_MS = 60 * 1000;
  const debounceMs = 150;
  const collator = new Intl.Collator('vi', {sensitivity:'base'});

  function normalize(value) {
    return String(value == null ? '' : value)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function prepareRecipes(data) {
    if (!Array.isArray(data)) return [];
    const ids = new Set();
    const result = [];
    for (const entry of data) {
      const id = Number(entry && entry.id);
      const title = String(entry && entry.title || '').trim();
      if (!Number.isSafeInteger(id) || id <= 0 || !title || ids.has(id)) continue;
      ids.add(id);
      result.push({id, title, image_url: entry.image_url || '', searchText: normalize(title)});
    }
    return result;
  }
  function rankRecipes(recipes, keyword, limit = LIMIT) {
    const q = normalize(keyword);
    if (q.length < 2 || !Array.isArray(recipes)) return [];
    const tokens = q.split(' ').filter(Boolean);
    const results = [];
    for (const item of recipes) {
      const title = item.searchText || normalize(item.title);
      let group = -1;
      if (title.startsWith(q)) group = 0;
      else if (title.includes(' ' + q)) group = 1;
      else if (title.includes(q)) group = 2;
      else if (tokens.length > 1 && tokens.every(t => title.includes(t))) group = 3;
      if (group >= 0) results.push({item, group});
    }
    results.sort((a,b) => a.group - b.group || a.item.title.length - b.item.title.length || collator.compare(a.item.title,b.item.title));
    return results.slice(0, Math.max(0, limit)).map(result => result.item);
  }
  function safeImage(value, origin) {
    if (typeof value !== 'string' || !value.trim()) return '';
    const raw = value.trim();
    if (/^\/(?!\/)[^\s]*$/.test(raw)) return raw;
    try {
      const u = new URL(raw, origin);
      return /^https?:$/.test(u.protocol) && (raw.startsWith('https://') || raw.startsWith('http://')) ? u.href : '';
    } catch (_) { return ''; }
  }
  function mount(doc, win) {
    const input = doc.getElementById('headerSearchInput') || doc.getElementById('ydSharedSearch');
    const form = input && input.closest('form');
    if (!input || !form || input.dataset.ydSearchV61 === 'true') return false;
    input.dataset.ydSearchV61 = 'true';
    input.setAttribute('autocomplete','off');
    input.setAttribute('role','combobox');
    input.setAttribute('aria-autocomplete','list');
    input.setAttribute('aria-haspopup','listbox');
    input.setAttribute('aria-expanded','false');

    // Khong chen dropdown vao form vi CSS menu co overflow:hidden.
    // Portal gan truc tiep vao body de hop goi y khong bi cat.
    const panel = doc.createElement('div');
    panel.className = 'yd-search-suggest-v61';
    panel.id = 'yd-search-suggest-v61';
    panel.hidden = true;
    panel.setAttribute('aria-label','Gợi ý món ăn YummyDay');
    const header = doc.createElement('div');
    header.className = 'yd-search-suggest-v61__heading';
    header.textContent = 'Gợi ý công thức';
    const list = doc.createElement('div');
    list.className = 'yd-search-suggest-v61__list';
    list.id = 'yd-search-suggest-v61-list';
    list.setAttribute('role','listbox');
    list.setAttribute('aria-label','Các món ăn phù hợp');
    const footer = doc.createElement('div');
    footer.className = 'yd-search-suggest-v61__footer';
    footer.textContent = '↑ ↓ chọn món · Enter mở công thức · Esc đóng';
    panel.append(header,list,footer);
    doc.body.append(panel);
    input.setAttribute('aria-controls',list.id);

    let cached = null;
    let cacheUntil = 0;
    let loading = null;
    let timer = null;
    let shown = [];
    let active = -1;
    let lastQuery = '';
    let sequence = 0;

    function place() {
      const rect = form.getBoundingClientRect();
      if (!rect.width || !rect.height) { close(); return false; }
      const viewport = win.innerWidth;
      const width = Math.min(390, Math.max(280,rect.width + 90),viewport - 24);
      const left = Math.min(Math.max(12,rect.left), Math.max(12,viewport - width - 12));
      panel.style.left = Math.round(left) + 'px';
      panel.style.width = Math.round(width) + 'px';
      panel.style.top = Math.round(rect.bottom + 8) + 'px';
      panel.style.maxHeight = Math.max(145, Math.min(480,win.innerHeight - rect.bottom - 22)) + 'px';
      return true;
    }
    function open() {
      if (!place()) return;
      panel.hidden = false;
      input.setAttribute('aria-expanded','true');
    }
    function close() {
      // Huy ket qua dang tai de dropdown khong tu mo lai sau phim Esc/nhap chuot ngoai.
      ++sequence;
      panel.hidden = true;
      input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
    }
    function status(message) {
      shown = [];
      active = -1;
      input.removeAttribute('aria-activedescendant');
      list.replaceChildren();
      const span = doc.createElement('p');
      span.className = 'yd-search-suggest-v61__status';
      span.textContent = message;
      list.append(span);
      open();
    }
    function highlight() {
      const options = list.querySelectorAll('[role="option"]');
      options.forEach((option,index) => {
        const selected = index === active;
        option.classList.toggle('is-selected',selected);
        option.setAttribute('aria-selected',String(selected));
      });
      if (active >= 0 && options[active]) {
        input.setAttribute('aria-activedescendant',options[active].id);
        options[active].scrollIntoView({block:'nearest'});
      } else input.removeAttribute('aria-activedescendant');
    }
    function render(items) {
      shown = items;
      active = -1;
      input.removeAttribute('aria-activedescendant');
      list.replaceChildren();
      if (!items.length) { status('Không tìm thấy món ăn phù hợp.'); return; }
      items.forEach((recipe,index) => {
        const a = doc.createElement('a');
        a.className = 'yd-search-suggest-v61__option';
        a.id = 'yd-search-suggest-v61-option-' + index;
        a.href = '/index.html?recipe=' + encodeURIComponent(String(recipe.id));
        a.setAttribute('role','option');
        a.setAttribute('aria-selected','false');
        a.setAttribute('aria-label','Xem công thức ' + recipe.title);
        const thumb = doc.createElement('span');
        thumb.className = 'yd-search-suggest-v61__thumb';
        const src = safeImage(recipe.image_url,win.location.origin);
        if (src) {
          const img = doc.createElement('img');
          img.src = src;
          img.alt = '';
          img.loading = 'lazy';
          img.addEventListener('error', () => { img.remove(); thumb.textContent = '🍲'; },{once:true});
          thumb.append(img);
        } else thumb.textContent = '🍲';
        const texts = doc.createElement('span');
        texts.className = 'yd-search-suggest-v61__texts';
        const name = doc.createElement('strong');
        name.textContent = recipe.title;
        const sub = doc.createElement('small');
        sub.textContent = 'Xem công thức chi tiết';
        texts.append(name,sub);
        const arrow = doc.createElement('span');
        arrow.className = 'yd-search-suggest-v61__arrow';
        arrow.textContent = '↗';
        arrow.setAttribute('aria-hidden','true');
        a.append(thumb,texts,arrow);
        a.addEventListener('mouseenter', () => { active = index; highlight(); });
        a.addEventListener('focus', () => { active = index; highlight(); });
        list.append(a);
      });
      open();
    }
    async function getRecipes() {
      if (cached && Date.now() < cacheUntil) return cached;
      if (loading) return loading;
      loading = (async () => {
        const resp = await win.fetch('/api/recipes/by-method/all',{cache:'no-store',credentials:'same-origin'});
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const payload = await resp.json();
        if (!Array.isArray(payload.data)) throw new Error('API không trả danh sách công thức');
        cached = prepareRecipes(payload.data);
        cacheUntil = Date.now() + CACHE_MS;
        return cached;
      })();
      try { return await loading; } finally { loading = null; }
    }
    async function update(q, requestId) {
      if (requestId !== sequence || input.value.trim() !== q) return;
      try {
        const recipes = await getRecipes();
        if (requestId !== sequence || input.value.trim() !== q || !doc.contains(form)) return;
        render(rankRecipes(recipes,q,LIMIT));
      } catch(err) {
        if (requestId === sequence && input.value.trim() === q) {
          console.warn('[YummyDay V61] Không tải được gợi ý:', err);
          status('Chưa tải được món ăn. Hãy kiểm tra kết nối rồi thử lại.');
        }
      }
    }
    function schedule() {
      if (timer) win.clearTimeout(timer);
      const q = input.value.trim();
      const requestId = ++sequence;
      lastQuery = q;
      if (normalize(q).length < 2) { close(); return; }
      status('Đang tìm món ăn...');
      timer = win.setTimeout(() => { timer = null; update(q,requestId); },debounceMs);
    }
    input.addEventListener('input',schedule);
    input.addEventListener('search',schedule); // Nut X trong input type=search.
    input.addEventListener('focus', () => {
      if (normalize(input.value).length >= 2) {
        if (input.value.trim() !== lastQuery || panel.hidden) schedule();
        else open();
      }
    });
    input.addEventListener('keydown',event => {
      if (event.key === 'Escape') { if (!panel.hidden) {event.preventDefault();close();} return; }
      if (panel.hidden || !shown.length) return;
      if (event.key === 'ArrowDown') { event.preventDefault(); active = (active+1)%shown.length; highlight(); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); active = (active<1 ? shown.length-1 : active-1); highlight(); }
      else if (event.key === 'Enter') {
        event.preventDefault();
        const chosen = shown[active >= 0 ? active : 0];
        if (chosen) win.location.assign('/index.html?recipe=' + encodeURIComponent(String(chosen.id)));
      }
    });
    input.addEventListener('blur', () => win.setTimeout(() => {
      if (!panel.contains(doc.activeElement) && doc.activeElement !== input) close();
    },160));
    doc.addEventListener('pointerdown',event => {
      if (!panel.hidden && !panel.contains(event.target) && !form.contains(event.target)) close();
    });
    doc.addEventListener('keydown',event => {
      if (event.key === 'Escape' && !panel.hidden) close();
    });
    doc.addEventListener('shown.bs.modal',close);
    win.addEventListener('resize',() => { if (!panel.hidden) place(); },{passive:true});
    win.addEventListener('scroll',() => { if (!panel.hidden) place(); },{capture:true,passive:true});
    // Phim tim kiem/Enter tren nut kính lup giu nguyen hanh vi tim kiem cu.
    form.addEventListener('submit',close);
    return true;
  }
  return {normalize,prepareRecipes,rankRecipes,safeImage,mount};
});
