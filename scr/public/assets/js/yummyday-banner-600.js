/* YummyDay V17 – slide trang chu duoc quan ly tu Admin / MySQL.
   Neu API CMS tam khong kha dung thi giu nguyen 5 anh goc. */
(()=>{'use strict';
  const fallback=[
    ['/images/yummyday-hero-tuoi-moi.jpg','Ảnh YummyDay ban đầu'],
    ['/images/hero-01-com-gia-dinh.webp','Mâm cơm gia đình Việt'],
    ['/images/hero-02-quay-bep-am-cung.webp','Quầy bếp ấm cúng'],
    ['/images/hero-03-ban-tiec-thinh-soan.webp','Bàn ăn ngon'],
    ['/images/hero-04-rau-cu-trai-cay.webp','Rau củ trái cây tươi']
  ];
  async function loadSlides(){
    try{
      const r=await fetch('/api/site/banners?placement=home-hero',{cache:'no-store'});
      if(!r.ok)throw Error('CMS chưa sẵn sàng');const j=await r.json();
      return (j.data||[]).map(b=>[b.image_url,b.title]);
    }catch(e){console.warn('[YummyDay banner] Dùng ảnh dự phòng:',e.message);return fallback;}
  }
  async function init(){
    const hero=document.querySelector('body.page-home .modern-hero');
    if(!hero || hero.dataset.ydBanner600==='ready')return;
    const photo=hero.querySelector('.modern-hero-photo');if(!photo)return;
    hero.dataset.ydBanner600='ready';hero.classList.add('yd-hero-600');photo.classList.add('yd-auto-carousel');
    const slides=await loadSlides();
    if(!slides.length){photo.hidden=true;return;}
    photo.replaceChildren();
    const imgs=slides.map(([src,label],i)=>{
      const image=document.createElement('img');image.className='yd-hero-slide'+(i===0?' yd-hero-active':'');
      image.alt='';image.setAttribute('aria-hidden','true');image.src=src;image.decoding='async';
      image.dataset.scene=label;image.addEventListener('error',()=>image.dataset.failed='1');photo.append(image);return image;
    });
    const dotsHolder=document.createElement('div');dotsHolder.className='yd-hero-dots';dotsHolder.setAttribute('role','group');dotsHolder.setAttribute('aria-label','Chọn ảnh giới thiệu YummyDay');
    const dots=imgs.map((_,i)=>{const dot=document.createElement('button');dot.type='button';dot.className='yd-hero-dot';dot.setAttribute('aria-label',`Xem ảnh ${i+1}`);dot.setAttribute('aria-pressed',String(i===0));dotsHolder.append(dot);return dot;});
    hero.append(dotsHolder);if(imgs.length===1){dotsHolder.hidden=true;return;}
    let current=0,timer=null;const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
    function show(i){if(i===current||imgs[i].dataset.failed==='1')return;imgs[current].classList.remove('yd-hero-active');dots[current].setAttribute('aria-pressed','false');
      imgs[i].classList.add('yd-hero-active');dots[i].setAttribute('aria-pressed','true');current=i;}
    function next(){for(let t=1;t<imgs.length;t++){const i=(current+t)%imgs.length;if(imgs[i].dataset.failed==='1')continue;
      if(imgs[i].complete&&imgs[i].naturalWidth>0){show(i);return;}}}
    function stop(){if(timer!==null){clearInterval(timer);timer=null;}}
    function start(){if(timer!==null||document.hidden||reduce.matches)return;timer=setInterval(next,4000);}
    function restart(){stop();start();}
    dots.forEach((d,i)=>d.addEventListener('click',()=>{if(imgs[i].complete&&imgs[i].naturalWidth>0)show(i);else imgs[i].addEventListener('load',()=>show(i),{once:true});restart();}));
    document.addEventListener('visibilitychange',()=>document.hidden?stop():start());window.addEventListener('pagehide',stop,{once:true});
    if(typeof reduce.addEventListener==='function')reduce.addEventListener('change',restart);start();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
