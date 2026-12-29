/* YummyDay banner slides: dung lai anh hien tai + 4 anh moi.
   Tu dong 6 giay/anh, fade nhe. Khong thay doi script cong thuc / MySQL. */
(function () {
  'use strict';
  const sources = [
    ['images/hero-01-com-gia-dinh.webp', 'Mâm cơm gia đình Việt'],
    ['images/hero-02-quay-bep-am-cung.webp', 'Quầy bếp ấm cúng'],
    ['images/hero-03-ban-tiec-thinh-soan.webp', 'Bàn ăn thịnh soạn'],
    ['images/hero-04-rau-cu-trai-cay.webp', 'Rau củ và trái cây tươi']
  ];
  function initialize() {
    const hero = document.querySelector('body.page-home .modern-hero');
    if (!hero || hero.dataset.ydSlideshow === 'ready') return;
    const photo = hero.querySelector('.modern-hero-photo');
    const original = photo && photo.querySelector('img');
    if (!original) return;
    hero.dataset.ydSlideshow = 'ready';
    photo.classList.add('yd-auto-carousel');
    original.classList.add('yd-hero-slide', 'yd-hero-active');
    // Dung anh banner goc (neu co) lam anh dau tien; them 4 anh moi.
    const imgs = [original];
    for (const [src, name] of sources) {
      const img = document.createElement('img');
      img.className = 'yd-hero-slide';
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      img.src = src;
      img.decoding = 'async';
      img.dataset.ydScene = name;
      img.addEventListener('error', () => { img.dataset.ydFailed = '1'; });
      photo.appendChild(img);
      imgs.push(img);
    }
    let current = 0;
    let timer = null;
    function next() {
      for (let step = 1; step < imgs.length; step++) {
        const i = (current + step) % imgs.length;
        if (imgs[i].dataset.ydFailed === '1') continue;
        imgs[current].classList.remove('yd-hero-active');
        imgs[i].classList.add('yd-hero-active');
        current = i;
        return;
      }
    }
    function stop() { if (timer !== null) { clearInterval(timer); timer = null; } }
    function start() {
      if (timer !== null || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      timer = setInterval(next, 6000);
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    window.addEventListener('pagehide', stop, { once: true });
    start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
