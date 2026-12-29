/* YummyDay V28 – giu CMS noi dung, quan ly anh THUC TE o tung trang, slider 2 giay */
(()=>{'use strict';
 const page=location.pathname.split('/').pop()||'index.html';
 const place={'index.html':'home-secondary','mon-chay.html':'recipes','dung-cu-bep.html':'tools','lien-he.html':'contact','gioi-thieu.html':'about'}[page];
 const safeImage=value => typeof value==='string' && ((/^\/(?:uploads|images)\/[A-Za-z0-9._/-]+$/.test(value)&&!value.includes('..'))||/^https:\/\/[^\s<>"']+$/.test(value));
 async function getJson(url){const res=await fetch(url,{cache:'no-store'});if(!res.ok)throw Error('HTTP '+res.status);return res.json();}
 function createGallery(images,className){
   const root=document.createElement('div');root.className='yd-v28-gallery '+className;
   root.setAttribute('role','region');root.setAttribute('aria-label','Bộ ảnh YummyDay');
   const slides=document.createElement('div');slides.className='yd-v28-slides';root.append(slides);
   const dots=document.createElement('div');dots.className='yd-v28-dots';dots.setAttribute('aria-label','Chọn ảnh');
   let active=0;const nodes=[],buttons=[];
   images.forEach((item,i)=>{
     const img=document.createElement('img');img.className='yd-v28-slide';img.src=item.image_url;
     img.alt=item.title||'Hình ảnh YummyDay';img.decoding='async';img.loading=i===0?'eager':'lazy';
     img.classList.toggle('is-active',i===0);img.setAttribute('aria-hidden',i===0?'false':'true');
     img.addEventListener('error',()=>{img.classList.add('is-broken');if(i===active&&images.length>1)show((i+1)%images.length);});
     slides.append(img);nodes.push(img);
     if(images.length>1){const b=document.createElement('button');b.type='button';b.className='yd-v28-dot';b.setAttribute('aria-label','Xem ảnh '+(i+1));b.setAttribute('aria-pressed',i===0?'true':'false');b.addEventListener('click',()=>{show(i);restart();});dots.append(b);buttons.push(b);}
   });
   if(buttons.length)root.append(dots);
   function show(index){active=index;nodes.forEach((n,i)=>{const chosen=i===active;n.classList.toggle('is-active',chosen);n.setAttribute('aria-hidden',chosen?'false':'true');});buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===active?'true':'false'));}
   const reduce=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
   let timer=null;
   function restart(){if(timer)window.clearInterval(timer);if(buttons.length&&!reduce)timer=window.setInterval(()=>show((active+1)%images.length),2000);}
   if(buttons.length){restart();root.addEventListener('mouseenter',()=>{if(timer)window.clearInterval(timer);});root.addEventListener('mouseleave',restart);root.addEventListener('focusin',()=>{if(timer)window.clearInterval(timer);});root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget))restart();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&timer)window.clearInterval(timer);else restart();});}
   return root;
 }
 function placeGallery(images){
   if(page==='index.html'){
     const anchor=document.querySelector('.modern-hero');if(!anchor)return;
     const wrapper=document.createElement('section');wrapper.className='yd-v28-secondary';wrapper.setAttribute('aria-label','Hình ảnh nổi bật');
     wrapper.append(createGallery(images,'yd-v28-gallery--wide'));anchor.insertAdjacentElement('afterend',wrapper);return;
   }
   if(page==='mon-chay.html'){
     const hero=document.querySelector('.vegetarian-banner'),art=hero?.querySelector('.vegetarian-banner-art');if(!hero||!art)return;
     art.replaceWith(createGallery(images,'yd-v28-gallery--veg'));hero.classList.add('yd-v28-has-gallery');return;
   }
   if(page==='dung-cu-bep.html'){
     const art=document.querySelector('.hero .hero-art');if(!art)return;
     art.replaceChildren(createGallery(images,'yd-v28-gallery--tools'));art.closest('.hero')?.classList.add('yd-v28-has-gallery');return;
   }
   if(page==='lien-he.html'){
     const hero=document.querySelector('.ydc-hero');if(!hero)return;
     hero.prepend(createGallery(images,'yd-v28-gallery--contact'));hero.classList.add('yd-v28-has-gallery');return;
   }
   if(page==='gioi-thieu.html'){
     const photo=document.querySelector('.yd-about-hero-photo');if(!photo)return;
     photo.replaceChildren(createGallery(images,'yd-v28-gallery--about'));photo.closest('.yd-about-hero')?.classList.add('yd-v28-has-gallery');
   }
 }
 async function init(){
   if(page==='admin.html'||page==='auth.html')return;
   try{const {data={}}=await getJson('/api/site/content');
     if(page==='index.html' && data.site_tagline){const kicker=document.querySelector('.modern-hero-kicker');if(kicker){const icon=kicker.querySelector('span');kicker.textContent='';if(icon)kicker.append(icon);kicker.append(document.createTextNode(' '+data.site_tagline));}}
     if(data.footer_note)document.querySelectorAll('.ydf-bottom span').forEach(el=>{el.textContent=data.footer_note;});
     if(page==='lien-he.html'&&data.contact_email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contact_email)){const mail=document.querySelector('a[href^="mailto:"]');if(mail){mail.textContent=data.contact_email;mail.href='mailto:'+data.contact_email;}}
     if(page==='gioi-thieu.html'){
       const title=document.getElementById('yd-about-title'),sub=document.getElementById('yd-about-subtitle'),body=document.getElementById('yd-about-body');
       if(title)title.textContent=data.about_title||'Giới thiệu YummyDay';if(sub)sub.textContent=data.about_subtitle||'';
       if(body){body.replaceChildren();String(data.about_body||'').split(/\n\s*\n/).filter(Boolean).forEach(t=>{const p=document.createElement('p');p.textContent=t.trim();body.append(p);});}
     }
   }catch(e){console.warn('[YummyDay V28 noi dung]',e.message);}
   if(!place)return;
   try{const {data=[]}=await getJson('/api/site/banners?placement='+encodeURIComponent(place));
     const images=data.filter(b=>safeImage(b.image_url));if(images.length)placeGallery(images);
   }catch(e){console.warn('[YummyDay V28 banner]',e.message);}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
