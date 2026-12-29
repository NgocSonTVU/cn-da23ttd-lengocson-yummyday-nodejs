/* YummyDay V35 – only apply content that has been saved by admin. */
(()=>{'use strict';
 const page=location.pathname.split('/').pop()||'index.html';
 const slots={
  'index.html':{text:[['home_title_first','#homeHeroTitle .modern-headline-first'],['home_title_second','#homeHeroTitle .modern-headline-second'],['home_description','.modern-hero-copy > p']],images:[['home-cover','.modern-hero-photo img','src']]},
  'mon-chay.html':{text:[['recipes_title','#vegetarianHeroTitle'],['recipes_description','.vegetarian-banner-copy > p']],images:[['veg-cover','.vegetarian-banner-art','src']]},
  'dung-cu-bep.html':{text:[['tools_title','.hero .hero-copy h1'],['tools_description','.hero .hero-copy p']],images:[['tools-cover','.hero-art img','src']]},
  'gioi-thieu.html':{text:[['about_title','#yd-about-title'],['about_subtitle','#yd-about-subtitle']],images:[['about-cover','.yd-about-hero-photo img','src'],['about-story','.yd-about-story-main','src']]},
  'lien-he.html':{text:[['contact_title','.ydc-hero h1'],['contact_description','.ydc-hero p']],images:[['contact-cover','.ydc-hero','background']]}
 };
 const config=slots[page];if(!config)return;
 const safeImage=url=>typeof url==='string' && ((/^\/(?:uploads|images)\/[A-Za-z0-9._/-]+$/.test(url)&&!url.includes('..'))||/^https:\/\/[^\s<>"']+$/.test(url));
 async function get(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
 async function start(){
  try{const {data={}}=await get('/api/site/content');for(const [key,selector] of config.text){const el=document.querySelector(selector);if(el && typeof data[key]==='string' && data[key].trim())el.textContent=data[key];}}
  catch(err){console.warn('[YummyDay V35 text]',err.message);}
  await Promise.all(config.images.map(async([placement,selector,type])=>{
   try{const {data=[]}=await get('/api/site/banners?placement='+encodeURIComponent(placement));const first=data.find(x=>safeImage(x.image_url));if(!first)return;
    const el=document.querySelector(selector);if(!el)return;
    if(type==='background'){
      const url=first.image_url;el.style.backgroundImage='linear-gradient(90deg,rgba(255,255,255,.75),rgba(255,255,255,.22)),url("'+url.replace(/"/g,'%22')+'")';el.style.backgroundSize='cover';el.style.backgroundPosition='center';
    }else el.src=first.image_url;
   }catch(err){console.warn('[YummyDay V35 image]',placement,err.message);}
  }));
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
