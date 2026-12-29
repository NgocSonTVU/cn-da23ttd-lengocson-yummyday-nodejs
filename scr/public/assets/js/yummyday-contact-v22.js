/* YummyDay V22 – account-bound chat; guest cannot create/read/reply. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);const form=$('ydcMessageForm'),ratingForm=$('ydcRatingForm');
 if(!form||!ratingForm)return;
 const token=sessionStorage.getItem('token')||localStorage.getItem('token')||'';
 const gate=$('ydcAuthGate'),workspace=$('ydcChatWorkspace'),notice=$('ydcFormNotice');
 let profile=null,thread=null,stars=0,busy=false,historyKey='';
 const msg=(el,s,error=false)=>{if(el){el.textContent=s;el.classList.toggle('error',error);}};
 const request=async(url,options={})=>{
  const headers={...(options.body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{}),...options.headers};
  const res=await fetch(url,{...options,headers});const data=await res.json().catch(()=>({}));
  if(!res.ok){const err=new Error(data.message||'Không thể kết nối (HTTP '+res.status+').');err.status=res.status;throw err;}return data;
 };
 const stamp=s=>s?new Date(s).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'';
 const bubble=m=>{const role=['user','admin','system'].includes(m.sender)?m.sender:'system';const div=document.createElement('div');div.className='ydc-bubble '+role;
  const strong=document.createElement('strong');strong.textContent=role==='user'?'Bạn':role==='admin'?'YummyDay · Quản trị viên':'YummyDay · Thông báo';div.append(strong);
  const body=document.createElement('div');body.textContent=m.message||'';div.append(body);
  const time=document.createElement('time');time.textContent=stamp(m.created_at);div.append(time);return div;};
 const showGuest=(s)=>{workspace.hidden=true;gate.hidden=false;if(s){const p=gate.querySelector('p');if(p)p.textContent=s;}};
 function display(data){thread=data||null;const view=$('ydcChatHistory');
  const list=Array.isArray(data?.messages)?data.messages:[];const key=list.map(m=>m.id+':'+m.sender).join('|');
  if(key!==historyKey){const nearEnd=view.scrollHeight-view.scrollTop-view.clientHeight<85||!historyKey;
   if(!list.length){const empty=document.createElement('div');empty.className='ydc-chat-empty';const title=document.createElement('strong');title.textContent='Chào bạn!';const p=document.createElement('p');p.textContent='Bạn có thể bắt đầu nhắn tin với YummyDay ngay bên dưới.';empty.append(title,p);view.replaceChildren(empty);}
   else view.replaceChildren(...list.map(bubble));if(nearEnd)view.scrollTop=view.scrollHeight;historyKey=key;
  }
  const state=$('ydcChatState');state.textContent=!data?'Bắt đầu một cuộc trò chuyện mới với YummyDay.':data.status==='replied'?'YummyDay đã phản hồi. Bạn có thể nhắn tiếp.':'Tin nhắn đã được lưu; quản trị viên sẽ phản hồi tại đây.';
 }
 async function refresh(){const result=await request('/api/contact/threads/mine');display(result.data||null);}
 async function init(){if(!token)return showGuest();
  try{const data=await request('/api/me/profile');profile=data.data;if(!profile?.id)throw new Error('Không thể xác minh tài khoản.');
   gate.hidden=true;workspace.hidden=false;$('ydcChatIdentity').textContent='Đang trò chuyện bằng tài khoản: '+(profile.full_name||profile.username);
   $('ydcRatingName').value=profile.full_name||profile.username||'';$('ydcRatingEmail').value=profile.email||'';
   await refresh();
  }catch(err){if(err.status===401||err.status===403){showGuest('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để nhắn tin.');}
   else{showGuest('Không thể xác minh tài khoản lúc này. Vui lòng kiểm tra kết nối và thử tải lại trang.');}}
 }
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||!profile)return;const input=$('ydcMessageInput'),message=input.value.trim();
  if(message.length<2)return msg(notice,'Tin nhắn phải có ít nhất 2 ký tự.',true);
  busy=true;const send=$('ydcSendMessage');send.disabled=true;
  try{if(thread?.id)await request('/api/contact/threads/'+thread.id+'/messages',{method:'POST',body:JSON.stringify({message})});
   else await request('/api/contact/threads',{method:'POST',body:JSON.stringify({message})});
   input.value='';msg(notice,'✓ Đã gửi tin nhắn.');await refresh();
  }catch(err){if(err.status===401||err.status===403){showGuest('Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.');}
   msg(notice,err.message,true);}finally{busy=false;send.disabled=false;}
 });
 $('ydcRefreshChat').addEventListener('click',()=>refresh().catch(err=>msg(notice,err.message,true)));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&profile)refresh().catch(()=>{});});
 setInterval(()=>{if(!document.hidden&&profile)refresh().catch(()=>{});},30000);
 const renderStars=()=>document.querySelectorAll('#ydcStars button').forEach(b=>{const n=Number(b.dataset.star);b.textContent=n<=stars?'★':'☆';b.setAttribute('aria-pressed',String(n===stars));});
 $('ydcStars').addEventListener('click',e=>{const b=e.target.closest('button[data-star]');if(!b)return;stars=Number(b.dataset.star);renderStars();});
 ratingForm.addEventListener('submit',async e=>{e.preventDefault();if(!ratingForm.reportValidity())return;if(!stars)return msg($('ydcRatingNotice'),'Vui lòng chọn từ 1 đến 5 sao.',true);
  const full_name=$('ydcRatingName').value.trim(),email=$('ydcRatingEmail').value.trim(),comment=$('ydcRateMessage').value.trim();if(comment.length<5)return msg($('ydcRatingNotice'),'Vui lòng nhập góp ý tối thiểu 5 ký tự.',true);
  const send=ratingForm.querySelector('button[type="submit"]');send.disabled=true;
  try{const data=await request('/api/contact/feedback',{method:'POST',body:JSON.stringify({full_name,email,stars,comment})});msg($('ydcRatingNotice'),data.message||'Đã gửi đánh giá.');$('ydcRateMessage').value='';stars=0;renderStars();}
  catch(err){msg($('ydcRatingNotice'),err.message,true);}finally{send.disabled=false;}
 });
 init();
})();
