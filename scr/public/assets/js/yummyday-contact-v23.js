/* YummyDay V23: chat and header use the same verified account session.
   No bypass: the server must verify every token and remains responsible for chat access. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const form=$('ydcMessageForm'),ratingForm=$('ydcRatingForm');
 if(!form||!ratingForm)return;
 const gate=$('ydcAuthGate'),workspace=$('ydcChatWorkspace'),notice=$('ydcFormNotice');
 let token='',profile=null,thread=null,stars=0,busy=false,historyKey='';
 const msg=(el,s,error=false)=>{if(el){el.textContent=s;el.classList.toggle('error',error);}};
 const request=async(url,options={},bearer=token)=>{
  const headers={...(options.body?{'Content-Type':'application/json'}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{}),...options.headers};
  const res=await fetch(url,{...options,headers});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){const err=new Error(data.message||'Không thể kết nối (HTTP '+res.status+').');err.status=res.status;throw err;}
  return data;
 };
 const stamp=s=>s?new Date(s).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'';
 const bubble=m=>{
  const role=['user','admin','system'].includes(m.sender)?m.sender:'system';
  const div=document.createElement('div');div.className='ydc-bubble '+role;
  const strong=document.createElement('strong');strong.textContent=role==='user'?'Bạn':role==='admin'?'YummyDay · Quản trị viên':'YummyDay · Thông báo';div.append(strong);
  const body=document.createElement('div');body.textContent=m.message||'';div.append(body);
  const time=document.createElement('time');time.textContent=stamp(m.created_at);div.append(time);
  return div;
 };
 const errorPanel=document.createElement('div');errorPanel.className='ydc-auth-gate';errorPanel.hidden=true;
 errorPanel.setAttribute('role','status');
 const errorTitle=document.createElement('strong');errorTitle.textContent='Chưa thể kết nối cuộc trò chuyện';
 const errorMessage=document.createElement('p');
 const retry=document.createElement('button');retry.type='button';retry.className='ydc-primary ydc-auth-link';retry.textContent='↻ Thử lại';
 errorPanel.append(errorTitle,errorMessage,retry);gate.after(errorPanel);
 function showGuest(s){
  profile=null;token='';thread=null;historyKey='';$('ydcChatHistory').replaceChildren();workspace.hidden=true;errorPanel.hidden=true;gate.hidden=false;
  if(s){const p=gate.querySelector('p');if(p)p.textContent=s;}
 }
 function showConnectionError(s){
  workspace.hidden=true;gate.hidden=true;errorPanel.hidden=false;
  errorMessage.textContent=s||'Không thể kết nối đến máy chủ. Vui lòng thử lại.';
 }
 function clearInvalidLogin(){
  // Only clear credentials after the backend rejects every available token (401/403).
  localStorage.removeItem('token');localStorage.removeItem('user');
  sessionStorage.removeItem('token');sessionStorage.removeItem('user');
  const account=$('ydSharedAccount');
  if(account){const a=document.createElement('a');a.className='yd-shared-login';a.href='auth.html';a.textContent='Đăng nhập / Đăng ký';account.replaceChildren(a);}
 }
 function display(data){
  thread=data||null;
  const view=$('ydcChatHistory'),list=Array.isArray(data?.messages)?data.messages:[];
  const key=list.map(m=>m.id+':'+m.sender).join('|');
  if(key!==historyKey){
   const nearEnd=view.scrollHeight-view.scrollTop-view.clientHeight<85||!historyKey;
   if(!list.length){
    const empty=document.createElement('div');empty.className='ydc-chat-empty';
    const title=document.createElement('strong');title.textContent='Chào bạn!';
    const p=document.createElement('p');p.textContent='Bạn có thể bắt đầu nhắn tin với YummyDay ngay bên dưới.';
    empty.append(title,p);view.replaceChildren(empty);
   }else view.replaceChildren(...list.map(bubble));
   if(nearEnd)view.scrollTop=view.scrollHeight;
   historyKey=key;
  }
  const state=$('ydcChatState');
  state.textContent=!data?'Bắt đầu một cuộc trò chuyện mới với YummyDay.':data.status==='replied'?'YummyDay đã phản hồi. Bạn có thể nhắn tiếp.':'Tin nhắn đã được lưu; quản trị viên sẽ phản hồi tại đây.';
 }
 function expireSession(){
  clearInvalidLogin();showGuest('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục trò chuyện.');
 }
 async function refresh(){
  try{const result=await request('/api/contact/threads/mine');display(result.data||null);msg(notice,'');}
  catch(err){if(err.status===401||err.status===403)expireSession();else msg(notice,'Không thể tải hội thoại: '+err.message,true);throw err;}
 }
 async function init(){
  // The website navbar uses localStorage.token. V22 incorrectly prioritised an old
  // sessionStorage.token, which could make chat say "expired" while navbar shows a user.
  const candidates=[...new Set([localStorage.getItem('token'),sessionStorage.getItem('token')].filter(Boolean))];
  if(!candidates.length){showGuest('Vui lòng đăng nhập hoặc đăng ký để trò chuyện với YummyDay.');return;}
  let verified=null;
  for(const candidate of candidates){
   try{
    const data=await request('/api/me/profile',{},candidate);
    if(!data?.data?.id){showConnectionError('Máy chủ chưa trả về thông tin tài khoản. Vui lòng thử lại.');return;}
    verified={bearer:candidate,user:data.data};break;
   }catch(err){
    if(err.status===401||err.status===403)continue;
    showConnectionError('Không thể xác minh phiên lúc này: '+err.message);return;
   }
  }
  if(!verified){expireSession();return;}
  token=verified.bearer;profile=verified.user;
  // Keep the navbar's canonical token and user in sync with the server-verified account.
  const current=localStorage.getItem('token');
  if(current!==token){
   localStorage.setItem('token',token);
   localStorage.setItem('user',JSON.stringify({id:profile.id,username:profile.username,role:profile.role}));
  }
  // Never display messages cached from a different account during a token switch.
  thread=null;historyKey='';$('ydcChatHistory').replaceChildren();
  gate.hidden=true;errorPanel.hidden=true;workspace.hidden=false;
  $('ydcChatIdentity').textContent='Đang trò chuyện bằng tài khoản: '+(profile.full_name||profile.username);
  $('ydcRatingName').value=profile.full_name||profile.username||'';
  $('ydcRatingEmail').value=profile.email||'';
  try{await refresh();}catch{} // Display a loading error, not a guest login gate, on network failures.
 }
 retry.addEventListener('click',()=>{errorPanel.hidden=true;init();});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!profile)return;
  const input=$('ydcMessageInput'),message=input.value.trim();
  if(message.length<2)return msg(notice,'Tin nhắn phải có ít nhất 2 ký tự.',true);
  busy=true;const send=$('ydcSendMessage');send.disabled=true;
  try{
   if(thread?.id)await request('/api/contact/threads/'+thread.id+'/messages',{method:'POST',body:JSON.stringify({message})});
   else await request('/api/contact/threads',{method:'POST',body:JSON.stringify({message})});
   input.value='';msg(notice,'✓ Đã gửi tin nhắn.');await refresh();
  }catch(err){
   if(err.status===401||err.status===403)expireSession();
   else msg(notice,err.message,true);
  }finally{busy=false;send.disabled=false;}
 });
 $('ydcRefreshChat').addEventListener('click',()=>{if(profile)refresh().catch(()=>{});else init();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(profile)refresh().catch(()=>{});else init();}});
 window.addEventListener('storage',e=>{if(e.key==='token')init();});
 setInterval(()=>{if(!document.hidden&&profile)refresh().catch(()=>{});},30000);
 const renderStars=()=>document.querySelectorAll('#ydcStars button').forEach(b=>{const n=Number(b.dataset.star);b.textContent=n<=stars?'★':'☆';b.setAttribute('aria-pressed',String(n===stars));});
 $('ydcStars').addEventListener('click',e=>{const b=e.target.closest('button[data-star]');if(!b)return;stars=Number(b.dataset.star);renderStars();});
 ratingForm.addEventListener('submit',async e=>{
  e.preventDefault();if(!ratingForm.reportValidity())return;
  if(!stars)return msg($('ydcRatingNotice'),'Vui lòng chọn từ 1 đến 5 sao.',true);
  const full_name=$('ydcRatingName').value.trim(),email=$('ydcRatingEmail').value.trim(),comment=$('ydcRateMessage').value.trim();
  if(comment.length<5)return msg($('ydcRatingNotice'),'Vui lòng nhập góp ý tối thiểu 5 ký tự.',true);
  const send=ratingForm.querySelector('button[type="submit"]');send.disabled=true;
  try{
   const data=await request('/api/contact/feedback',{method:'POST',body:JSON.stringify({full_name,email,stars,comment,public_consent:$('ydcPublicConsent')?.checked===true})});
   msg($('ydcRatingNotice'),data.message||'Đã gửi đánh giá.');$('ydcRateMessage').value='';if($('ydcPublicConsent'))$('ydcPublicConsent').checked=false;stars=0;renderStars();
  }catch(err){msg($('ydcRatingNotice'),err.message,true);}finally{send.disabled=false;}
 });
 init();
})();
