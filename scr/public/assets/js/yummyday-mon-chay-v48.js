/* YummyDay V48 - Visual-only introduction. Does not touch API, auth or filters. */
(function () {
  'use strict';
  function init() {
    const hero = document.querySelector('.ydveg-page > .ydveg-hero');
    if (!hero || !hero.querySelector('.ydveg-hero-copy')) return;

    // Use the available viewport width rather than 100vw, which includes the
    // desktop scrollbar and can accidentally introduce horizontal scrolling.
    function syncWidth() {
      const width = document.documentElement.clientWidth || window.innerWidth;
      if (!Number.isFinite(width) || width <= 0) return;
      hero.style.setProperty('--ydveg-v48-viewport', `${width}px`);
      hero.style.setProperty('--ydveg-v48-offset', `calc(50% - ${width / 2}px)`);
    }
    syncWidth();
    window.addEventListener('resize', syncWidth, { passive: true });

    const reducedMotion = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    for (const name of ['one', 'two']) {
      if (hero.querySelector(`.ydveg-v48-leaf-${name}`)) continue;
      const leaf = document.createElement('span');
      leaf.className = `ydveg-v48-leaf ydveg-v48-leaf-${name}`;
      leaf.setAttribute('aria-hidden', 'true');
      hero.appendChild(leaf);
    }
    hero.classList.add('ydveg-v48-enter');

    // Browser back-forward cache: replay the short text entrance on return.
    window.addEventListener('pageshow', function (event) {
      if (!event.persisted) return;
      hero.classList.remove('ydveg-v48-enter');
      void hero.offsetWidth;
      hero.classList.add('ydveg-v48-enter');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
}());
