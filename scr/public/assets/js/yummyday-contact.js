/* YummyDay contact v2 – one compact start composer and a continuous conversation. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const form=$('ydcContactForm'),ratingForm=$('ydcRatingForm'),account=$('ydcAccount');
 if(!form||!ratingForm||!$('ydcChatHistory'))return;
 const user=(()=>{try{return JSON.parse(sessionStorage.getItem('user')||'null');}catch{return null;}})();
 const jwt=sessionStorage.getItem('token')||'';
 const STORAGE='ydc-contact-session-v16-'+String(user?.id||'guest'), PROFILE='ydc-contact-profile-v16-'+String(user?.id||'guest');
 const reqNotice=$('ydcFormNotice'),ratingNotice=$('ydcRatingNotice');
 let thread=null,stars=0,busy=false,historyKey='';
 const showNotice=(el,msg,isError=false)=>{if(!el)return;el.textContent=msg;el.classList.toggle('error',isError);};
 const setProfile=p=>{try{localStorage.setItem(PROFILE,JSON.stringify({name:p.full_name||'',email:p.email||''}));}catch{}};
 const getProfile=()=>{try{return JSON.parse(localStorage.getItem(PROFILE)||'null')||{};}catch{return {};}};
 const prefill=()=>{const p=getProfile();$('ydcName').value=p.name||user?.username||'';$('ydcEmail').value=p.email||user?.email||'';$('ydcRatingName').value=p.name||user?.username||'';$('ydcRatingEmail').value=p.email||user?.email||'';};
 prefill();
 if(user&&jwt&&account){account.replaceChildren();if(user.role==='admin'){const a=document.createElement('a');a.href='/admin.html';a.className='ydc-admin';a.textContent='Admin';account.append(a);}const n=document.createElement('span');n.textContent=user.username||'Tài khoản';n.style.fontWeight='800';account.append(n);const out=document.createElement('button');out.type='button';out.textContent='Đăng xuất';out.addEventListener('click',()=>{window.yummydayLogout();});account.append(out);}
 const api=async(url,options={})=>{const r=await fetch(url,{...options,headers:{'Content-Type':'application/json',...options.headers}});let data={};try{data=await r.json();}catch{}if(!r.ok)throw new Error(data.message||'Không thể kết nối (HTTP '+r.status+').');return data;};
 const stamp=s=>s?new Date(s).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'';
 const bubble=m=>{const sender=['user','admin','system'].includes(m.sender)?m.sender:'system';const b=document.createElement('div');b.className='ydc-bubble '+sender;
  const label=document.createElement('strong');label.textContent=sender==='user'?'Bạn':sender==='admin'?'YummyDay · Quản trị viên':'YummyDay · Xác nhận tự động';b.append(label);
  const content=document.createElement('div');content.textContent=m.message||'';b.append(content);
  const date=document.createElement('time');date.textContent=stamp(m.created_at);b.append(date);return b;};
 function resetThread(){thread=null;historyKey='';try{localStorage.removeItem(STORAGE);}catch{}form.hidden=false;$('ydcReplyForm').hidden=true;$('ydcRefreshChat').hidden=true;$('ydcChatState').textContent='Hãy nhập thông tin và tin nhắn đầu tiên để bắt đầu cuộc trò chuyện.';}
 async function reload(){if(!thread)return;
  const d=await api('/api/contact/threads/'+encodeURIComponent(thread.id),{headers:{'X-Contact-Token':thread.key}}),data=d.data||{};
  const list=Array.isArray(data.messages)?data.messages:[];
  const newKey=list.map(m=>m.id+':'+m.sender).join('|');
  const view=$('ydcChatHistory');
  if(newKey!==historyKey){const nearBottom=view.scrollHeight-view.scrollTop-view.clientHeight<90||!historyKey;view.replaceChildren(...list.map(bubble));if(nearBottom)view.scrollTop=view.scrollHeight;historyKey=newKey;}
  form.hidden=true;$('ydcReplyForm').hidden=false;$('ydcRefreshChat').hidden=false;
  $('ydcChatIntro').textContent='Hội thoại đã được ghi nhận · '+(data.subject||'Liên hệ');
  $('ydcChatState').textContent=data.status==='replied'?'YummyDay đã phản hồi. Bạn có thể tiếp tục nhắn tin.':data.status==='closed'?'Hội thoại đã được đánh dấu hoàn tất. Bạn vẫn có thể nhắn nếu cần.':'Tin nhắn đã được ghi nhận; quản trị viên sẽ kiểm tra và phản hồi sớm nhất.';
 }
 try{const saved=JSON.parse(localStorage.getItem(STORAGE)||'null');if(saved&&Number.isSafeInteger(saved.id)&&/^[a-f\d]{64}$/i.test(saved.key)){thread=saved;reload().catch(err=>{showNotice(reqNotice,'Không thể mở hội thoại cũ: '+err.message,true);if(/401|403|404|mã truy cập|không có quyền|không tìm thấy/i.test(err.message))resetThread();});}}catch{}
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||!form.reportValidity())return;
  const body=Object.fromEntries(new FormData(form).entries());busy=true;$('ydcSend').disabled=true;
  try{const result=await api('/api/contact/threads',{method:'POST',body:JSON.stringify(body)});
   thread={id:result.id,key:result.access_key};localStorage.setItem(STORAGE,JSON.stringify(thread));setProfile(body);
   $('ydcRatingName').value=body.full_name;$('ydcRatingEmail').value=body.email;
   showNotice(reqNotice,'✓ Tin nhắn đã được gửi. YummyDay sẽ phản hồi trong cuộc trò chuyện này.');await reload();
   $('ydcChatHistory').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(err){showNotice(reqNotice,err.message,true);}finally{busy=false;$('ydcSend').disabled=false;}
 });
 $('ydcReplyForm').addEventListener('submit',async e=>{e.preventDefault();if(!thread)return;const input=$('ydcReplyInput'),message=input.value.trim();if(message.length<2)return showNotice(reqNotice,'Vui lòng nhập ít nhất 2 ký tự.',true);
  const send=e.currentTarget.querySelector('button');send.disabled=true;
  try{await api('/api/contact/threads/'+encodeURIComponent(thread.id)+'/messages',{method:'POST',headers:{'X-Contact-Token':thread.key},body:JSON.stringify({message})});input.value='';showNotice(reqNotice,'');await reload();}
  catch(err){showNotice(reqNotice,err.message,true);}finally{send.disabled=false;}
 });
 $('ydcRefreshChat').addEventListener('click',()=>reload().catch(err=>showNotice(reqNotice,err.message,true)));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&thread)reload().catch(()=>{});});
 setInterval(()=>{if(!document.hidden&&thread)reload().catch(()=>{});},30000);
 const renderStars=()=>document.querySelectorAll('#ydcStars button').forEach(b=>{const n=Number(b.dataset.star);b.textContent=n<=stars?'★':'☆';b.setAttribute('aria-pressed',String(n===stars));});
 $('ydcStars').addEventListener('click',e=>{const b=e.target.closest('button[data-star]');if(!b)return;stars=Number(b.dataset.star);renderStars();});
 ratingForm.addEventListener('submit',async e=>{e.preventDefault();if(!ratingForm.reportValidity())return;if(!stars)return showNotice(ratingNotice,'Vui lòng chọn số sao từ 1 đến 5.',true);
  const full_name=$('ydcRatingName').value.trim(),email=$('ydcRatingEmail').value.trim(),comment=$('ydcRateMessage').value.trim();if(comment.length<5)return showNotice(ratingNotice,'Hãy ghi góp ý tối thiểu 5 ký tự.',true);
  const send=ratingForm.querySelector('button[type="submit"]');send.disabled=true;
  try{const result=await api('/api/contact/feedback',{method:'POST',body:JSON.stringify({full_name,email,stars,comment})});showNotice(ratingNotice,result.message);$('ydcRateMessage').value='';stars=0;renderStars();}
  catch(err){showNotice(ratingNotice,err.message,true);}finally{send.disabled=false;}
 });
})();
