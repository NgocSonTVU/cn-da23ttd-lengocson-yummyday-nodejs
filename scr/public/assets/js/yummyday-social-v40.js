(()=>{
  'use strict';
  const note=document.getElementById('authFeedback');
  const errors={not_configured:'Tính năng này chưa được cấu hình. Hãy đăng nhập bằng mật khẩu hoặc liên hệ quản trị.',invalid_state:'Phiên xác minh đã hết hạn. Vui lòng thử lại.',cancelled:'Bạn đã hủy đăng nhập.',invalid_code:'Mã đăng nhập không hợp lệ.',provider_failed:'Không thể xác minh tài khoản Google/Facebook. Vui lòng thử lại.',email_exists:'Email này đã có tài khoản YummyDay. Hãy đăng nhập bằng mật khẩu để tránh liên kết sai tài khoản.',disabled:'Tài khoản YummyDay đã bị khóa.'};
  const params=new URLSearchParams(location.search);
  const error=params.get('social_error');
  if(error&&note){note.textContent=errors[error]||'Đăng nhập bên ngoài chưa thành công.';note.classList.add('error');note.hidden=false;history.replaceState(null,'',location.pathname+location.search.replace(/([?&])social_error=[^&]*&?/,'$1').replace(/[?&]$/,'')+location.hash);}
  fetch('/api/auth/social/providers',{cache:'no-store'})
    .then(r=>{if(!r.ok)throw Error('network');return r.json()})
    .then(s=>{for(const provider of ['google','facebook']){const btn=document.querySelector('[data-social="'+provider+'"]');if(!btn)continue;const available=!!s[provider];btn.classList.toggle('is-unavailable',!available);btn.setAttribute('aria-disabled',String(!available));btn.title=available?'Đăng nhập với '+(provider==='google'?'Google':'Facebook'):'Cần cấu hình OAuth '+(provider==='google'?'Google':'Facebook')+' trước khi sử dụng';}})
    .catch(()=>{for(const btn of document.querySelectorAll('[data-social]')){btn.classList.add('is-unavailable');btn.setAttribute('aria-disabled','true');}});
  for(const btn of document.querySelectorAll('[data-social]'))btn.addEventListener('click',()=>{
    if(btn.getAttribute('aria-disabled')==='true'){
      if(note){note.textContent='Chức năng này chưa được cấu hình trên máy chủ. Vui lòng đăng nhập bằng số điện thoại hoặc mật khẩu.';note.classList.add('error');note.hidden=false;}return;
    }
    const provider=btn.dataset.social;
    if(provider==='google'||provider==='facebook')location.assign('/api/auth/social/'+provider+'/start');
  });
})();
