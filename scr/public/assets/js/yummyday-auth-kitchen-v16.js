(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  const tabs={login:$('tabLogin'),register:$('tabRegister')};
  const forms={login:$('loginForm'),register:$('registerForm')};
  const note=$('authFeedback');
  const allowed=['/index.html','/admin.html','/dung-cu-bep.html','/mon-chay.html','/lien-he.html'];
  function safeNext(text) {
    try {
      const u=new URL(text||'',location.origin);
      return u.origin===location.origin && allowed.includes(u.pathname) ? u.pathname+u.search+u.hash : '';
    } catch {return '';}
  }
  const next=safeNext(params.get('next'));
  // Old YummyDay releases stored credentials permanently. Do not restore them.
  try {localStorage.removeItem('token');localStorage.removeItem('user');} catch {}
  function feedback(text='',isError=false){note.hidden=!text;note.textContent=text;note.classList.toggle('error',!!isError);}
  function showForm(name) {
    for(const type of ['login','register']) {
      forms[type].hidden=(type!==name);
      tabs[type].classList.toggle('active',type===name);
      tabs[type].setAttribute('aria-selected',String(type===name));
    }
    $('authHeading').textContent=name==='login'?'Chào mừng bạn quay lại!':'Tạo tài khoản mới';
    $('authLead').textContent=name==='login'?'Đăng nhập để xem lại công thức đã lưu và tiếp tục vào bếp.':'Đăng ký ngay để lưu công thức yêu thích và tiếp tục vào bếp.';
    $('switchHint').firstChild.textContent=name==='login'?'Bạn chưa có tài khoản? ':'Đã có tài khoản? ';
    $('switchAction').textContent=name==='login'?'Đăng ký ngay':'Đăng nhập ngay';
    feedback();
  }
  tabs.login.addEventListener('click',()=>showForm('login'));
  tabs.register.addEventListener('click',()=>showForm('register'));
  $('switchAction').addEventListener('click',()=>showForm(forms.login.hidden?'login':'register'));
  for(const btn of document.querySelectorAll('[data-toggle-pass]')) btn.addEventListener('click',()=>{
    const el=$(btn.dataset.togglePass);const show=el.type==='password';
    el.type=show?'text':'password';btn.textContent=show?'Ẩn':'Hiện';btn.setAttribute('aria-label',show?'Ẩn mật khẩu':'Hiện mật khẩu');
  });
  async function callApi(endpoint,payload={}) {
    const res=await fetch('/api/auth/'+endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const result=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(result.message||'Có lỗi xảy ra. Vui lòng thử lại.');
    return result;
  }
  function acceptLogin(data,destination='') {
    if(!data?.token||!data?.user)throw new Error('Máy chủ chưa trả về phiên đăng nhập hợp lệ.');
    sessionStorage.setItem('token',data.token);
    sessionStorage.setItem('user',JSON.stringify(data.user));
    const allowedNext=safeNext(destination)||next;
    let dest=allowedNext||(data.user.role==='admin'?'/admin.html':'/index.html');
    if(dest==='/admin.html'&&data.user.role!=='admin')dest='/index.html';
    location.replace(dest);
  }
  forms.login.addEventListener('submit',async e=>{
    e.preventDefault();feedback();
    const username=$('logUsername').value.trim();const password=$('logPass').value;
    if(!username||!password)return feedback('Vui lòng nhập tên đăng nhập và mật khẩu.',true);
    const btn=$('btnLogin');btn.disabled=true;btn.textContent='Đang đăng nhập...';
    try {acceptLogin(await callApi('login',{username,password}));}
    catch(err){feedback(err.message,true);btn.disabled=false;btn.innerHTML='Đăng nhập <span aria-hidden="true">→</span>';}
  });
  forms.register.addEventListener('submit',async e=>{
    e.preventDefault();feedback();
    const username=$('regName').value.trim();const email=$('regEmail').value.trim();const password=$('regPass').value;
    const full_name=$('regFullName').value.trim();const phone=$('regPhone').value.trim();
    if(!full_name)return feedback('Vui lòng nhập họ và tên.',true);
    if(username.length<3)return feedback('Tên đăng nhập cần tối thiểu 3 ký tự.',true);
    if(!$('regEmail').checkValidity())return feedback('Email không hợp lệ.',true);
    if(password.length<8||password.length>72)return feedback('Mật khẩu phải có từ 8 đến 72 ký tự.',true);
    if(password!==$('regConfirm').value)return feedback('Mật khẩu xác nhận chưa trùng khớp.',true);
    const btn=$('btnRegister');btn.disabled=true;btn.textContent='Đang tạo tài khoản...';
    try {
      await callApi('register',{username,email,password,full_name,phone});
      forms.register.reset();showForm('login');$('logUsername').value=username;
      feedback('Đăng ký thành công. Hãy nhập mật khẩu để đăng nhập.');$('logPass').focus();
    } catch(err){feedback(err.message,true);}
    finally{btn.disabled=false;btn.innerHTML='Đăng ký <span aria-hidden="true">→</span>';}
  });
  async function loadSocialButtons() {
    let info={google:false,facebook:false};
    try {const r=await fetch('/api/auth/providers',{cache:'no-store'});if(r.ok)info=await r.json();} catch {}
    for (const provider of ['google','facebook']) {
      const btn=$(provider+'Login');
      btn.addEventListener('click',()=>{
        if(!info[provider])return feedback(`Đăng nhập ${provider==='google'?'Google':'Facebook'} chưa được cấu hình OAuth trên máy chủ.`,true);
        location.href='/api/auth/'+provider+'/start'+(next?'?next='+encodeURIComponent(next):'');
      });
      if(!info[provider])btn.title='Cần cấu hình OAuth trong tệp .env để sử dụng';
    }
  }
  loadSocialButtons();
  if(params.get('mode')==='register')showForm('register');
  if(params.get('oauth_error'))feedback(params.get('oauth_error').slice(0,220),true);
  if(params.get('oauth')==='success') {
    feedback('Đang xác nhận tài khoản Google/Facebook...');
    callApi('oauth/complete').then(data=>acceptLogin(data,data.next)).catch(err=>feedback(err.message,true));
  }
})();
