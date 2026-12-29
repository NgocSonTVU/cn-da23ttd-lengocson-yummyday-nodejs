/* YummyDay kitchen V43: native /api/kitchen-tools API; no fake recipes, no DB changes. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const cleanUrl = value => {
    if (typeof value !== 'string' || !value.trim()) return '';
    if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(value)) return value;
    try {
      const url = new URL(value);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  };
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const images = '/assets/images/yummyday-tools-v43/';
  const toolEmoji = {
    'noi nau an':'🍲', 'chao chong dinh':'🍳', 'noi chien khong dau':'♨️',
    'noi hap':'🍲', 'lo nuong':'🍞', 'may xay sinh to':'🥤',
    'noi com dien':'🍚', 'dao va thot':'🔪', 'may danh trung':'🥚',
    'noi ap suat':'🫕', 'bep nuong':'🔥', 'noi lau':'🍲'
  };
  function fallbackToolImage(name) {
    const key = normalize(name);
    if (key.includes('chao')) return images + 'chao-chong-dinh.webp';
    if (key.includes('chien khong dau')) return images + 'noi-chien-khong-dau.webp';
    if (key.includes('xay sinh to')) return images + 'may-xay-sinh-to.webp';
    if (key.includes('noi com')) return images + 'noi-com-dien.webp';
    if (key.includes('dao') || key.includes('thot')) return images + 'dao-thot.webp';
    if (key.includes('noi hap') || key.includes('xung hap')) return images + 'noi-hap.webp';
    return images + 'dung-cu-khac.webp';
  }
  function picture(item, isRecipe = false) {
    const label = String(isRecipe ? (item.title || 'Món ăn') : (item.name || 'Dụng cụ'));
    const emoji = isRecipe ? '🍽️' : (toolEmoji[normalize(label)] || '🍳');
    const src = cleanUrl(item.image_url) || (isRecipe ? '' : fallbackToolImage(label));
    return `<span class="visual-fallback" aria-hidden="true">${emoji}</span>${src ? `<img loading="lazy" decoding="async" src="${escape(src)}" alt="${escape(label)}" onerror="this.remove()">` : ''}`;
  }
  function categoryIcon(value) {
    const text = normalize(value);
    if (text.includes('dien') || text.includes('may')) return '⚡';
    if (text.includes('so che') || text.includes('dao')) return '🔪';
    if (text.includes('nuong')) return '♨';
    if (text.includes('noi') || text.includes('chao')) return '🍳';
    return '✦';
  }
  const chevron = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
  const book = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>';
  const storeKey = 'yummyday:kitchen:selected:v43';
  let tools = [];
  let category = 'all';
  let selected = new Set();
  let requested = false;
  let requestSequence = 0;

  function renderChosenTools() {
    const own = tools.filter(tool => selected.has(Number(tool.id)));
    $('chosenTools').innerHTML = own.length ? own.slice(0, 6).map(tool =>
      `<span class="selected-token"><span>${escape(tool.name)}</span><button type="button" data-remove="${Number(tool.id)}" aria-label="Bỏ ${escape(tool.name)} khỏi căn bếp">×</button></span>`
    ).join('') + (own.length > 6 ? `<span class="selected-token">+${own.length - 6} dụng cụ</span>` : '')
      : '<span class="selected-empty">Chưa có dụng cụ nào được chọn</span>';
    $('chooseCount').textContent = own.length
      ? `Đã chọn ${own.length} dụng cụ. YummyDay sẽ chỉ rõ món đủ dụng cụ và món còn thiếu.`
      : 'Đánh dấu những dụng cụ bạn có để tìm các món ăn phù hợp trong bếp.';
    $('suggest').disabled = own.length === 0;
  }
  function saveSelection() {
    try { localStorage.setItem(storeKey, JSON.stringify(Array.from(selected))); } catch { /* Storage may be disabled. */ }
  }
  function loadSavedSelection() {
    try {
      const ids = JSON.parse(localStorage.getItem(storeKey) || '[]');
      if (!Array.isArray(ids)) return;
      const actual = new Set(tools.map(tool => Number(tool.id)));
      selected = new Set(ids.map(Number).filter(id => Number.isSafeInteger(id) && actual.has(id)));
    } catch { selected = new Set(); }
  }
  function recipeCard(recipe) {
    const total = Number(recipe.needed_tools);
    const matching = Number(recipe.matching_tools);
    const isCounted = Number.isFinite(total) && total > 0 && Number.isFinite(matching);
    let toolMessage = '';
    if (isCounted) {
      if (recipe.has_all_tools) {
        toolMessage = `<span class="tool-status ready">✓ Đủ dụng cụ (${matching}/${total})</span>`;
      } else {
        const missing = Array.isArray(recipe.missing_tool_names) ? recipe.missing_tool_names.join(', ') : '';
        toolMessage = `<span class="tool-status partial">Có ${matching}/${total} dụng cụ</span>${missing ? `<span class="tool-missing">Cần thêm: ${escape(missing)}</span>` : ''}`;
      }
    }
    const id = Number(recipe.id);
    const action = Number.isSafeInteger(id) && id > 0 ? `<a href="index.html?recipe=${id}">Xem công thức ${chevron}</a>` : '';
    return `<article class="recipe"><div class="recipe-img">${picture(recipe, true)}</div><div class="recipe-body"><strong>${escape(recipe.title || 'Món ăn')}</strong><small>${escape(String(recipe.description || '').slice(0, 115))}</small>${toolMessage}${action}</div></article>`;
  }
  const showRecipes = (rows, emptyMessage) => rows.length ? rows.map(recipeCard).join('')
    : `<div class="empty result-placeholder">${escape(emptyMessage)}</div>`;
  async function get(url, options) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Không tải được dữ liệu từ hệ thống.');
    return data;
  }
  function render() {
    const query = normalize($('search').value.trim());
    const visible = tools.filter(tool => (category === 'all' || String(tool.category) === category) &&
      (normalize(tool.name).includes(query) || normalize(tool.description).includes(query)));
    $('totalCount').textContent = `${visible.length} / ${tools.length} dụng cụ`;
    $('toolGrid').innerHTML = visible.length ? visible.map(tool => {
      const id = Number(tool.id);
      const picked = selected.has(id);
      return `<article class="tool ${picked ? 'picked' : ''}">
        <div class="visual">${picture(tool)}<span class="category"><span class="cat-symbol" aria-hidden="true">${categoryIcon(tool.category)}</span>${escape(tool.category || 'Dụng cụ')}</span></div>
        <div class="tool-body"><h3>${escape(tool.name)}</h3><p>${escape(String(tool.description || 'Khám phá công dụng và cách bảo quản dụng cụ này.').slice(0, 145))}</p>
        <span class="tool-meta">${book} ${Number(tool.recipe_count) || 0} công thức có liên kết</span>
        <div class="tool-actions"><button class="btn" data-detail="${id}" type="button">Xem chi tiết ${chevron}</button>
        <label class="have"><input type="checkbox" data-pick="${id}" aria-label="Tôi có ${escape(tool.name)}" ${picked ? 'checked' : ''}> <span>Tôi có dụng cụ này</span></label></div>
        </div></article>`;
    }).join('') : '<div class="empty" style="grid-column:1/-1">Không tìm thấy dụng cụ phù hợp. Hãy thử từ khóa hoặc bộ lọc khác.</div>';
    renderChosenTools();
  }
  function renderCategories() {
    const categories = [...new Set(tools.map(tool => String(tool.category || '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
    $('filters').innerHTML = `<button class="chip on" data-category="all" type="button" aria-pressed="true">Tất cả</button>` +
      categories.map(value => `<button class="chip" data-category="${escape(value)}" type="button" aria-pressed="false"><span aria-hidden="true">${categoryIcon(value)}</span>${escape(value)}</button>`).join('');
  }
  function resetResults() {
    requestSequence++;
    requested = false;
    $('results').classList.remove('hidden');
    $('resultTitle').textContent = 'Món ăn phù hợp với dụng cụ của bạn';
    $('resultSummary').textContent = 'Kết quả sẽ lấy trực tiếp từ công thức được liên kết trong hệ thống YummyDay.';
    $('recipes').innerHTML = `<div class="empty result-placeholder">${selected.size
      ? 'Bấm “Gợi ý món ăn” để xem những công thức sử dụng dụng cụ bạn đã chọn.'
      : 'Hãy đánh dấu ít nhất một dụng cụ ở phía trên để nhận gợi ý món ăn.'}</div>`;
    $('clearResults').hidden = true;
  }
  function selectionChanged() {
    saveSelection();
    render();
    if (requested && selected.size > 0) loadSuggestions(false);
    else resetResults();
  }
  async function init() {
    try {
      const payload = await get('/api/kitchen-tools');
      tools = Array.isArray(payload.data) ? payload.data : [];
      loadSavedSelection();
      renderCategories();
      render();
      resetResults();
    } catch (error) {
      $('toolGrid').innerHTML = `<div class="empty" style="grid-column:1/-1">${escape(error.message)}. Hãy kiểm tra kết nối đến MySQL và API dụng cụ bếp.</div>`;
      $('totalCount').textContent = 'Không thể tải dữ liệu';
      $('suggest').disabled = true;
      resetResults();
    }
  }
  $('search').addEventListener('input', render);
  $('filters').addEventListener('click', event => {
    const button = event.target.closest('button[data-category]');
    if (!button) return;
    category = button.dataset.category;
    $('filters').querySelectorAll('button').forEach(item => {
      item.classList.toggle('on', item === button);
      item.setAttribute('aria-pressed', String(item === button));
    });
    render();
  });
  $('toolGrid').addEventListener('change', event => {
    const input = event.target.closest('input[data-pick]');
    if (!input) return;
    const id = Number(input.dataset.pick);
    if (input.checked) selected.add(id);
    else selected.delete(id);
    selectionChanged();
  });
  $('chosenTools').addEventListener('click', event => {
    const button = event.target.closest('button[data-remove]');
    if (!button) return;
    selected.delete(Number(button.dataset.remove));
    selectionChanged();
  });
  $('toolGrid').addEventListener('click', async event => {
    const button = event.target.closest('button[data-detail]');
    if (!button) return;
    const dialog = $('detail');
    $('detailTitle').textContent = 'Đang tải dụng cụ...';
    $('detailBody').innerHTML = '<div class="empty">Đang tải hướng dẫn sử dụng...</div>';
    if (!dialog.open) dialog.showModal();
    try {
      const payload = await get(`/api/kitchen-tools/${Number(button.dataset.detail)}`);
      const tool = payload.data;
      if (!tool) throw new Error('Không tìm thấy thông tin dụng cụ.');
      $('detailTitle').textContent = tool.name;
      $('detailBody').innerHTML = `<div class="modal-hero"><div class="visual">${picture(tool)}</div>
        <div><span class="category">${escape(tool.category || 'Dụng cụ bếp')}</span><h2>${escape(tool.name)}</h2><p>${escape(tool.description || '')}</p></div></div>
        <h3>✅ Cách sử dụng</h3><p>${escape(tool.usage_guide || 'Đang cập nhật.')}</p>
        <h3>🧽 Vệ sinh và bảo quản</h3><p>${escape(tool.cleaning_guide || 'Đang cập nhật.')}</p>
        <h3>⚠️ Lưu ý an toàn</h3><p>${escape(tool.safety_notes || 'Đang cập nhật.')}</p>
        <h3>🍽️ Công thức sử dụng dụng cụ này</h3><div class="rec-grid">${showRecipes(Array.isArray(tool.recipes) ? tool.recipes : [], 'Chưa có món nào được Admin liên kết với dụng cụ này.')}</div>`;
    } catch (error) { $('detailBody').textContent = error.message; }
  });
  $('detailClose').addEventListener('click', () => $('detail').close());
  $('detail').addEventListener('click', event => { if (event.target === $('detail')) $('detail').close(); });
  async function loadSuggestions(shouldScroll = true) {
    if (!selected.size) return;
    requested = true;
    const currentRequest = ++requestSequence;
    const ids = [...selected];
    $('results').classList.remove('hidden');
    $('clearResults').hidden = false;
    $('resultTitle').textContent = 'Đang tìm món phù hợp';
    $('resultSummary').textContent = 'Đối chiếu dụng cụ bạn chọn với dữ liệu công thức thực tế.';
    $('recipes').innerHTML = '<div class="empty result-placeholder">Đang tìm món phù hợp với căn bếp của bạn...</div>';
    if (shouldScroll) $('results').scrollIntoView({behavior:'smooth', block:'start'});
    try {
      const payload = await get('/api/kitchen-tools/recommend', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({tool_ids: ids})
      });
      if (currentRequest !== requestSequence) return;
      const recipes = Array.isArray(payload.data) ? payload.data : [];
      const ready = Number(payload.available_count) || 0;
      const partial = Number(payload.partial_count) || 0;
      $('resultTitle').textContent = `Tìm thấy ${recipes.length} món phù hợp`;
      $('resultSummary').textContent = `${ready} món đủ dụng cụ · ${partial} món còn thiếu dụng cụ khác. Những món đủ dụng cụ được ưu tiên.`;
      $('recipes').innerHTML = showRecipes(recipes, 'Chưa có công thức nào liên kết với những dụng cụ bạn chọn. Hãy thử dụng cụ khác hoặc bổ sung liên kết ở Admin.');
    } catch (error) {
      if (currentRequest !== requestSequence) return;
      $('resultTitle').textContent = 'Không tải được món gợi ý';
      $('resultSummary').textContent = 'Kiểm tra lại kết nối với máy chủ.';
      $('recipes').innerHTML = `<div class="empty result-placeholder">${escape(error.message)}</div>`;
    }
  }
  $('suggest').addEventListener('click', () => loadSuggestions(true));
  $('clearResults').addEventListener('click', resetResults);
  init();
})();
