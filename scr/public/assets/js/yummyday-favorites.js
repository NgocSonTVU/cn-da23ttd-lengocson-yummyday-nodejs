/* YummyDay: Lưu công thức yêu thích riêng theo tài khoản trên MySQL. */
(() => {
  'use strict';
  const saved = new Set();
  let cached = [];
  const loggedIn = () => !!(localStorage.getItem('token') && localStorage.getItem('user'));
  const validId = value => {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  };
  function notify(message, signIn = false) {
    let toast = document.getElementById('ydFavoritesToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'ydFavoritesToast';
      toast.className = 'yd-fav-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.replaceChildren(document.createTextNode(message));
    if (signIn) {
      toast.appendChild(document.createTextNode(' '));
      const link = document.createElement('a'); link.href='auth.html';
      link.textContent='Đăng nhập'; toast.appendChild(link);
    }
    toast.classList.add('show');
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => toast.classList.remove('show'), 4800);
  }
  async function api(path, method = 'GET') {
    const token = localStorage.getItem('token');
    if (!token) throw new Error('Bạn cần đăng nhập để lưu món yêu thích.');
    const response = await fetch(path, {method, headers: {Authorization: `Bearer ${token}`}, cache:'no-store'});
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || 'Không thể cập nhật món yêu thích.');
    return payload;
  }
  function label(id) {return saved.has(id) ? 'Bỏ khỏi món yêu thích' : 'Lưu vào món yêu thích';}
  function button(id, extra = '', showText = false) {
    id = validId(id);
    if (!id) return '';
    const active = saved.has(id);
    return `<button type="button" class="yd-fav-btn ${extra}${active?' is-saved':''}" data-favorite-id="${id}" aria-pressed="${active}" aria-label="${label(id)}" title="${label(id)}"><span class="yd-fav-icon" aria-hidden="true">${active?'♥':'♡'}</span>${showText?`<span class="yd-fav-label">${active?'Đã lưu yêu thích':'Lưu vào yêu thích'}</span>`:''}</button>`;
  }
  function sync() {
    document.querySelectorAll('[data-yd-favorites-count]').forEach(el => {
      el.textContent = String(saved.size);
      el.hidden = saved.size === 0;
      el.setAttribute('aria-label', `${saved.size} công thức yêu thích`);
    });
    document.dispatchEvent(new CustomEvent('yummyday:favorites-count', {detail:{count:saved.size}}));
    document.querySelectorAll('[data-favorite-id]').forEach(el => {
      const id = validId(el.dataset.favoriteId);
      if (!id) return;
      const active = saved.has(id);
      el.classList.toggle('is-saved',active);
      el.setAttribute('aria-pressed',String(active));
      el.setAttribute('aria-label',label(id));
      el.title=label(id);
      const icon=el.querySelector('.yd-fav-icon'); if (icon) icon.textContent=active?'♥':'♡';
      const txt=el.querySelector('.yd-fav-label'); if (txt) txt.textContent=active?'Đã lưu yêu thích':'Lưu vào yêu thích';
    });
  }
  async function list() {
    if (!loggedIn()) {saved.clear();cached=[];sync();return [];}
    const response = await api('/api/me/favorites');
    cached = Array.isArray(response.data) ? response.data : [];
    saved.clear();
    for (const item of cached) {const id=validId(item.recipe_id);if(id)saved.add(id);}
    sync();
    return cached;
  }
  let loading = null;
  function load() {
    if (!loading) loading = list().catch(err => {console.warn('Yêu thích:', err.message);return [];}).finally(()=>{loading=null;});
    return loading;
  }
  async function toggle(id, buttonEl) {
    id=validId(id);if(!id)return;
    if (!loggedIn()) {notify('Đăng nhập để lưu công thức vào yêu thích.', true);return;}
    if (buttonEl?.disabled) return;
    const wasSaved=saved.has(id);
    if (buttonEl) buttonEl.disabled=true;
    try {
      await api(`/api/me/favorites/${id}`,wasSaved?'DELETE':'PUT');
      if(wasSaved) saved.delete(id); else saved.add(id);
      sync();
      notify(wasSaved?'Đã bỏ khỏi danh sách yêu thích.':'♥ Đã lưu món ăn! Bạn có thể tìm lại trong Món yêu thích.');
      document.dispatchEvent(new CustomEvent('yummyday:favorites-changed',{detail:{recipeId:id,saved:!wasSaved}}));
    } catch (err) {notify(err.message);}
    finally {if(buttonEl)buttonEl.disabled=false;}
  }
  document.addEventListener('click', e => {
    const b=e.target.closest('[data-favorite-id]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    toggle(b.dataset.favoriteId,b);
  });
  window.YummyFavorites={button,list,load,isSaved: id=>saved.has(Number(id)),notify,count:()=>saved.size,sync};
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',load,{once:true});
  else load();
})();
