/* YummyDay V47 - Vegetarian recipe UI. Uses the existing public MySQL API and Favorites module. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => {
    const shape = {
      search:'<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4.5 4.5"/>',
      clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      levels:'<path d="M4 20v-4M9 20v-8M14 20V7M19 20V4"/>',
    }[name] || '';
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
  };
  function validImage(value) {
    const raw = String(value || '').trim();
    if (/^\/(?:uploads|images|assets\/images)\/[A-Za-z0-9._/-]+$/.test(raw) && !raw.includes('..')) return raw;
    try { const u = new URL(raw); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; }
    catch { return ''; }
  }
  const collator = new Intl.Collator('vi', {sensitivity:'base',numeric:true});
  const normalize = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLocaleLowerCase('vi');
  const knownMethods = new Set(['kho','chien','xao','nuong','goi','canh','hap','lau']);
  const state = {all:[],category:'all',page:1,perPage:8,loading:true};
  const search = $('ydvegSearch');
  const sort = $('ydvegSort');
  const method = $('ydvegMethod');
  const getTime = () => document.querySelector('input[name=ydveg-time]:checked')?.value || 'all';
  const getDifficulty = () => document.querySelector('input[name=ydveg-difficulty]:checked')?.value || 'all';
  const cards = $('ydvegCards');
  const pagination = $('ydvegPagination');
  const results = $('ydvegResults');
  const count = $('ydvegCount');
  const filterPanel = $('ydvegSidebar');
  if (!search || !sort || !method || !cards || !pagination || !results || !count || !filterPanel) return;
  const totalTime = r => (Math.max(0, Number(r.prep_minutes)||0) + Math.max(0, Number(r.cook_minutes)||0));
  const methodMatches = (r, category) => {
    const m = String(r.cooking_method || '').toLowerCase();
    if (category==='all') return true;
    if (category==='water') return m==='canh' || m==='lau';
    if (category==='other') return !knownMethods.has(m);
    return m === category;
  };
  const ingredientMatches = (r, keyword) => {
    const haystack = normalize(`${r.title || ''} ${r.description || ''}`);
    const words = {
      tofu:['dau hu','dau phu'],mushroom:['nam'],vegetable:['rau','cu','bap cai','ca rot','su su','cai'],
      beans:['dau xanh','dau den','dau do','hat','ngo','bap','gao','com','mien','bun','pho']
    }[keyword] || [];
    return words.some(x => haystack.includes(x));
  };
  const difficultyMatches = (r, value) => {
    if(value==='all')return true;
    const name=normalize(r.difficulty);
    if(value==='easy')return name.includes('de') || name.includes('easy');
    if(value==='medium')return name.includes('trung binh') || name.includes('medium');
    return name.includes('kho') || name.includes('hard');
  };
  function filtered() {
    const q = normalize(search.value.trim());
    const ingredients = [...document.querySelectorAll('[data-ydveg-ingredient]:checked')].map(x=>x.value);
    const rows = state.all.filter(r => {
      if(!methodMatches(r,state.category)) return false;
      if(method.value!=='all' && String(r.cooking_method)!==method.value) return false;
      if(q && !normalize(`${r.title||''} ${r.description||''}`).includes(q)) return false;
      if(ingredients.length && !ingredients.some(k=>ingredientMatches(r,k))) return false;
      const mins = totalTime(r);
      if(getTime()==='under30' && !(mins>0 && mins<30)) return false;
      if(getTime()==='30to60' && !(mins>=30 && mins<=60)) return false;
      if(getTime()==='over60' && !(mins>60)) return false;
      if(!difficultyMatches(r,getDifficulty())) return false;
      return true;
    });
    if(sort.value==='name') rows.sort((a,b)=>collator.compare(a.title,b.title));
    else if(sort.value==='fast') rows.sort((a,b)=>(totalTime(a)||Number.MAX_SAFE_INTEGER)-(totalTime(b)||Number.MAX_SAFE_INTEGER) || Number(b.id)-Number(a.id));
    else rows.sort((a,b)=>Number(b.id)-Number(a.id));
    return rows;
  }
  function card(r) {
    const id=Number(r.id);
    if(!Number.isSafeInteger(id)||id<1)return '';
    const href=`index.html?recipe=${id}`;
    const title=escape(r.title||'Công thức món chay');
    const src=validImage(r.image_url);
    const img=src?`<img loading="lazy" src="${escape(src)}" alt="${title}">`:'<span class="ydveg-photo-fallback" aria-hidden="true">🥗</span>';
    const mins=totalTime(r);
    const timeText=mins>0?`${mins} phút`:'Chưa cập nhật';
    const difficulty=String(r.difficulty||'').trim()||'Đang cập nhật';
    const description=String(r.description||'').trim();
    const favorite=window.YummyFavorites?.button?.(id,'yd-fav-on-photo')||'';
    return `<article class="ydveg-card"><div class="ydveg-photo"><a class="ydveg-photo-link" href="${href}" aria-label="Xem món ${title}">${img}</a><span class="ydveg-card-tag">🌱 Món chay</span>${favorite}</div><div class="ydveg-card-content"><h3><a href="${href}">${title}</a></h3>${description?`<p class="ydveg-card-desc">${escape(description.slice(0,120))}</p>`:''}<div class="ydveg-meta"><span>${icon('clock')}${escape(timeText)}</span><i aria-hidden="true"></i><span>${icon('levels')}${escape(difficulty)}</span></div></div></article>`;
  }
  function drawPage() {
    const rows=filtered();
    const maxPage=Math.max(1,Math.ceil(rows.length/state.perPage));
    state.page=Math.min(maxPage,Math.max(1,state.page));
    const start=(state.page-1)*state.perPage;
    const current=rows.slice(start,start+state.perPage);
    count.textContent=`${rows.length} / ${state.all.length} món chay`;
    results.textContent=rows.length?`Hiển thị ${start+1}–${start+current.length} trong ${rows.length} món chay`:'Không có món phù hợp với bộ lọc';
    cards.innerHTML=rows.length?current.map(card).join(''):`<div class="ydveg-empty"><strong>Chưa tìm thấy món chay phù hợp</strong><p>Thử từ khóa khác hoặc xóa các bộ lọc để xem lại danh sách.</p><button type="button" data-ydveg-reset>Đặt lại bộ lọc</button></div>`;
    pagination.hidden=maxPage<=1;
    pagination.innerHTML=maxPage<=1?'':[
      `<button type="button" data-ydveg-page="${state.page-1}" ${state.page===1?'disabled':''} aria-label="Trang trước">‹</button>`,
      ...Array.from({length:maxPage},(_,i)=>`<button type="button" data-ydveg-page="${i+1}" ${i+1===state.page?'aria-current="page"':''} aria-label="Trang ${i+1}">${i+1}</button>`),
      `<button type="button" data-ydveg-page="${state.page+1}" ${state.page===maxPage?'disabled':''} aria-label="Trang tiếp">›</button>`
    ].join('');
    window.YummyFavorites?.sync?.();
  }
  function rerender(){state.page=1;drawPage();}
  function reset(){
    search.value='';sort.value='newest';method.value='all';
    document.querySelector('input[name=ydveg-time][value=all]').checked=true;
    document.querySelector('input[name=ydveg-difficulty][value=all]').checked=true;
    document.querySelectorAll('[data-ydveg-ingredient]').forEach(x=>{x.checked=false;});
    state.category='all';
    document.querySelectorAll('[data-ydveg-category]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.ydvegCategory==='all')));
    rerender();
  }
  for(const el of [search,sort,method]) el.addEventListener(el===search?'input':'change',rerender);
  document.querySelectorAll('input[name=ydveg-time],input[name=ydveg-difficulty]').forEach(el=>el.addEventListener('change',rerender));
  document.querySelectorAll('[data-ydveg-ingredient]').forEach(el=>el.addEventListener('change',rerender));
  document.querySelectorAll('[data-ydveg-category]').forEach(el=>el.addEventListener('click',()=>{
    state.category=el.dataset.ydvegCategory;
    document.querySelectorAll('[data-ydveg-category]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===el)));
    rerender();
  }));
  document.addEventListener('click',e=>{
    const resetButton=e.target.closest('[data-ydveg-reset]');
    if(resetButton){reset();return;}
    const pageButton=e.target.closest('[data-ydveg-page]');
    if(pageButton && !pageButton.disabled){state.page=Number(pageButton.dataset.ydvegPage)||1;drawPage();$('ydvegHeading')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  });
  const toggle=$('ydvegFilterToggle');
  toggle?.addEventListener('click',()=>{
    const opened=filterPanel.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded',String(opened));
  });
  async function init(){
    try {
      const resp=await fetch('/api/recipes/vegetarian',{cache:'no-store'});
      const payload=await resp.json().catch(()=>({}));
      if(!resp.ok)throw new Error(payload.message||`Không tải được món chay (${resp.status}).`);
      state.all=Array.isArray(payload.data)?payload.data:[];
      state.loading=false;
      drawPage();
    } catch(err) {
      count.textContent='Không tải được dữ liệu';
      results.textContent='Vui lòng kiểm tra kết nối tới máy chủ.';
      cards.innerHTML=`<div class="ydveg-empty"><strong>Không thể tải danh sách món chay</strong><p>${escape(err.message || 'Lỗi kết nối')}</p><button type="button" id="ydvegRetry">Thử lại</button></div>`;
      pagination.hidden=true;
      $('ydvegRetry')?.addEventListener('click',()=>{cards.innerHTML='<div class="ydveg-empty">Đang tải lại...</div>';init();},{once:true});
    }
  }
  cards.addEventListener('error',e=>{if(e.target?.matches('img')){e.target.style.display='none';e.target.parentElement?.insertAdjacentHTML('beforeend','<span class="ydveg-photo-fallback" aria-hidden="true">🥗</span>');}},{capture:true});
  init();
})();
