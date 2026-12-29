(()=>{
'use strict';
const nav=document.getElementById('ydTodayNav');
const panel=document.getElementById('ydTodayPage');
if(!nav||!panel)return;
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let allRows=[],selected=[],loaded=false;
const message=(t,error=false)=>{const el=$('ydTodayMessage');el.textContent=t;el.dataset.error=String(error);};
const photo=url=>(/^\/uploads\/[\w.-]+$/.test(url||'') ? url : (/^https?:\/\//i.test(url||'')?url:null));
async function request(url,opts={}){
 const token=localStorage.getItem('token');
 if(!token)throw new Error('Bạn cần đăng nhập lại tài khoản Admin.');
 const response=await fetch(url,{...opts,headers:{...(opts.headers||{}),Authorization:'Bearer '+token}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.message||'Không tải được dữ liệu (HTTP '+response.status+').');
 return data;
}
function draw(){
 const host=$('ydTodayChoices');
 host.innerHTML=Array.from({length:4},(_,i)=>{
  const id=Number(selected[i]);const row=allRows.find(r=>Number(r.id)===id);
  const src=photo(row?.image_url);
  const options=['<option value="">— Chọn món ăn —</option>',...allRows.map(r=>`<option value="${Number(r.id)}" ${Number(r.id)===id?'selected':''}>${esc(r.title)} (#${Number(r.id)})</option>`)].join('');
  return `<div class="yd-today-choice"><label for="ydTodaySelect${i}">Vị trí ${i+1}</label><select id="ydTodaySelect${i}" data-position="${i}">${options}</select>${src?`<img src="${esc(src)}" alt="Ảnh món đã chọn" loading="lazy">`:'<div class="yd-today-placeholder" aria-hidden="true">🍽</div>'}<small>${esc(row?.title||'Hãy chọn món muốn đưa lên trang chủ.')}</small></div>`;
 }).join('');
 host.querySelectorAll('select').forEach(s=>s.addEventListener('change',()=>{
  selected[Number(s.dataset.position)]=s.value?Number(s.value):null;
  draw();message('');
 }));
}
async function load(){
 message('Đang tải danh sách món ăn...');
 try{
  const data=await request('/api/admin/home-today');
  allRows=Array.isArray(data.data)?data.data:[];
  selected=Array.isArray(data.selected)?data.selected.slice(0,4):[];
  // Chưa cấu hình thì gợi ý bốn món theo ID mới nhất nhưng không tự lưu.
  if(!selected.length)selected=[...allRows].sort((a,b)=>Number(b.id)-Number(a.id)).slice(0,4).map(r=>Number(r.id));
  draw();loaded=true;
  message('Bạn có thể thay món ở bất kỳ vị trí nào rồi bấm Lưu.');
 }catch(err){message(err.message,true);$('ydTodayChoices').textContent='Không thể tải danh sách món.';}
}
function open(){
 document.querySelectorAll('.view').forEach(el=>{el.hidden=el!==panel;});
 document.querySelectorAll('.navbtn').forEach(el=>el.classList.toggle('active',el===nav));
 const heading=$('heading');if(heading)heading.textContent='Món ngon hôm nay';
 if(!loaded)load();
}
// Capture listener ensures original admin router does not overwrite this standalone view.
nav.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();open();},true);
document.querySelector('.sidebar')?.addEventListener('click',e=>{
 const other=e.target.closest('.navbtn');
 if(other&&other!==nav){panel.hidden=true;nav.classList.remove('active');}
},true);
$('ydTodayRefresh').addEventListener('click',load);
$('ydTodayOpenHome').addEventListener('click',()=>window.open('/index.html','_blank','noopener'));
$('ydTodaySave').addEventListener('click',async()=>{
 const ids=selected.map(Number);
 if(ids.length!==4||ids.some(x=>!Number.isSafeInteger(x)||x<=0)||new Set(ids).size!==4){message('Hãy chọn đủ 4 món khác nhau trước khi lưu.',true);return;}
 const button=$('ydTodaySave');button.disabled=true;message('Đang lưu...');
 try{const result=await request('/api/admin/home-today',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({recipe_ids:ids})});message(result.message||'Đã lưu!');}
 catch(e){message(e.message,true)}finally{button.disabled=false}
});
})();
