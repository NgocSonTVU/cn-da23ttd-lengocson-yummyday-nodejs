/* YummyDay V17 – banner tai cac vi tri va cau hinh hien thi cong khai */
(()=>{'use strict';
 const page=location.pathname.split('/').pop()||'index.html';
 const placement={'index.html':'home-secondary','mon-chay.html':'recipes','dung-cu-bep.html':'tools','lien-he.html':'contact','gioi-thieu.html':'about'}[page];
 function findAnchor(){
   if(page==='index.html')return document.querySelector('.modern-hero');
   if(page==='mon-chay.html')return document.querySelector('.vegetarian-banner')||document.querySelector('.hero');
   if(page==='dung-cu-bep.html')return document.querySelector('main .hero')||document.querySelector('.hero')||document.querySelector('main');
   if(page==='lien-he.html')return document.querySelector('.ydc-hero');
   if(page==='gioi-thieu.html')return document.querySelector('.yd-v17-about-hero');
 }
 function isSafeImage(value){return /^\/(uploads|images)\/[A-Za-z0-9._/-]+$/.test(value)&&!value.includes('..') || /^https:\/\/[^\s<>"']+$/.test(value);}
 async function init(){
   if(page==='admin.html'||page==='auth.html')return;
   try{
     const c=await fetch('/api/site/content',{cache:'no-store'});
     if(c.ok){const {data={}}=await c.json();
       if(page==='index.html' && data.site_tagline){const kicker=document.querySelector('.modern-hero-kicker');if(kicker){const icon=kicker.querySelector('span');kicker.textContent='';if(icon)kicker.append(icon);kicker.append(document.createTextNode(' '+data.site_tagline));}}
       if(data.footer_note)document.querySelectorAll('.ydf-bottom span').forEach(el=>{el.textContent=data.footer_note;});
       if(page==='lien-he.html'&&data.contact_email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contact_email)){
         const emailLink=document.querySelector('a[href^="mailto:"]');if(emailLink){emailLink.textContent=data.contact_email;emailLink.href='mailto:'+data.contact_email;}
       }
     }
   }catch(e){console.warn('[YummyDay site config]',e.message);}
   if(page==='gioi-thieu.html'){
     try{const r=await fetch('/api/site/content',{cache:'no-store'});if(r.ok){const {data={}}=await r.json();
       const title=document.getElementById('yd-about-title'),sub=document.getElementById('yd-about-subtitle'),body=document.getElementById('yd-about-body');
       if(title)title.textContent=data.about_title||'Giới thiệu YummyDay';if(sub)sub.textContent=data.about_subtitle||'';
       if(body){body.replaceChildren();String(data.about_body||'').split(/\n\s*\n/).filter(Boolean).forEach(t=>{const p=document.createElement('p');p.textContent=t.trim();body.append(p);});}
     }}catch(e){console.warn('[YummyDay about]',e.message);}
   }
   if(!placement)return;
   try{const r=await fetch('/api/site/banners?placement='+encodeURIComponent(placement),{cache:'no-store'});if(!r.ok)return;
     const {data=[]}=await r.json();if(!data.length)return;
     const anchor=findAnchor();if(!anchor)return;
     const section=document.createElement('section');section.className='yd-v17-site-banner';section.setAttribute('aria-label','Banner YummyDay');
     for(const item of data){if(!isSafeImage(item.image_url))continue;const figure=document.createElement('figure'),img=document.createElement('img');img.src=item.image_url;img.alt=item.title||'Banner YummyDay';img.loading='lazy';figure.append(img);
       if(item.title){const text=document.createElement('figcaption');text.textContent=item.title;figure.append(text);}section.append(figure);}
     if(section.children.length){anchor.insertAdjacentElement('afterend',section);}
   }catch(e){console.warn('[YummyDay banner]',e.message);}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
