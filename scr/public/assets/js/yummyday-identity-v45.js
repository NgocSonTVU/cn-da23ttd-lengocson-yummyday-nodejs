/* YummyDay V45 — dong bo ten tai khoan tu ho so; khong bao gio hien so dien thoai. */
(() => {
  'use strict';
  if (window.YummyIdentityV45) return;

  const fullName = user => {
    if (!user || typeof user !== 'object') return 'Tài khoản';
    for (const field of ['full_name', 'display_name', 'name']) {
      if (typeof user[field] === 'string' && user[field].trim()) return user[field].trim();
    }
    const legacy = String(user.username || '').trim();
    // Older accounts might not have full_name. Do not expose a telephone number or an email.
    if (legacy && !/^[+\d\s().-]{9,}$/.test(legacy) && !legacy.includes('@')) return legacy;
    return 'Tài khoản';
  };
  const readUser = () => {
    try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
  };
  const roleLabel = user => user && user.role === 'admin' ? 'Quản trị viên' : 'Thành viên';
  const activeHeader = () => document.querySelector('#ydHomeHeader, #ydSharedHeader');

  function updateView(user) {
    const header = activeHeader();
    if (!header || !user || !localStorage.getItem('token')) return;
    const summary = header.querySelector('.yd-account-menu > .yd-account-trigger');
    if (!summary) return;
    let name = summary.querySelector('.yd-account-name');
    if (!name) {
      name = document.createElement('span');
      name.className = 'yd-account-name';
      const chevron = summary.querySelector('.yd-nav-icon--chevron, .fa-chevron-down');
      summary.insertBefore(name, chevron);
    }
    let textBlock = summary.querySelector('.yd-account-text');
    if (!textBlock) {
      textBlock = document.createElement('span');
      textBlock.className = 'yd-account-text';
      name.parentNode.insertBefore(textBlock, name);
      textBlock.append(name);
    }
    let role = textBlock.querySelector('.yd-account-role');
    if (!role) {
      role = document.createElement('small');
      role.className = 'yd-account-role';
      textBlock.append(role);
    }
    const displayName = fullName(user);
    name.textContent = displayName;
    name.title = displayName;
    role.textContent = roleLabel(user);
    summary.title = displayName + ' — ' + role.textContent;
    summary.setAttribute('aria-label', 'Tài khoản: ' + displayName + ', ' + role.textContent);
    const avatar = summary.querySelector('.yd-account-avatar');
    if (avatar) avatar.textContent = Array.from(displayName)[0]?.toLocaleUpperCase('vi-VN') || 'Y';
    const panel = header.querySelector('.yd-account-panel');
    if (panel) {
      const existingAdmin = panel.querySelector('.yd-account-admin, a[href="admin.html"]');
      if (user.role === 'admin' && !existingAdmin) {
        const a = document.createElement('a');
        a.href = 'admin.html'; a.className = 'yd-account-admin';
        a.textContent = '⚙ Trang quản trị';
        const logout = panel.querySelector('.yd-menu-logout, #logoutUser');
        panel.insertBefore(a, logout || null);
      } else if (user.role !== 'admin' && existingAdmin) existingAdmin.remove();
    }
  }
  function syncFromCache() {
    const user = readUser();
    if (user) updateView(user);
  }
  let inFlight = null;
  async function refresh() {
    syncFromCache();
    const token = localStorage.getItem('token');
    if (!token || !activeHeader()) return;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const response = await fetch('/api/me/profile', {
          headers: { Authorization: 'Bearer ' + token }, cache: 'no-store'
        });
        if (!response.ok) return; // A network/auth failure must not erase account data.
        const payload = await response.json();
        const profile = payload && payload.data;
        if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return;
        // Ignore a response from an older login if the user switched accounts mid-request.
        if (localStorage.getItem('token') !== token) return;
        const previous = readUser() || {};
        const current = { ...previous, ...profile };
        localStorage.setItem('user', JSON.stringify(current));
        updateView(current);
      } catch (_) { /* Offline: keep the last cached name, never break navigation. */ }
    })();
    try { await inFlight; } finally { inFlight = null; }
  }
  window.YummyIdentityV45 = { syncFromCache, refresh };
  syncFromCache();
  refresh();
  window.addEventListener('storage', event => {
    if (event.key === 'user' || event.key === 'token') syncFromCache();
  });
  window.addEventListener('yummyday:profile-updated', refresh);
  window.addEventListener('pageshow', syncFromCache);
})();
