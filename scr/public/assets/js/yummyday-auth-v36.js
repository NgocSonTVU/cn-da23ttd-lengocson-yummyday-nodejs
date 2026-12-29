(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const tabs={login:$('tabLogin'),register:$('tabRegister')};
 const forms={login:$('loginForm'),register:$('registerForm')};
 let pending=null; const verifyForm=$('verifyForm');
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
   verifyForm.hidden=true;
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
 async function sendRegistration(isResend=false){
   const data=pending;
   if(!data)throw new Error('Hãy điền lại biểu mẫu đăng ký.');
   const result=await safeFetch('register',data);
   $('verifyDescription').textContent=(result.message||'Mã đã được gửi.')+' Có hiệu lực 10 phút.';
   forms.register.hidden=true; forms.login.hidden=true; verifyForm.hidden=false;
   $('authHeading').textContent='Xác minh tài khoản';
   $('authLead').textContent='Nhập mã OTP để hoàn tất đăng ký YummyDay.';
   feedback(result.message||'Đã gửi mã xác minh.');
   $('otpCode').focus();
 }
 forms.register.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   const full_name=$('regName').value.trim(),email=$('regEmail').value.trim(),phone=$('regPhone').value.trim(),
     channel=$('regChannel').value,password=$('regPass').value;
   if(full_name.length<2){feedback('Tên hiển thị phải có ít nhất 2 ký tự.',true);return;}
   if(!$('regEmail').checkValidity()){feedback('Vui lòng nhập địa chỉ email hợp lệ.',true);return;}
   if(!/^(0[35789]\d{8}|\+84[35789]\d{8})$/.test(phone.replace(/[\s().-]/g,''))){feedback('Nhập số điện thoại Việt Nam hợp lệ.',true);return;}
   if(password.length<8||password.length>72){feedback('Mật khẩu phải có 8–72 ký tự.',true);return;}
   if(password!==$('regConfirm').value){feedback('Hai mật khẩu chưa trùng khớp.',true);return;}
   pending={full_name,email,phone,password,channel};
   const btn=$('btnRegister');btn.disabled=true;btn.textContent='Đang gửi OTP...';
   try{await sendRegistration();}
   catch(err){feedback(err.message,true);}
   finally{btn.disabled=false;btn.innerHTML='Tạo tài khoản <span aria-hidden="true">→</span>';}
 });
 verifyForm.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   if(!pending)return feedback('Vui lòng đăng ký lại.',true);
   const code=$('otpCode').value.trim();
   if(!/^\d{6}$/.test(code))return feedback('Mã phải gồm đúng 6 chữ số.',true);
   const btn=$('btnVerify');btn.disabled=true;
   try{
     const out=await safeFetch('verify-registration',{phone:pending.phone,code});
     const phone=pending.phone;
     pending=null; verifyForm.reset();forms.register.reset();
     $('logUsername').value=phone;
     showForm('login',true);
     feedback(out.message||'Xác minh thành công. Hãy đăng nhập.');
     $('logPass').focus();
   }catch(err){feedback(err.message,true);}
   finally{btn.disabled=false;}
 });
 $('btnResend').addEventListener('click',async()=>{
   $('btnResend').disabled=true;
   try{await sendRegistration(true)}catch(err){feedback(err.message,true)}
   finally{$('btnResend').disabled=false;}
 });
 forms.login.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   const username=$('logUsername').value.trim(),password=$('logPass').value;
   if(!username||!password){feedback('Nhập số điện thoại và mật khẩu.',true);return;}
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
