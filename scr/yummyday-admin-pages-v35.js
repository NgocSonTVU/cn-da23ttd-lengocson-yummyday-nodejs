/* YummyDay V35 - page content and additional image slots admin UI */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const groups={
  'index.html':{name:'Trang chủ',fields:[['home_title_first','Dòng tiêu đề thứ nhất'],['home_title_second','Dòng tiêu đề thứ hai'],['home_description','Đoạn mô tả']]},
  'mon-chay.html':{name:'Món chay',fields:[['recipes_title','Tiêu đề đầu trang'],['recipes_description','Mô tả đầu trang']]},
  'dung-cu-bep.html':{name:'Dụng cụ bếp',fields:[['tools_title','Tiêu đề đầu trang'],['tools_description','Mô tả đầu trang']]},
  'gioi-thieu.html':{name:'Giới thiệu',fields:[['about_title','Tiêu đề đầu trang'],['about_subtitle','Mô tả đầu trang']]},
  'lien-he.html':{name:'Liên hệ',fields:[['contact_title','Tiêu đề đầu trang'],['contact_description','Mô tả đầu trang']]}
 };
 const places={
  'home-cover':'Trang chủ – ảnh nền đầu trang',
  'veg-cover':'Món chay – ảnh minh họa mặc định',
  'tools-cover':'Dụng cụ bếp – ảnh minh họa đầu trang',
  'about-cover':'Giới thiệu – ảnh đầu trang',
  'about-story':'Giới thiệu – ảnh câu chuyện',
  'contact-cover':'Liên hệ – ảnh nền đầu trang'
 };
 const form=$('yd-v35-page-form'); if(!form)return;
 const select=$('yd-v35-page-select'),fields=$('yd-v35-page-fields'),status=$('yd-v35-page-status');
 let cache={};
 const token=()=>localStorage.getItem('token')||sessionStorage.getItem('token')||'';
 async function api(url,opts={}){
  const r=await fetch(url,{...opts,headers:{...opts.headers,Authorization:'Bearer '+token()}});
  const body=await r.json().catch(()=>({})); if(!r.ok)throw new Error(body.message||'Lỗi HTTP '+r.status);return body;
 }
 // Reuse existing admin's authenticated API helper if it is exposed; fallback above uses token.
 function render(){
   const page=groups[select.value];if(!page)return;
   fields.replaceChildren();
   for(const [key,label] of page.fields){
     const block=document.createElement('div');block.className='field';
     const caption=document.createElement('label');caption.textContent=label;caption.htmlFor='yd-v35-'+key;
     const input=document.createElement(key.endsWith('description')?'textarea':'input');input.id='yd-v35-'+key;input.name=key;input.className='input';input.maxLength=250;if(input.tagName==='TEXTAREA')input.rows=3;
     input.value=cache[key]||'';block.append(caption,input);fields.append(block);
   }
   status.textContent='';
 }
 for(const [file,g] of Object.entries(groups)){const option=document.createElement('option');option.value=file;option.textContent=g.name;select.append(option);}
 select.addEventListener('change',render);
 async function load(){try{const r=await api('/api/admin/cms/content');cache=r.data||{};render();}catch(e){status.textContent='Không tải được nội dung: '+e.message;}}
 form.addEventListener('submit',async e=>{
   e.preventDefault();const values={};for(const input of fields.querySelectorAll('input,textarea'))values[input.name]=input.value.trim();
   const button=form.querySelector('[type=submit]');button.disabled=true;status.textContent='Đang lưu…';
   try{const r=await api('/api/admin/cms/content',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});Object.assign(cache,values);status.textContent=r.message||'Đã lưu. Hãy mở trang công khai để kiểm tra.';}
   catch(err){status.textContent='Lỗi: '+err.message;}finally{button.disabled=false;}
 });
 // Extend BOTH filter and editor: existing CMS will handle CRUD with the same API.
 for(const id of ['yd-v17-banner-filter','yd-v17-banner-placement']){
   const node=$(id);if(!node)continue;
   for(const [value,label] of Object.entries(places))if(![...node.options].some(o=>o.value===value)){const option=document.createElement('option');option.value=value;option.textContent=label;node.append(option);}
 }
 // Add clear explanation of which images are edited elsewhere.
 const note=$('yd-v35-image-note');if(note)note.textContent='Ảnh nền và ảnh nổi bật của từng trang được chọn bằng mục Vị trí. Ảnh của từng món ăn được quản lý riêng trong Danh sách món ăn.';
 // Content load once admin auth has initialized; API handles role validation.
 load();
})();
