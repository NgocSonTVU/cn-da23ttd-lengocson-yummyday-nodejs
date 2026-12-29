/* Progressive reveal; page remains visible when IntersectionObserver is unavailable. */
(function(){
  function init(){
    var items=[].slice.call(document.querySelectorAll('.yd-about32 [data-ab-reveal]'));
    if(!items.length)return;
    if(!('IntersectionObserver' in window)||window.matchMedia('(prefers-reduced-motion: reduce)').matches){items.forEach(function(el){el.classList.add('ab-visible')});return;}
    var observer=new IntersectionObserver(function(entries){entries.forEach(function(e){if(e.isIntersecting){e.target.classList.add('ab-visible');observer.unobserve(e.target)}})},{threshold:.08,rootMargin:'0px 0px 40px 0px'});
    items.forEach(function(el){observer.observe(el)});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
