/* YummyDay V49: entrance effect for existing hero text; no data/API hooks. */
(function () {
  'use strict';
  function init() {
    var hero = document.querySelector('.page-home .modern-hero') ||
               document.querySelector('.kitchen-v43 .hero');
    if (!hero || !hero.querySelector('.modern-hero-copy, .hero-copy')) return;
    var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq && mq.matches) return;
    hero.classList.add('yd49-animate');
    // Replay when restoring this page from the browser's back-forward cache.
    window.addEventListener('pageshow', function (event) {
      if (!event.persisted || (mq && mq.matches)) return;
      hero.classList.remove('yd49-animate');
      void hero.offsetWidth;
      hero.classList.add('yd49-animate');
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else init();
}());
