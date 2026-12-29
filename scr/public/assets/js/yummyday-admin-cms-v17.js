/* YummyDay Admin CMS V17 – du lieu that, giu CRUD va thong ke cu */
(()=>{'use strict';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const token=()=>localStorage.getItem('token')||'';
 const PLACE={ 'home-hero':'Ảnh đầu trang chủ','home-secondary':'Giữa trang chủ',recipes:'Món chay (ảnh đầu trang)',tools:'Dụng cụ bếp',contact:'Liên hệ',about:'Giới thiệu','home-cover':'Trang chủ – ảnh nền đầu trang','veg-cover':'Món chay – ảnh minh họa','tools-cover':'Dụng cụ – ảnh đầu trang','about-cover':'Giới thiệu – ảnh đầu trang','about-story':'Giới thiệu – ảnh câu chuyện','contact-cover':'Liên hệ – ảnh nền'};
 let cmsPage=null,banners=[],editingBanner=null,listType=null;
 const visibility={recipe:new Map(),ingredient:new Map()};
 async function api(path,options={}){
   const response=await fetch(path,{...options,headers:{Authorization:`Bearer ${token()}`,...options.headers}});
   const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.message||`Lỗi ${response.status}`);return payload;
 }
 function message(id,msg,bad=false){const el=$(id);if(!el)return;el.textContent=msg;el.classList.toggle('error',bad);}
 function showCms(page){
   cmsPage=page;document.querySelectorAll('.content > .view').forEach(el=>el.hidden=true);
   const inbox=$('ydcaPanel');if(inbox)inbox.hidden=true;
   document.querySelectorAll('.yd-v17-cms-view').forEach(el=>el.hidden=el.id!==`yd-v17-${page}`);
   document.querySelectorAll('.sidebar .navbtn').forEach(b=>b.classList.toggle('active',b.dataset.cmsPage===page));
   const labels={banners:'Banner',about:'Nội dung các trang',settings:'Cấu hình hệ thống'};
   $('heading').textContent=labels[page];
   if(page==='banners')loadBanners();else loadContent();
 }
 document.querySelectorAll('[data-cms-page]').forEach(btn=>btn.addEventListener('click',()=>showCms(btn.dataset.cmsPage)));
 document.querySelectorAll('.sidebar [data-page],.sidebar [data-yd-contact-inbox]').forEach(btn=>btn.addEventListener('click',()=>{
   cmsPage=null;document.querySelectorAll('.yd-v17-cms-view').forEach(el=>el.hidden=true);
 }));
 // Bang quan ly banner
 async function loadBanners(){
   message('yd-v17-banner-status','Đang tải danh sách...');
   try{const p=await api('/api/admin/cms/banners');banners=p.data||[];renderBanners();message('yd-v17-banner-status','');}
   catch(e){message('yd-v17-banner-status',e.message,true);}
 }
 function renderBanners(){
   const filtered=banners.filter(b=>$('yd-v17-banner-filter').value==='all'||b.placement===$('yd-v17-banner-filter').value);
   $('yd-v17-banner-count').textContent=`${filtered.length} banner`;
   $('yd-v17-banner-rows').innerHTML=filtered.map(b=>`<tr>
     <td><img class="yd-v17-banner-thumb" src="${esc(b.image_url)}" alt="Ảnh ${esc(b.title)}" loading="lazy"></td>
     <td><strong>${esc(b.title)}</strong></td><td><span class="yd-v17-pill">${esc(PLACE[b.placement]||b.placement)}</span></td>
     <td>${Number(b.sort_order)||0}</td>
     <td><label class="yd-v17-switch"><input type="checkbox" data-banner-toggle="${Number(b.id)}" ${Number(b.is_visible)?'checked':''} aria-label="Hiển thị banner ${esc(b.title)}"><span class="yd-v17-switch-label">${Number(b.is_visible)?'Đang hiển thị':'Đã ẩn'}</span></label></td>
     <td><div class="yd-v17-action-buttons"><button class="btn sm" type="button" data-banner-edit="${Number(b.id)}" title="Chỉnh sửa">✎ Sửa</button><button class="btn sm yd-v17-delete" type="button" data-banner-delete="${Number(b.id)}" title="Xóa">♧ Xóa</button></div></td></tr>`).join('')||'<tr><td colspan="6" class="empty">Chưa có banner tại vị trí này.</td></tr>';
 }
 $('yd-v17-banner-filter').addEventListener('change',renderBanners);
 function openEditor(b){
   editingBanner=b?.id||null;
   $('yd-v17-banner-dialog-title').textContent=b?'Chỉnh sửa banner':'Thêm banner';
   $('yd-v17-banner-form').reset();
   $('yd-v17-banner-title').value=b?.title||'';
   $('yd-v17-banner-placement').value=b?.placement||'home-hero';
   $('yd-v17-banner-order').value=b?.sort_order??1;
   $('yd-v17-banner-url').value=b?.image_url||'';
   preview(b?.image_url||'');$('yd-v17-banner-editor').showModal();
 }
 function preview(src){const el=$('yd-v17-banner-preview');el.hidden=!src;if(src)el.src=src;else el.removeAttribute('src');}
 $('yd-v17-banner-add').addEventListener('click',()=>openEditor(null));
 $('yd-v17-banner-close').addEventListener('click',()=>$('yd-v17-banner-editor').close());
 $('yd-v17-banner-cancel').addEventListener('click',()=>$('yd-v17-banner-editor').close());
 $('yd-v17-banner-upload').addEventListener('change',()=>{
   const file=$('yd-v17-banner-upload').files[0];if(!file)return;
   const url=URL.createObjectURL(file);preview(url);
   $('yd-v17-banner-editor').addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
 });
 $('yd-v17-banner-url').addEventListener('input',e=>{if(!$('yd-v17-banner-upload').files.length)preview(e.target.value.trim());});
 $('yd-v17-banner-form').addEventListener('submit',async e=>{
   e.preventDefault();const btn=e.submitter||$('yd-v17-banner-form').querySelector('[type=submit]');btn.disabled=true;
   const data=new FormData();
   data.append('title',$('yd-v17-banner-title').value.trim());data.append('placement',$('yd-v17-banner-placement').value);
   data.append('sort_order',$('yd-v17-banner-order').value);data.append('image_url',$('yd-v17-banner-url').value.trim());
   const file=$('yd-v17-banner-upload').files[0];if(file)data.append('bannerImage',file);
   try{
     const edit=editingBanner;await api(edit?`/api/admin/cms/banners/${edit}`:'/api/admin/cms/banners',{method:edit?'PUT':'POST',body:data});
     $('yd-v17-banner-editor').close();await loadBanners();message('yd-v17-banner-status',edit?'Đã cập nhật banner.':'Đã thêm banner.');
   }catch(e){message('yd-v17-banner-status',e.message,true);alert(e.message);}finally{btn.disabled=false;}
 });
 $('yd-v17-banner-rows').addEventListener('click',async e=>{
   const edit=e.target.closest('[data-banner-edit]'),del=e.target.closest('[data-banner-delete]');
   if(edit){openEditor(banners.find(b=>Number(b.id)===Number(edit.dataset.bannerEdit)));return;}
   if(!del)return;const id=Number(del.dataset.bannerDelete),item=banners.find(b=>Number(b.id)===id);
   if(!confirm(`Xóa banner “${item?.title||id}”? Hình ảnh sẽ không còn xuất hiện tại vị trí đã chọn.`))return;
   del.disabled=true;try{await api(`/api/admin/cms/banners/${id}`,{method:'DELETE'});await loadBanners();message('yd-v17-banner-status','Đã xóa banner.');}
   catch(err){message('yd-v17-banner-status',err.message,true);del.disabled=false;}
 });
 $('yd-v17-banner-rows').addEventListener('change',async e=>{
   const box=e.target.closest('[data-banner-toggle]');if(!box)return;box.disabled=true;
   try{await api(`/api/admin/cms/banners/${Number(box.dataset.bannerToggle)}/visibility`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({is_visible:box.checked})});
     await loadBanners();message('yd-v17-banner-status','Đã lưu trạng thái ẩn/hiện banner.');}
   catch(err){box.checked=!box.checked;message('yd-v17-banner-status',err.message,true);}finally{box.disabled=false;}
 });
 // Gioi thieu + cau hinh website
 async function loadContent(){
   try{const {data}=await api('/api/admin/cms/content');
     $('yd-v17-about-title').value=data.about_title||'';$('yd-v17-about-subtitle').value=data.about_subtitle||'';
     $('yd-v17-about-body').value=data.about_body||'';$('yd-v17-tagline').value=data.site_tagline||'';
     $('yd-v17-email').value=data.contact_email||'';$('yd-v17-footer').value=data.footer_note||'';
   }catch(e){message(cmsPage==='settings'?'yd-v17-settings-status':'yd-v17-about-status',e.message,true);}
 }
 async function saveContent(values,id){message(id,'Đang lưu…');try{const p=await api('/api/admin/cms/content',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});message(id,p.message);}catch(e){message(id,e.message,true);}}
 $('yd-v17-about-form').addEventListener('submit',e=>{e.preventDefault();saveContent({about_title:$('yd-v17-about-title').value,about_subtitle:$('yd-v17-about-subtitle').value,about_body:$('yd-v17-about-body').value},'yd-v17-about-status');});
 $('yd-v17-settings-form').addEventListener('submit',e=>{e.preventDefault();saveContent({site_tagline:$('yd-v17-tagline').value,contact_email:$('yd-v17-email').value,footer_note:$('yd-v17-footer').value},'yd-v17-settings-status');});
 // An/hien THUC TE cho mon an & nguyen lieu; giu lai editor CRUD cu.
 async function refreshVisibility(type){
   try{const p=await api('/api/admin/cms/visibility/'+type);visibility[type]=new Map((p.data||[]).map(r=>[Number(r.entity_id),Number(r.is_visible)!==0]));decorateRows();}
   catch(e){console.warn('[YummyDay visibility]',e.message);}
 }
 function decorateRows(){
   const active=document.querySelector('.sidebar .navbtn.active[data-page]')?.dataset.page;
   const type=active==='recipes'?'recipe':active==='ingredients'?'ingredient':null;
   if(!type || cmsPage)return;
   const head=$('tableHead')?.querySelector('tr');if(head && !head.querySelector('.yd-v17-visibility-head')){
     const th=document.createElement('th');th.className='yd-v17-visibility-head';th.textContent='Trạng thái';head.insertBefore(th,head.lastElementChild);
   }
   $('tableBody')?.querySelectorAll('tr').forEach(row=>{
     const existing=row.querySelector('.yd-v17-visibility-cell');
     if(existing){
       const check=existing.querySelector('[data-visibility-id]');
       if(check && !check.disabled){const visible=visibility[type].get(Number(check.dataset.visibilityId))!==false;
         check.checked=visible;check.nextElementSibling.textContent=visible?'Đang hiển thị':'Đã ẩn';}
       return;
     }
     const action=row.querySelector('[data-action="edit"]');if(!action)return;
     const id=Number(action.dataset.id);if(!id)return;
     const vis=visibility[type].get(id)!==false;
     const cell=document.createElement('td');cell.className='yd-v17-visibility-cell';
     const label=document.createElement('label');label.className='yd-v17-switch';
     const check=document.createElement('input');check.type='checkbox';check.checked=vis;check.dataset.visibilityType=type;check.dataset.visibilityId=String(id);
     check.setAttribute('aria-label',`${vis?'Ẩn':'Hiển thị'} ${type==='recipe'?'món ăn':'nguyên liệu'} số ${id}`);
     const span=document.createElement('span');span.className='yd-v17-switch-label';span.textContent=vis?'Đang hiển thị':'Đã ẩn';
     label.append(check,span);cell.append(label);row.insertBefore(cell,row.lastElementChild);
   });
 }
 let decorTimer;
 const table=$('tableBody');if(table)new MutationObserver(()=>{clearTimeout(decorTimer);decorTimer=setTimeout(decorateRows,0);}).observe(table,{childList:true,subtree:false});
 document.querySelectorAll('.sidebar [data-page]').forEach(btn=>btn.addEventListener('click',()=>{
   const type=btn.dataset.page==='recipes'?'recipe':btn.dataset.page==='ingredients'?'ingredient':null;
   if(type){setTimeout(()=>refreshVisibility(type),30);}else{listType=null;}
 }));
 table?.addEventListener('change',async e=>{
   const check=e.target.closest('[data-visibility-id]');if(!check)return;
   check.disabled=true;const type=check.dataset.visibilityType,id=Number(check.dataset.visibilityId),newValue=check.checked;
   try{await api(`/api/admin/cms/visibility/${type}/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({is_visible:newValue})});
     visibility[type].set(id,newValue);check.nextElementSibling.textContent=newValue?'Đang hiển thị':'Đã ẩn';message('feedback','Đã cập nhật trạng thái hiển thị.');}
   catch(e){check.checked=!newValue;message('feedback',e.message,true);}finally{check.disabled=false;}
 });
 // Hoat dong gan day lay tu thong ke backend (khong tao so lieu doanh thu gia).
 (async()=>{
   const stats=$('page-dashboard')?.querySelector('.stats');if(!stats)return;
   const holder=document.createElement('section');holder.id='yd-v17-recent';holder.className='card';holder.innerHTML='<h2>Hoạt động gần đây · Công thức mới cập nhật</h2><ul><li>Đang tải dữ liệu…</li></ul>';
   const board=$('page-dashboard').querySelector('.ydp-sect');(board||stats).insertAdjacentElement('afterend',holder);
   try{const s=await api('/api/admin/stats/full');
     const list=(s.recent||[]).slice(0,5);
     holder.querySelector('ul').innerHTML=list.length?list.map(r=>`<li><span>🍲 ${esc(r.title)}</span><small>${r.created_at?new Date(r.created_at).toLocaleDateString('vi-VN'):'—'}</small></li>`).join(''):'<li>Chưa có công thức mới.</li>';
   }catch(e){holder.querySelector('ul').textContent='Không tải được hoạt động gần đây.';}
 })();
})();
