/* YummyDay V53 — recent recipes, cooked shelf and public finished-dish reviews */
(() => {
'use strict';
const API='/api';
const $=id=>document.getElementById(id);
const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const idOf=v=>{const n=Number(v);return Number.isSafeInteger(n)&&n>0?n:0;};
const photoUrl=v=>/^\/uploads\/review-photos-v53\/[a-f0-9]{32}\.(?:jpg|png)$/.test(String(v??''))?v:'';
const imageUrl=v=>{try{const url=new URL(String(v||''),location.origin);return url.origin===location.origin&&/^\/(?:uploads|images|assets\/images)\/[A-Za-z0-9_./%-]+$/.test(url.pathname)?url.pathname:'#';}catch{return '#';}};
const token=()=>localStorage.getItem('token');
const signedIn=()=>Boolean(token()&&localStorage.getItem('user'));
async function api(endpoint,{method='GET',json=null,body=null,auth=false}={}){
  const headers={};if(auth){if(!token())throw new Error('Bạn cần đăng nhập.');headers.Authorization='Bearer '+token();}
  if(json!==null)headers['Content-Type']='application/json';
  let response;
  try{response=await fetch(API+endpoint,{method,headers,body:json!==null?JSON.stringify(json):body,cache:method==='GET'?'no-store':'default'});}
  catch{throw new Error('Không kết nối được YummyDay.');}
  const value=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(value.message||'Yêu cầu không thành công.');
  return value;
}
const formatTime=v=>v?new Date(v).toLocaleDateString('vi-VN'):'';
const itemImage=(v,title)=>{const url=imageUrl(v);return url==='#'?'<div class="yd-v53-placeholder">🍲</div>':`<img loading="lazy" src="${escapeHtml(url)}" alt="${escapeHtml(title||'Món ăn')}">`;};
let currentRecipe=idOf(new URLSearchParams(location.search).get('recipe'));
let waitingFocus=false;
let reviewRequestPending=false;
// V55: Guard detached nodes when the recipe modal is rebuilt while a request is pending.
const activeReview=(form,id)=>Boolean(form?.isConnected&&$('reviewForm')===form&&idOf($('detailBody')?.dataset.recipeId)===id);

// V54: Chỉ cuộn bên trong modal; scrollIntoView() mặc định có thể kéo cả trang nền.
function scrollInsideModal(element,{smooth=false,profile=false}={}){
  const container=profile?document.querySelector('#profileModal .modal-body'):$('detailBody');
  if(!container||!element||!container.contains(element))return;
  const rect=container.getBoundingClientRect(),target=element.getBoundingClientRect();
  const desired=Math.max(0,container.scrollTop+target.top-rect.top-20);
  container.scrollTo({top:desired,behavior:smooth?'smooth':'auto'});
}
// Không làm người dùng bị bật về đầu công thức khi cập nhật đánh giá/ảnh qua API.
function retainReviewPosition(){
  const body=$('detailBody'),before=body?.scrollTop??0,pageY=window.scrollY,id=currentRecipe;
  return ()=>{
    if(!body||id!==currentRecipe||!$('recipeModal')?.classList.contains('show'))return;
    if(body.scrollTop+50<before)body.scrollTop=before;
    if(Math.abs(window.scrollY-pageY)>35)window.scrollTo({top:pageY,behavior:'instant'});
  };
}
function updateReviewStatus(message,kind=''){
  const status=$('reviewStatus');if(!status)return;
  status.textContent=message;
  status.className='small mt-2'+(kind?' text-'+kind:'');
}
function markRecipeLink(){
  document.addEventListener('click',event=>{
    const focus=event.target.closest('[data-yd-v53-review]');
    if(focus){waitingFocus=true;}
    /* YUMMYDAY_REVIEW_MODAL_V56 */
    // Không nhận #detailBody (container) là nút mở công thức.
    const target=event.target.closest('button[data-recipe-id], a[data-recipe-id]');
    if(target){currentRecipe=idOf(target.dataset.recipeId);}
  },true);
}
function recipeCard(item,type){
  const id=idOf(item.recipe_id);if(!id)return '';
  const title=escapeHtml(item.title||'Công thức');
  const rated=Boolean(item.review_id);
  return `<article class="yd-v53-recipe">
    <div class="yd-v53-thumb">${itemImage(item.image_url,item.title)}</div>
    <div class="yd-v53-recipe-content"><strong>${title}</strong>
      <small>${type==='cooked'?'Đã đánh dấu nấu · '+formatTime(item.cooked_at):'Đã xem · '+formatTime(item.viewed_at)}</small>
      <div class="yd-v53-actions"><button type="button" data-recipe-id="${id}">Xem lại công thức</button>
      ${!rated&&type==='cooked'?`<button class="yd-v53-highlight" type="button" data-recipe-id="${id}" data-yd-v53-review="1">★ Đánh giá ngay</button>`:''}
      ${rated?'<span class="yd-v53-rated">✓ Đã đánh giá</span>':''}</div>
    </div></article>`;
}
async function loadShelf(){
  if(!signedIn())return;
  const home=$('ydV53HomeRows'),profile=$('ydV53ProfileRows');
  if(!home&&!profile)return;
  try{
    const result=await api('/me/cooking-shelf',{auth:true});
    const cooked=Array.isArray(result.cooked)?result.cooked:[];
    const recent=Array.isArray(result.recent)?result.recent:[];
    if(home){const items=(cooked.length?cooked.slice(0,3).map(r=>recipeCard(r,'cooked')):recent.slice(0,3).map(r=>recipeCard(r,'recent'))).join('');
      home.innerHTML=items||'<p class="yd-v53-empty">Bạn chưa có công thức gần đây. Hãy mở một công thức hoặc đánh dấu “Đã nấu”.</p>';
      const label=$('ydV53HomeLabel');if(label)label.textContent=cooked.length?'Món bạn đã nấu gần đây':'Công thức đã xem gần đây';
    }
    if(profile){
      const cookedHtml=cooked.slice(0,12).map(r=>recipeCard(r,'cooked')).join('')||'<p class="yd-v53-empty">Chưa có món được đánh dấu đã nấu.</p>';
      const recentHtml=recent.slice(0,12).map(r=>recipeCard(r,'recent')).join('')||'<p class="yd-v53-empty">Chưa có lịch sử xem (cần bật lưu lịch sử trong hồ sơ).</p>';
      profile.innerHTML=`<div class="yd-v53-two-lists"><div><h4>🍳 Đã nấu</h4>${cookedHtml}</div><div><h4>🕘 Xem gần đây</h4>${recentHtml}</div></div>`;
    }
  }catch(err){
    const msg=`<p class="yd-v53-empty">${escapeHtml(err.message)}</p>`;
    if(home)home.innerHTML=msg;if(profile)profile.innerHTML=msg;
  }
}
function insertHome(){
  if(!signedIn()||$('ydV53Home'))return;
  const hero=document.querySelector('.hero-section');if(!hero)return;
  const section=document.createElement('section');section.id='ydV53Home';section.className='yd-v53-section container';
  section.innerHTML=`<div class="yd-v53-heading"><div><span class="yd-v53-eyebrow">CĂN BẾP CỦA BẠN</span>
    <h2 id="ydV53HomeLabel">Món ăn của bạn</h2><p>Quay lại công thức chỉ với một lần chạm, không cần tìm kiếm lại.</p></div>
    <button class="yd-v53-small-action" type="button" id="ydV53OpenMyRecipes">Công thức của tôi ›</button></div>
    <div class="yd-v53-recipe-grid" id="ydV53HomeRows"><p>Đang tải...</p></div>`;
  hero.insertAdjacentElement('afterend',section);
  $('ydV53OpenMyRecipes').addEventListener('click',()=>{const modal=$('profileModal');
    if(!modal)return;const profileButton=$('openProfile');
    if(profileButton)profileButton.click();else window.bootstrap?.Modal?.getOrCreateInstance(modal)?.show();
    setTimeout(()=>scrollInsideModal($('ydV53ProfileSection'),{smooth:true,profile:true}),300);
  });
}
function insertProfile(){
  const body=document.querySelector('#profileModal .modal-body');if(!body||$('ydV53ProfileSection'))return;
  const area=document.createElement('section');area.id='ydV53ProfileSection';area.className='yd-v53-profile-section yd-profile-v21-shelf';
  area.innerHTML=`<h3>📖 Công thức của tôi</h3><p>Danh sách riêng của bạn — chỉ bạn thấy các món đã xem và đánh dấu đã nấu.</p>
    <div id="ydV53ProfileRows" aria-live="polite"><p>Đang tải...</p></div>`;
  const favorites=$('myFavoritesSection');if(favorites)favorites.insertAdjacentElement('beforebegin',area);else body.appendChild(area);
  $('profileModal').addEventListener('show.bs.modal',()=>loadShelf());
}
// V56: Không còn khu ảnh cộng đồng tại Trang chủ.
// Ảnh công khai nằm ngay trong Đánh giá từ cộng đồng của từng công thức.
let selectedFiles=[];
let hasExistingReview=false;
function renderSelection(){
  const area=$('ydV53Preview');if(!area)return;area.textContent='';
  selectedFiles.forEach((file,i)=>{
    const el=document.createElement('div');el.className='yd-v53-selected-file';
    const img=document.createElement('img');img.alt=`Ảnh mới ${i+1}`;
    const url=URL.createObjectURL(file);img.src=url;img.addEventListener('load',()=>URL.revokeObjectURL(url),{once:true});
    const btn=document.createElement('button');btn.type='button';btn.textContent='×';btn.setAttribute('aria-label','Bỏ ảnh '+(i+1));
    btn.addEventListener('click',()=>{const restore=retainReviewPosition();selectedFiles.splice(i,1);renderSelection();requestAnimationFrame(restore);});
    el.append(img,btn);area.append(el);
  });
  const note=$('ydV531SelectedCount');
  if(note)note.textContent=selectedFiles.length
    ? `Đã chọn ${selectedFiles.length} ảnh. Xem trước ở trên. Ảnh chỉ công khai sau khi bạn bấm nút gửi và nhận thông báo thành công.`
    : 'Chưa chọn ảnh mới. Nếu chỉ bấm “Gửi đánh giá”, hệ thống sẽ lưu số sao/bình luận, không đăng ảnh.';
  const uploadBtn=$('ydV531UploadOnly');
  if(uploadBtn){uploadBtn.hidden=!hasExistingReview;uploadBtn.disabled=selectedFiles.length===0;}
}
async function reloadMyReview(id){
  const existing=$('ydV53ExistingPhotos');if(!existing)return;
  try{
    const data=await api('/me/recipe-review/'+id,{auth:true});
    if(id!==currentRecipe||!existing.isConnected||$('ydV53ExistingPhotos')!==existing)return;
    const review=data.data;
    hasExistingReview=Boolean(review);
    renderSelection();
    if(review){
      if(!$('reviewForm')?.dataset.ydV53Changed){
        const rating=$('rating');if(rating)rating.value=String(review.rating);
        const comment=$('reviewComment');if(comment)comment.value=review.comment||'';
      }
      const items=Array.isArray(review.photos)?review.photos:[];
      existing.innerHTML=items.length?`<p class="yd-v53-existing-title">Ảnh đã đăng (${items.length}/3) · Xóa ảnh cũ để thay ảnh khác</p>
        <div class="yd-v53-photo-list">${items.map(p=>{const url=photoUrl(p.url);return url?`<div class="yd-v53-existing-photo">
        <a href="${url}" target="_blank" rel="noopener noreferrer"><img src="${url}" alt="Ảnh đã đăng"></a>
        <button type="button" data-yd-v53-delete-photo="${idOf(p.id)}">Xóa ảnh</button></div>`:'';}).join('')}</div>`:'';
    }else existing.textContent='';
  }catch(err){if(existing.isConnected&&$('ydV53ExistingPhotos')===existing)existing.textContent='Không tải được ảnh đã đăng: '+err.message;}
}
function enhanceDetail(){
  const body=$('detailBody');const id=idOf(body?.dataset.recipeId);
  if(!id||!body?.querySelector('.yd-fav-detail-actions'))return;
  currentRecipe=id;
  if(!body.querySelector('#ydV53CookedButton')){
    const holder=body.querySelector('.yd-fav-detail-actions');
    const wrap=document.createElement('div');wrap.className='yd-v53-cooked-wrap';
    wrap.innerHTML=`<button type="button" id="ydV53CookedButton" class="yd-v53-cooked-button" aria-pressed="false">🍳 Đánh dấu đã nấu món này</button>
      <small id="ydV53CookedStatus">Bạn có thể quay lại món này nhanh hơn sau khi nấu.</small>`;
    holder.insertAdjacentElement('afterend',wrap);
    const cookedButton=wrap.querySelector('#ydV53CookedButton');
    const cookedStatus=wrap.querySelector('#ydV53CookedStatus');
    const stillShowing=()=>cookedButton.isConnected&&$('ydV53CookedButton')===cookedButton&&
      idOf($('detailBody')?.dataset.recipeId)===id;
    cookedButton.addEventListener('click',async()=>{
      if(!stillShowing()||cookedButton.disabled)return;
      const cooked=cookedButton.getAttribute('aria-pressed')==='true';
      cookedButton.disabled=true;
      try{
        await api('/me/cooked/'+id,{method:cooked?'DELETE':'PUT',auth:true});
        if(!stillShowing())return;
        cookedButton.setAttribute('aria-pressed',String(!cooked));
        cookedButton.textContent=!cooked?'✓ Đã nấu · Bỏ đánh dấu':'🍳 Đánh dấu đã nấu món này';
        if(cookedStatus.isConnected)cookedStatus.textContent=!cooked?'Món này đã nằm trong Công thức của tôi.':'Bạn có thể đánh dấu lại sau khi nấu.';
        loadShelf();
      }catch(err){if(stillShowing()&&cookedStatus.isConnected)cookedStatus.textContent=err.message;}
      finally{if(cookedButton.isConnected)cookedButton.disabled=false;}
    });
    api('/me/cooking-shelf',{auth:true}).then(data=>{
      if(!stillShowing())return;
      const yes=(data.cooked||[]).some(item=>Number(item.recipe_id)===id);
      cookedButton.setAttribute('aria-pressed',String(yes));
      cookedButton.textContent=yes?'✓ Đã nấu · Bỏ đánh dấu':'🍳 Đánh dấu đã nấu món này';
    }).catch(()=>{});
  }
  const form=$('reviewForm');
  if(form&&!$('ydV53Photos')){
    const area=document.createElement('div');area.className='yd-v53-photo-upload';
    area.innerHTML=`<label for="ydV53Photos" class="form-label"><i class="fa-solid fa-camera"></i> Ảnh món bạn đã nấu (không bắt buộc)</label>
      <input type="file" id="ydV53Photos" class="form-control" accept="image/jpeg,image/png,.jpg,.jpeg,.png" multiple>
      <small>Chọn tối đa 3 ảnh JPG/PNG · mỗi ảnh tối đa 3 MB. Bạn có thể xóa ảnh đã đăng để thay ảnh khác.</small>
      <div id="ydV53Preview" class="yd-v53-photo-list"></div>
      <p id="ydV531SelectedCount" class="yd-v53-file-counter" role="status">Chưa chọn ảnh mới.</p>
      <div id="ydV53ExistingPhotos"></div>
      <button type="button" id="ydV531UploadOnly" class="yd-v53-small-action" hidden disabled>📷 Đăng ảnh vào đánh giá đã có</button>
      <p class="yd-v53-public-notice">🔓 <strong>Lưu ý:</strong> Ảnh và đánh giá của bạn sẽ hiển thị công khai cho tất cả mọi người, kể cả khách chưa đăng nhập. Không tải lên ảnh có thông tin cá nhân.</p>`;
    const submit=form.querySelector('button[type="submit"]');submit.parentElement.insertBefore(area,submit);
    selectedFiles=[];
    hasExistingReview=false;
    $('ydV531UploadOnly').addEventListener('click',onUploadOnly);
    $('ydV53Photos').addEventListener('change',event=>{
      const restore=retainReviewPosition();
      const list=Array.from(event.target.files||[]);
      const error=list.find(f=>f.size>3*1024*1024||!['image/png','image/jpeg'].includes(f.type));
      if(error){selectedFiles=[];renderSelection();$('reviewStatus').textContent='Chỉ nhận JPG/PNG, mỗi ảnh tối đa 3 MB.';event.target.value='';return;}
      if(list.length>3){selectedFiles=[];renderSelection();$('reviewStatus').textContent='Chọn tối đa 3 ảnh một lần.';event.target.value='';return;}
      selectedFiles=list;renderSelection();
      updateReviewStatus(list.length?`Đã chọn ${list.length} ảnh. Hãy bấm Gửi đánh giá hoặc Đăng ảnh vào đánh giá đã có.`:'');
      requestAnimationFrame(restore);
    });
    form.addEventListener('input',()=>{form.dataset.ydV53Changed='1';});
    reloadMyReview(id);
    renderPublicReviews(id).catch(()=>{});
    if(waitingFocus){waitingFocus=false;setTimeout(()=>scrollInsideModal(form,{smooth:true}),250);}
  }
}
function watchDetail(){
  const area=$('detailBody');if(!area)return;
  const obs=new MutationObserver(()=>enhanceDetail());
  obs.observe(area,{childList:true});
  enhanceDetail();
}
async function renderPublicReviews(id){
  const area=$('reviewList');if(!area)return;
  const payload=await api('/recipes/'+id+'/reviews');
  const reviews=Array.isArray(payload.data)?payload.data:[];
  if(id!==currentRecipe||!area.isConnected||$('reviewList')!==area)return;
  area.innerHTML=reviews.length?reviews.map(r=>{
    const stars='★'.repeat(Math.max(0,Math.min(5,Number(r.rating)||0)));
    const pics=(r.photos||[]).map(p=>{const url=photoUrl(p.url);return url?`<a href="${url}" target="_blank" rel="noopener noreferrer">
      <img loading="lazy" src="${url}" alt="Ảnh thành phẩm do ${escapeHtml(r.username)} chia sẻ"></a>`:'';}).join('');
    return `<div class="review-item"><div class="d-flex justify-content-between gap-2 flex-wrap"><strong>${escapeHtml(r.username||'Thành viên YummyDay')}</strong>
      <small class="text-muted">${escapeHtml(formatTime(r.created_at))}</small></div>
      <div class="review-stars">${stars}</div><p class="small">${escapeHtml(r.comment||'Đánh giá không có bình luận.')}</p>
      ${pics?`<div class="yd-v53-public-photos">${pics}</div>`:''}</div>`;
  }).join(''):'<p class="text-muted">Chưa có đánh giá. Bạn có thể là người đầu tiên!</p>';
}
async function onSubmitReview(event){
  if(event.target?.id!=='reviewForm')return;
  event.preventDefault();
  const form=event.target;
  const id=idOf($('detailBody')?.dataset.recipeId);
  const button=form.querySelector('button[type="submit"]');
  if(!id||!button||reviewRequestPending||!activeReview(form,id))return;
  const status=form.querySelector('#reviewStatus');
  const rating=form.querySelector('#rating');
  const comment=form.querySelector('#reviewComment');
  if(!status||!rating||!comment)return;
  const setStatus=(message,kind='')=>{
    if(!activeReview(form,id)||!status.isConnected)return;
    status.textContent=message;
    status.className='small mt-2'+(kind?' text-'+kind:'');
  };
  const restore=retainReviewPosition(),photos=[...selectedFiles];
  const ratingValue=rating.value,commentValue=comment.value.trim();
  reviewRequestPending=true;button.disabled=true;
  setStatus(photos.length?'Đang lưu đánh giá và tải ảnh thành phẩm...':'Đang lưu đánh giá...');
  try{
    const data=new FormData();
    data.append('rating',ratingValue);
    data.append('comment',commentValue);
    photos.forEach(file=>data.append('photos',file,file.name));
    // V55: exactly one request. All captured inputs belong to the submitted form.
    const reply=await api('/recipes/'+id+'/review-with-photos',{auth:true,method:'POST',body:data});
    if(Number(reply.photos_saved)!==photos.length)throw new Error('Máy chủ chưa xác nhận đủ số ảnh đã gửi. Hãy kiểm tra đánh giá.');
    if(activeReview(form,id)){
      if(photos.length){selectedFiles=[];const input=form.querySelector('#ydV53Photos');if(input)input.value='';renderSelection();}
      setStatus(photos.length
        ? `✓ Đã lưu đánh giá và đăng công khai ${photos.length} ảnh thành phẩm. Bạn có thể xem ảnh ngay bên trái.`
        : '✓ Đã lưu số sao và bình luận. Bạn chưa chọn ảnh thành phẩm.', 'success');
      await Promise.allSettled([renderPublicReviews(id),reloadMyReview(id),loadShelf()]);
      const refreshed=await api('/recipes/'+id,{auth:true}).catch(()=>null);
      if(refreshed?.data&&activeReview(form,id)){
        const avg=$('averageRating'),count=$('reviewCount');
        if(avg)avg.textContent=refreshed.data.average_rating==null?'Chưa có đánh giá':Number(refreshed.data.average_rating).toFixed(1)+'/5';
        if(count)count.textContent=Number(refreshed.data.review_count)||0;
      }
    }
  }catch(err){
    setStatus('Chưa gửi được đánh giá/ảnh: '+err.message+'. Các ảnh đã chọn vẫn được giữ để thử lại.','danger');
  }finally{
    reviewRequestPending=false;
    if(button.isConnected)button.disabled=false;
    if(activeReview(form,id))requestAnimationFrame(restore);
  }
}
// If an older review already exists, publish new photos without changing its rating/comment.
async function onUploadOnly(){
  const form=$('reviewForm'),id=idOf($('detailBody')?.dataset.recipeId);
  const status=form?.querySelector('#reviewStatus'),btn=form?.querySelector('#ydV531UploadOnly');
  if(!id||!status||!btn||!activeReview(form,id)||reviewRequestPending)return;
  if(!hasExistingReview){status.textContent='Bạn cần gửi đánh giá bằng số sao trước khi thêm ảnh.';return;}
  if(!selectedFiles.length){status.textContent='Bạn chưa chọn ảnh. Bấm “Chọn tệp” để thêm ảnh JPG/PNG.';return;}
  const photos=[...selectedFiles],count=photos.length,restore=retainReviewPosition();
  const setStatus=(text,kind='')=>{if(activeReview(form,id)){
    status.className='small mt-2'+(kind?' text-'+kind:'');status.textContent=text;
  }};
  reviewRequestPending=true;btn.disabled=true;
  setStatus(`Đang tải ${count} ảnh lên YummyDay...`);
  try{
    const data=new FormData();photos.forEach(file=>data.append('photos',file,file.name));
    const result=await api('/recipes/'+id+'/review-photos',{auth:true,method:'POST',body:data});
    if(Number(result.photos_saved)!==count)throw new Error('Máy chủ chưa xác nhận đủ số ảnh. Hãy kiểm tra lại đánh giá.');
    if(!activeReview(form,id))return;
    selectedFiles=[];const input=form.querySelector('#ydV53Photos');if(input)input.value='';renderSelection();
    await Promise.allSettled([renderPublicReviews(id),reloadMyReview(id)]);
    setStatus(`✓ Đã đăng công khai ${count} ảnh thành phẩm. Ảnh xuất hiện công khai dưới đánh giá của món này.`,'success');
  }catch(err){setStatus(`Ảnh chưa tải thành công: ${err.message}. Vẫn giữ các ảnh đã chọn để bạn thử lại.`,'danger');}
  finally{
    reviewRequestPending=false;
    if(btn.isConnected)btn.disabled=selectedFiles.length===0;
    if(activeReview(form,id))requestAnimationFrame(restore);
  }
}

async function onDeletePhoto(event){
  const button=event.target.closest('[data-yd-v53-delete-photo]');if(!button)return;
  event.preventDefault();const id=idOf(button.dataset.ydV53DeletePhoto);
  if(!id||!confirm('Bạn muốn xóa ảnh này khỏi đánh giá công khai?'))return;
  button.disabled=true;
  try{await api('/reviews/photos/'+id,{method:'DELETE',auth:true});
    await Promise.all([reloadMyReview(currentRecipe),renderPublicReviews(currentRecipe)]);
  }catch(err){const status=$('reviewStatus');if(status)status.textContent=err.message;button.disabled=false;}
}
window.YummyV53={renderReviews:renderPublicReviews,refreshShelf:loadShelf,submitReview:onSubmitReview};
function init(){
  // V55: capture submit before other dynamic listeners can rebuild/remove the form.
  document.addEventListener('submit',event=>{
    if(event.target?.id!=='reviewForm')return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void onSubmitReview(event);
  },true);
  markRecipeLink();insertHome();insertProfile();watchDetail();loadShelf();
  document.addEventListener('click',onDeletePhoto);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
