(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const tabs={login:$('tabLogin'),register:$('tabRegister')};
 const forms={login:$('loginForm'),register:$('registerForm')};
 const note=$('authFeedback');
 const params=new URLSearchParams(location.search);
 const requested=params.get('next');
 let next='';
 try {if(requested){const u=new URL(requested,location.origin);if(u.origin===location.origin&&u.pathname==='/index.html'&&/^\d+$/.test(u.searchParams.get('recipe')||''))next=u.pathname+u.search+u.hash;}}catch{}
 function feedback(message,isError=false){note.hidden=!message;note.textContent=message;note.classList.toggle('error',isError);}
 function showForm(type,keepNotice=false){
   for(const name of ['login','register']){
     const active=name===type;forms[name].hidden=!active;tabs[name].classList.toggle('active',active);
     tabs[name].setAttribute('aria-selected',String(active));
   }
   $('authHeading').textContent=type==='login'?'Chào mừng bạn trở lại!':'Bắt đầu hành trình nấu ăn';
   $('authLead').textContent=type==='login'?'Đăng nhập để xem công thức và lưu món yêu thích.':'Đăng ký miễn phí để khám phá YummyDay.';
   if(!keepNotice)feedback('');
 }
 tabs.login.addEventListener('click',()=>showForm('login'));
 tabs.register.addEventListener('click',()=>showForm('register'));
 for(const btn of document.querySelectorAll('[data-toggle-pass]'))btn.addEventListener('click',()=>{
   const field=$(btn.dataset.togglePass);const visible=field.type==='text';field.type=visible?'password':'text';btn.textContent=visible?'Hiện':'Ẩn';btn.setAttribute('aria-label',visible?'Hiện mật khẩu':'Ẩn mật khẩu');
 });
 const safeFetch=async(endpoint,data)=>{
   const resp=await fetch('/api/auth/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   const result=await resp.json().catch(()=>({}));
   if(!resp.ok)throw new Error(result.message||'Máy chủ chưa thể xử lý yêu cầu.');
   return result;
 };
 forms.register.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   const username=$('regName').value.trim(),email=$('regEmail').value.trim(),password=$('regPass').value;
   if(username.length<3){feedback('Tên đăng nhập cần ít nhất 3 ký tự.',true);return;}
   if(!$('regEmail').checkValidity()){feedback('Vui lòng nhập địa chỉ email hợp lệ.',true);return;}
   if(password.length<8||password.length>72){feedback('Mật khẩu phải có từ 8 đến 72 ký tự.',true);return;}
   if(password!==$('regConfirm').value){feedback('Hai mật khẩu chưa trùng khớp.',true);return;}
   const btn=$('btnRegister');btn.disabled=true;btn.textContent='Đang tạo tài khoản...';
   try{
     await safeFetch('register',{username,email,password});
     $('logUsername').value=username;$('logPass').value='';$('registerForm').reset();
     showForm('login',true);feedback('Đăng ký thành công! Hãy đăng nhập bằng tài khoản vừa tạo.');
     $('logPass').focus();
   }catch(err){feedback(err.message,true)}
   finally{btn.disabled=false;btn.innerHTML='Tạo tài khoản <span aria-hidden="true">→</span>';}
 });
 forms.login.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   const username=$('logUsername').value.trim(),password=$('logPass').value;
   if(!username||!password){feedback('Nhập tên đăng nhập và mật khẩu.',true);return;}
   const btn=$('btnLogin');btn.disabled=true;btn.textContent='Đang đăng nhập...';
   try{
     const data=await safeFetch('login',{username,password});
     if(!data.token||!data.user)throw new Error('Máy chủ chưa trả về phiên đăng nhập hợp lệ.');
     localStorage.setItem('token',data.token);localStorage.setItem('user',JSON.stringify(data.user));
     feedback('Đăng nhập thành công! Đang vào YummyDay...');
     const dest=next||(data.user.role==='admin'?'/admin.html':'/index.html');
     setTimeout(()=>location.replace(dest),650);
   }catch(err){feedback(err.message,true);btn.disabled=false;btn.innerHTML='Đăng nhập <span aria-hidden="true">→</span>';}
 });
 if(params.get('mode')==='register')showForm('register');
})();
