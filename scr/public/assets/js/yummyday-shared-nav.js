/* YummyDay V29 — one icon set and click-only navigation on every public page. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const shared = $('ydSharedHeader');
  const home = document.querySelector('body.page-home .navbar');
  const header = shared || home;
  if (!header || header.dataset.ydNavReady === 'true') return;
  header.dataset.ydNavReady = 'true';
  header.classList.add('yd-nav-stable');

  const drawings = {
    home: '<path fill="currentColor" stroke="none" d="M12 2.6 1.8 11h3v10.4h5.1v-6.2h4.2v6.2h5.1V11h3L12 2.6Z"/>',
    phone: '<path fill="currentColor" stroke="none" d="m6.4 2.5 2.2 4.8a1.3 1.3 0 0 1-.3 1.5L6.7 10a15 15 0 0 0 7.3 7.3l1.2-1.6a1.3 1.3 0 0 1 1.5-.3l4.8 2.2a1.3 1.3 0 0 1 .7 1.4l-.5 2.2a1.4 1.4 0 0 1-1.4 1.1C10 22.3 1.7 14 1.7 3.7a1.4 1.4 0 0 1 1.1-1.4L5 1.8a1.3 1.3 0 0 1 1.4.7Z"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    user: '<circle cx="12" cy="7" r="3.5"/><path d="M4.5 21v-2.5a7.5 7.5 0 0 1 15 0V21Z"/>',
    gear: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M10 2h4l.7 2.5 2.2 1.3 2.5-.6 2 3.5-1.8 1.9v2.8l1.8 1.9-2 3.5-2.5-.6-2.2 1.3L14 22h-4l-.7-2.5-2.2-1.3-2.5.6-2-3.5 1.8-1.9v-2.8L2.6 8.7l2-3.5 2.5.6 2.2-1.3L10 2Zm2 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/>',
    logout: '<path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  };
  function icon(name) {
    const template = document.createElement('template');
    template.innerHTML = `<svg class="yd-nav-icon yd-nav-icon--${name}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${drawings[name]}</svg>`;
    return template.content.firstElementChild;
  }
  function label(text) {
    const span = document.createElement('span');
    span.className = 'yd-nav-label';
    span.textContent = text;
    return span;
  }
  function setLinkContents(element, text, name, trailing = false) {
    if (!element) return;
    element.replaceChildren();
    if (name && !trailing) element.append(icon(name));
    element.append(label(text));
    if (name && trailing) element.append(icon(name));
  }
  function leadingIcon(element, name) {
    if (!element) return;
    for (const child of [...element.children]) {
      if (child.matches('i, svg, .yd-fav-heart')) child.remove();
    }
    const image = icon(name);
    if (name === 'heart') image.classList.add('yd-fav-heart');
    element.prepend(image);
  }

  let account, mobileMenu, mobileButton, methods;
  const homeMethods = home ? $('monNgonDropdown') : null;
  if (shared) {
    mobileMenu = $('ydSharedLinks');
    mobileButton = $('ydSharedMenuButton');
    methods = $('ydSharedMethods');
    account = $('ydSharedAccount');
    const page = location.pathname.split('/').pop();
    const pageKey = ({'mon-chay.html':'vegetarian','dung-cu-bep.html':'tools','gioi-thieu.html':'about','lien-he.html':'contact'})[page] || 'home';
    const names = {home:'Trang chủ',vegetarian:'Món chay',tools:'Dụng cụ bếp',about:'Giới thiệu',contact:'Liên hệ'};
    for (const link of mobileMenu?.querySelectorAll('[data-page]') || []) {
      const key = link.dataset.page;
      setLinkContents(link, names[key] || link.textContent.trim(), key === 'home' ? 'home' : key === 'contact' ? 'phone' : null);
      const current = key === pageKey;
      link.classList.toggle('current', current);
      link.classList.toggle('yd-nav-active', current);
      if (current) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    setLinkContents(methods?.querySelector('summary'), 'Món ngon', 'chevron', true);
    const searchButton = $('ydSharedSearchForm')?.querySelector('button');
    if (searchButton) searchButton.replaceChildren(icon('search'));
    $('ydSharedSearchForm')?.addEventListener('submit', event => {
      event.preventDefault();
      const query = $('ydSharedSearch')?.value.trim();
      if (query) location.href = 'index.html?search=' + encodeURIComponent(query);
    });
    const methodIcons = {all:'◈',kho:'♨',chien:'◉',xao:'✦',nuong:'♨',goi:'❀',canh:'♧',hap:'♨',lau:'♨',khac:'▦'};
    for (const link of methods?.querySelectorAll('[data-method]') || []) {
      if (link.querySelector('.yd-method-icon')) continue;
      const marker = document.createElement('span');
      marker.className = 'yd-method-icon';
      marker.setAttribute('aria-hidden','true');
      marker.textContent = methodIcons[link.dataset.method] || '◈';
      link.prepend(marker);
    }
    let user = null, token = '';
    try {
      user = JSON.parse(localStorage.getItem('user') || 'null');
      token = localStorage.getItem('token') || '';
    } catch { user = null; }
    if (account && user && typeof user === 'object' && !Array.isArray(user) && token) {
      account.dataset.authState = 'signed-in';
      account.replaceChildren();
      const favorite = document.createElement('a');
      favorite.href = 'index.html?favorites=1';
      favorite.className = 'yd-header-favorite yd-shared-favorite';
      favorite.setAttribute('aria-label','Xem món ăn yêu thích');
      const heart = icon('heart'); heart.classList.add('yd-fav-heart');
      const count = document.createElement('span');
      count.className = 'yd-fav-count'; count.setAttribute('data-yd-favorites-count','');
      count.hidden = true; count.textContent = '0';
      favorite.append(heart, label('Yêu thích'), count);
      const profile = document.createElement('details');
      profile.className = 'yd-account-menu'; profile.id = 'ydSharedAccountMenu';
      const trigger = document.createElement('summary'); trigger.className = 'yd-account-trigger';
      const displayName = String(user.username || user.full_name || 'Tài khoản').trim() || 'Tài khoản';
      const avatar = document.createElement('span'); avatar.className = 'yd-account-avatar';
      avatar.setAttribute('aria-hidden','true'); avatar.textContent = (Array.from(displayName)[0] || 'Y').toLocaleUpperCase('vi-VN');
      const name = document.createElement('span'); name.className = 'yd-account-name';
      name.textContent = displayName.slice(0,28); name.title = displayName;
      trigger.append(avatar,name,icon('chevron'));
      const panel = document.createElement('div'); panel.className = 'yd-account-panel';
      panel.id = 'ydSharedAccountPanel'; panel.setAttribute('role','group'); panel.setAttribute('aria-label','Tài khoản');
      const personal = document.createElement('a'); personal.href = 'index.html?profile=1'; personal.className = 'yd-account-personal';
      setLinkContents(personal,'Thông tin cá nhân','user'); panel.append(personal);
      if (user.role === 'admin') {
        const admin = document.createElement('a'); admin.href = 'admin.html'; admin.className = 'yd-account-admin';
        setLinkContents(admin,'Trang quản trị','gear'); panel.append(admin);
      }
      const logout = document.createElement('button'); logout.type = 'button'; logout.className = 'yd-menu-logout';
      setLinkContents(logout,'Đăng xuất','logout');
      logout.addEventListener('click', () => {
        try { localStorage.removeItem('token'); localStorage.removeItem('user'); } catch {}
        location.href = 'auth.html';
      });
      panel.append(logout); profile.append(trigger,panel); account.append(favorite,profile);
      window.YummyFavorites?.sync();
      window.YummyFavorites?.load();
    } else if (account) account.dataset.authState = 'guest';
  } else {
    account = $('auth-section'); mobileMenu = $('navbarNav'); mobileButton = header.querySelector('.navbar-toggler');
    const links = [...header.querySelectorAll('.navbar-nav > .nav-item > .nav-link')];
    const entries = [['home','Trang chủ','home'],['methods','Món ngon','chevron'],['vegetarian','Món chay'],['tools','Dụng cụ bếp'],['about','Giới thiệu'],['contact','Liên hệ','phone']];
    links.forEach((link,index) => {
      const entry = entries[index]; if (!entry) return;
      link.dataset.page = entry[0];
      setLinkContents(link,entry[1],entry[2],entry[0] === 'methods');
      link.classList.toggle('yd-nav-active',entry[0] === 'home');
      if (entry[0] === 'home') link.setAttribute('aria-current','page');
    });
    const searchButton = $('headerSearchForm')?.querySelector('button');
    if (searchButton) searchButton.replaceChildren(icon('search'));
    leadingIcon($('openFavorites'),'heart');
    const personal = $('openProfile');
    if (personal) { personal.classList.add('yd-account-personal'); setLinkContents(personal,'Thông tin cá nhân','user'); }
    const admin = account?.querySelector('.yd-account-panel a[href="admin.html"]');
    if (admin) { admin.classList.add('yd-account-admin'); setLinkContents(admin,'Trang quản trị','gear'); }
    setLinkContents($('logoutUser'),'Đăng xuất','logout');
    const trigger = account?.querySelector('.yd-account-trigger');
    if (trigger) { for (const old of trigger.querySelectorAll(':scope > i, :scope > svg')) old.remove(); trigger.append(icon('chevron')); }
    if (account) account.dataset.authState = trigger ? 'signed-in' : 'guest';
  }

  if (mobileButton) {
    mobileButton.replaceChildren(icon('menu'));
    mobileButton.setAttribute('aria-controls',mobileMenu?.id || '');
    if (!mobileButton.hasAttribute('aria-expanded')) mobileButton.setAttribute('aria-expanded','false');
    mobileButton.setAttribute('aria-label','Mở menu điều hướng');
    if (shared) mobileButton.addEventListener('click', () => {
      const open = mobileMenu.classList.toggle('open');
      mobileButton.setAttribute('aria-expanded',String(open));
      mobileButton.setAttribute('aria-label',open ? 'Đóng menu điều hướng' : 'Mở menu điều hướng');
    });
    else if (mobileMenu) {
      mobileMenu.addEventListener('shown.bs.collapse', () => mobileButton.setAttribute('aria-label','Đóng menu điều hướng'));
      mobileMenu.addEventListener('hidden.bs.collapse', () => mobileButton.setAttribute('aria-label','Mở menu điều hướng'));
    }
  }
  const accountMenu = account?.querySelector('.yd-account-menu');
  function closeMethods() {
    if (methods) methods.open = false;
    if (homeMethods?.classList.contains('show')) window.bootstrap?.Dropdown?.getInstance(homeMethods)?.hide();
  }
  function closeMobile() {
    if (shared) {
      mobileMenu?.classList.remove('open'); mobileButton?.setAttribute('aria-expanded','false');
      mobileButton?.setAttribute('aria-label','Mở menu điều hướng');
    } else if (mobileMenu?.classList.contains('show')) window.bootstrap?.Collapse?.getOrCreateInstance(mobileMenu,{toggle:false}).hide();
  }
  function wireDetails(details,panelId,onOpen) {
    if (!details) return;
    const trigger = details.querySelector(':scope > summary');
    const panel = details.querySelector(':scope > div');
    if (!trigger || !panel) return;
    panel.id = panel.id || panelId;
    trigger.setAttribute('aria-controls',panel.id);
    const sync = () => { trigger.setAttribute('aria-expanded',String(details.open)); if (details.open) onOpen(); };
    trigger.setAttribute('aria-expanded',String(details.open));
    details.addEventListener('toggle',sync);
  }
  wireDetails(accountMenu,'ydAccountPanel',closeMethods);
  wireDetails(methods,'ydSharedMethodsPanel',() => {if(accountMenu) accountMenu.open=false;});
  homeMethods?.addEventListener('show.bs.dropdown',() => {if(accountMenu) accountMenu.open=false;});
  document.addEventListener('click',event => {
    if (accountMenu && !accountMenu.contains(event.target)) accountMenu.open=false;
    if (methods && !methods.contains(event.target)) methods.open=false;
    if (!header.contains(event.target)) { closeMethods(); closeMobile(); }
  });
  document.addEventListener('keydown',event => {
    if (event.key !== 'Escape') return;
    const focusTarget = accountMenu?.open ? accountMenu.querySelector('summary')
      : methods?.open ? methods.querySelector('summary') : null;
    if (accountMenu) accountMenu.open=false;
    closeMethods(); closeMobile(); focusTarget?.focus();
  },true);
  const pressedTimers = new WeakMap();
  header.addEventListener('click',event => {
    const control = event.target.closest?.('a,button,summary');
    if (!control || !header.contains(control)) return;
    clearTimeout(pressedTimers.get(control));
    control.classList.add('yd-nav-pressed');
    pressedTimers.set(control,setTimeout(() => control.classList.remove('yd-nav-pressed'),180));
  });
})();
