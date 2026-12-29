/* YummyDay V25: Admin quick reply with live member name, plus V24 inbox fixes. */
/* Admin inbox: attaches to existing page, does not replace CRUD, dashboards or auth. */
(()=>{'use strict';
 const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/assets/css/yummyday-feedback-v57.css?v=57';document.head.append(stylesheet);
 const btn=document.querySelector('[data-yd-contact-inbox]'),content=document.querySelector('.content'),heading=document.getElementById('heading');
 if(!btn||!content)return;
 const getToken=()=>localStorage.getItem('token')||sessionStorage.getItem('token')||'';
 const panel=document.createElement('section');panel.id='ydcaPanel';panel.hidden=true;
 panel.innerHTML=`<div class="ydca-head"><div><h1>✉ Tin nhắn liên hệ & đánh giá website</h1><p class="ydca-muted">Đọc, trả lời người dùng và theo dõi góp ý về YummyDay.</p></div><button class="ydca-mini" id="ydcaReload" type="button">↻ Làm mới</button></div>
 <div class="ydca-layout"><div class="ydca-box"><div class="ydca-toolbar"><div class="ydca-tabs" id="ydcaTabs"><button type="button" class="ydca-tab active" data-status="all">Tất cả</button><button type="button" class="ydca-tab" data-status="unread">Chưa trả lời</button><button type="button" class="ydca-tab" data-status="replied">Đã trả lời</button><button type="button" class="ydca-tab" data-status="feedback">Đánh giá website</button></div><input type="search" id="ydcaSearch" placeholder="Tìm người gửi, email hoặc chủ đề..."></div><div class="ydca-threads" id="ydcaThreads"></div></div>
 <div class="ydca-box"><div class="ydca-details" id="ydcaDetails"><div class="ydca-empty">Chọn một tin nhắn để xem nội dung và phản hồi.</div></div></div></div>`;
 content.prepend(panel);
 const $=id=>document.getElementById(id),state={status:'all',search:'',threads:[],feedback:[],id:null};
 async function api(url,options={}){
  // Admin page validates localStorage.token. Old inbox read only sessionStorage,
  // causing 401 even while Admin was signed in.
  const token=getToken();
  if(!token)throw Error('Không tìm thấy phiên quản trị. Vui lòng đăng nhập lại.');
  let r;
  try{r=await fetch(url,{...options,cache:'no-store',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json',...options.headers}});}
  catch{throw Error('Không kết nối được máy chủ. Kiểm tra Node.js trên cổng 3000.');}
  let d={};try{d=await r.json();}catch{}
  if(r.status===401||r.status===403)throw Error('Phiên hoặc quyền quản trị không hợp lệ. Vui lòng đăng xuất và đăng nhập lại bằng Admin.');
  if(!r.ok)throw Error(d.message||'Không tải được dữ liệu (HTTP '+r.status+').');
  return d;
 }
 const date=s=>s?new Date(s).toLocaleString('vi-VN'):'—';
 const statusText=s=>s==='unread'?'Chưa trả lời':s==='replied'?'Đã trả lời':'Đã đóng';
 function node(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;}
 function clear(e){e.replaceChildren();}
 const list=$('ydcaThreads'),details=$('ydcaDetails');
 async function refresh(){if(panel.hidden)return;
  list.replaceChildren(node('div','ydca-empty','Đang tải...'));
  try{
   if(state.status==='feedback'){
    const d=await api('/api/contact/admin/feedback');state.feedback=d.data||[];renderFeedback();clear(details);details.append(node('div','ydca-empty','Đánh giá website được lưu riêng, không thay đổi đánh giá công thức món ăn.'));
   }else{
    const q=new URLSearchParams({status:state.status,search:state.search});const d=await api('/api/contact/admin/threads?'+q);
    state.threads=d.data||[];renderThreads();if(state.id)await openThread(state.id).catch(()=>{});
   }
   updateBadge();
  }catch(err){list.replaceChildren(node('div','ydca-empty',err.message));}
 }
 function renderFeedback(){clear(list);if(!state.feedback.length){list.append(node('div','ydca-empty','Chưa có đánh giá website.'));return;}
  state.feedback.forEach(f=>{
   const el=node('div','ydca-feedback');el.append(node('strong','',f.full_name+' · '+Number(f.stars)+' / 5 ★'));
   el.append(node('small','ydca-muted',f.email+' · '+date(f.created_at)));
   el.append(node('p','',f.comment));
   const status=f.publication_status;
   const note=node('small','ydca-public-status '+(status||'private'),
    !status?'Riêng tư · Người gửi chưa đồng ý công khai':status==='published'?'Đang hiển thị trên Trang chủ':status==='pending'?'Đã đồng ý · Chờ Admin duyệt':'Đã ẩn khỏi Trang chủ');
   el.append(note);
   if(status){
    const button=node('button','ydca-publish-action',status==='published'?'Ẩn khỏi Trang chủ':'Duyệt hiển thị');
    button.type='button';el.append(button);
    button.addEventListener('click',async()=>{
     button.disabled=true;
     try{
      await api('/api/contact/admin/feedback/'+f.id+'/publication',{method:'PATCH',body:JSON.stringify({status:status==='published'?'hidden':'published'})});
      await refresh();
     }catch(err){button.disabled=false;const error=node('small','ydca-publish-error',err.message);el.append(error);}
    });
   }
   list.append(el);
  });
 }
 function renderThreads(){clear(list);if(!state.threads.length){list.append(node('div','ydca-empty','Không có tin nhắn trong bộ lọc này.'));return;}
  state.threads.forEach(t=>{
   const el=node('button','ydca-thread'+(Number(t.id)===state.id?' selected':''));el.type='button';
   el.append(node('b','',t.full_name+' · '+t.subject));
   const tag=node('span','ydca-pill '+(t.status==='replied'?'replied':t.status==='closed'?'closed':''),statusText(t.status));el.append(tag);
   el.append(node('small','',t.email+' · '+date(t.updated_at)));
   el.append(node('small','',t.last_message||''));el.addEventListener('click',()=>openThread(t.id));list.append(el);
  });
 }
 async function openThread(id){state.id=Number(id);renderThreads();details.replaceChildren(node('div','ydca-empty','Đang tải cuộc trò chuyện...'));
  try{const d=await api('/api/contact/admin/threads/'+id);const t=d.data;clear(details);
   const header=node('div','ydca-contact-card'),left=node('div','');left.append(node('h2','',t.full_name));left.append(node('p','',t.email+' · '+(t.phone||'Không để lại SĐT')));left.append(node('p','',t.subject+' · '+date(t.created_at)));header.append(left,node('span','ydca-pill '+(t.status==='replied'?'replied':''),statusText(t.status)));details.append(header);
   const history=node('div','ydca-messages');(t.messages||[]).forEach(m=>{const x=node('div','ydca-bubble '+m.sender);x.append(node('strong','',m.sender==='user'?'Người dùng · '+t.full_name:m.sender==='admin'?'Bạn · Quản trị viên YummyDay':'YummyDay · Xác nhận tự động'));x.append(node('div','',m.message));x.append(node('small','',date(m.created_at)));history.append(x);});details.append(history);history.scrollTop=history.scrollHeight;
   const label=node('label','ydca-muted','Phản hồi của quản trị viên');label.setAttribute('for','ydcaReply');const textarea=node('textarea','');textarea.id='ydcaReply';textarea.maxLength=2000;textarea.placeholder='Viết câu trả lời cho người dùng...';details.append(label,textarea);
   // The draft uses the user's verified profile name from MySQL (API), not typed freeform input.
    // It is sent as a real Admin reply only after the admin clicks Gửi phản hồi.
    const replyName=String(t.full_name||'bạn').trim().slice(0,120);
    const replySubject=String(t.subject||'nội dung bạn quan tâm').trim().slice(0,160);
    const templateText=()=>`Xin chào ${replyName}! 💚\n\nYummyDay đã nhận được tin nhắn của bạn về “${replySubject}”. Cảm ơn bạn đã liên hệ và chia sẻ ý kiến với chúng tôi.\n\nBộ phận quản trị đã ghi nhận nội dung bạn gửi và sẽ kiểm tra, hỗ trợ trong thời gian sớm nhất. Bạn có thể tiếp tục nhắn tại cuộc trò chuyện này nếu cần bổ sung thông tin.\n\nTrân trọng,\nĐội ngũ YummyDay.`;
    const templateRow=node('div','ydca-template-row');
    const templateButton=node('button','ydca-template-btn','✦ Dùng câu trả lời mẫu');
    templateButton.type='button';
    const templateHint=node('span','ydca-template-hint','Tự điền tên người dùng; bạn có thể sửa trước khi gửi.');
    templateRow.append(templateButton,templateHint);
    details.append(templateRow);
    templateButton.addEventListener('click',()=>{textarea.value=templateText();textarea.focus();});
    const actions=node('div','ydca-actions'),send=node('button','ydca-primary','➤ Gửi phản hồi'),close=node('button','ydca-neutral','✓ Đánh dấu hoàn tất');actions.append(send,close);details.append(actions);
   const msg=node('p','ydca-message','');details.append(msg);
   send.addEventListener('click',async()=>{const message=textarea.value.trim();if(message.length<2){msg.textContent='Vui lòng nhập ít nhất 2 ký tự.';return;}send.disabled=true;try{await api('/api/contact/admin/threads/'+id+'/reply',{method:'POST',body:JSON.stringify({message})});state.id=id;await refresh();}catch(err){msg.textContent=err.message;}finally{send.disabled=false;}});
   close.addEventListener('click',async()=>{close.disabled=true;try{await api('/api/contact/admin/threads/'+id+'/status',{method:'PATCH',body:JSON.stringify({status:'closed'})});await refresh();}catch(err){msg.textContent=err.message;}finally{close.disabled=false;}});
  }catch(err){details.replaceChildren(node('div','ydca-empty',err.message));}
 }
 async function updateBadge(){try{const d=await api('/api/contact/admin/summary');const existing=btn.querySelector('.ydca-badge');if(existing)existing.remove();if(d.unread){const x=node('span','ydca-badge',String(d.unread));btn.append(x);}}catch{}}
 function open(){document.querySelectorAll('.content > .view').forEach(el=>el.hidden=true);panel.hidden=false;
  document.querySelectorAll('.sidebar .navbtn').forEach(el=>el.classList.remove('active'));btn.classList.add('active');if(heading)heading.textContent='Tin nhắn liên hệ';refresh();}
 btn.addEventListener('click',open);
 document.querySelectorAll('.sidebar [data-page]').forEach(el=>el.addEventListener('click',()=>{panel.hidden=true;btn.classList.remove('active');},true));
 $('ydcaReload').addEventListener('click',refresh);
 $('ydcaTabs').addEventListener('click',e=>{const b=e.target.closest('button[data-status]');if(!b)return;state.status=b.dataset.status;state.id=null;document.querySelectorAll('#ydcaTabs button').forEach(x=>x.classList.toggle('active',x===b));refresh();});
 let searchTimer;$('ydcaSearch').addEventListener('input',e=>{state.search=e.target.value.trim().slice(0,80);clearTimeout(searchTimer);searchTimer=setTimeout(refresh,250);});
 // Keep badge current when the Admin opens the page (not every request).
 if(getToken())updateBadge();
})();
