(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const tabs={login:$('tabLogin'),register:$('tabRegister')};
 const forms={login:$('loginForm'),register:$('registerForm')};
 let pending=null; const verifyForm=$('verifyForm');
 const otpDigits=Array.from(document.querySelectorAll('#verifyForm .otp-digit'));
 let resendCooldown=0, resendTimer=null;
 const stories={
   login:{heading:'Chào mừng trở lại với <em>góc bếp YummyDay.</em>',description:'Đăng nhập để tiếp tục tìm món ngon theo nguyên liệu, lưu công thức yêu thích và chia sẻ cảm nhận của bạn.',image:'/images/hero-01-com-gia-dinh.webp'},
   register:{heading:'Bắt đầu hành trình <em>ẩm thực của riêng bạn.</em>',description:'Tham gia cộng đồng yêu nấu ăn. Hãy tạo tài khoản và xác minh email để khám phá những món ngon mỗi ngày.',image:'/images/hero-04-rau-cu-trai-cay.webp'},
   verify:{heading:'Chỉ còn một bước <em>để vào căn bếp.</em>',description:'Mã xác minh đã được gửi tới email đăng ký của bạn. Xác minh để hoàn tất tài khoản YummyDay.',image:'/images/hero-02-quay-bep-am-cung.webp'}
 };
 function setStory(type){const story=stories[type];$('storyPanel').dataset.view=type;$('storyHeading').innerHTML=story.heading;$('storyDescription').textContent=story.description;$('storyPhoto').src=story.image;}
 function syncOtp(){const code=otpDigits.map(i=>i.value).join('');$('otpCode').value=code;otpDigits.forEach(i=>{i.classList.toggle('filled',!!i.value);i.classList.remove('invalid')});}
 function setOtp(value){const clean=String(value||'').replace(/\D/g,'').slice(0,6);otpDigits.forEach((i,n)=>i.value=clean[n]||'');syncOtp();otpDigits[Math.min(clean.length,5)].focus();}
 otpDigits.forEach((input,index)=>{
   input.addEventListener('input',()=>{const chars=input.value.replace(/\D/g,'');if(chars.length>1){setOtp(chars);return;}input.value=chars.slice(-1);syncOtp();if(input.value&&index<5)otpDigits[index+1].focus();});
   input.addEventListener('keydown',e=>{if(e.key==='Backspace'&&!input.value&&index>0){otpDigits[index-1].value='';otpDigits[index-1].focus();syncOtp();}if(e.key==='ArrowLeft'&&index>0){e.preventDefault();otpDigits[index-1].focus();}if(e.key==='ArrowRight'&&index<5){e.preventDefault();otpDigits[index+1].focus();}});
   input.addEventListener('paste',e=>{const str=e.clipboardData?.getData('text')||'';if(/\d/.test(str)){e.preventDefault();setOtp(str);}});
 });
 function clearOtp(){otpDigits.forEach(i=>i.value='');syncOtp();}
 function startResendCooldown(seconds=60){clearInterval(resendTimer);resendCooldown=seconds;const render=()=>{$('btnResend').disabled=resendCooldown>0;$('resendTimer').textContent=resendCooldown>0?'('+resendCooldown+'s)':'';};render();resendTimer=setInterval(()=>{resendCooldown--;render();if(resendCooldown<=0){clearInterval(resendTimer);resendTimer=null;}},1000);}
 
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
   for(const id of ['forgotRequestForm','forgotVerifyForm','forgotResetForm']) $(id).hidden=true;
   $('authTabs').hidden=false;
   setStory(type);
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
   setStory('verify');
   clearOtp();otpDigits[0].focus();startResendCooldown();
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
   finally{btn.disabled=false;btn.innerHTML='Gửi mã xác minh (OTP) <span aria-hidden="true">→</span>';}
 });
 verifyForm.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   if(!pending)return feedback('Vui lòng đăng ký lại.',true);
   const code=$('otpCode').value.trim();
   if(!/^\d{6}$/.test(code)){otpDigits.forEach(i=>i.classList.add('invalid'));otpDigits.find(i=>!i.value)?.focus();return feedback('Vui lòng nhập đủ 6 chữ số OTP.',true);}
   const btn=$('btnVerify');btn.disabled=true;
   try{
     const out=await safeFetch('verify-registration',{phone:pending.phone,code});
     const phone=pending.phone;
     pending=null; verifyForm.reset();clearOtp();forms.register.reset();clearInterval(resendTimer);resendTimer=null;resendCooldown=0;
     $('logUsername').value=phone;
     showForm('login',true);
     feedback(out.message||'Xác minh thành công. Hãy đăng nhập.');
     $('logPass').focus();
   }catch(err){feedback(err.message,true);}
   finally{btn.disabled=false;}
 });
 $('btnBackVerify').addEventListener('click',()=>{showForm('register');clearOtp();});
 $('btnResend').addEventListener('click',async()=>{
   if(resendCooldown>0)return;
   $('btnResend').disabled=true;
   try{await sendRegistration(true)}catch(err){feedback(err.message,true);$('btnResend').disabled=false;}
 });
 forms.login.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   const username=$('logUsername').value.trim(),password=$('logPass').value;
   if(!username||!password){feedback('Nhập số điện thoại, email hoặc tên đăng nhập và mật khẩu.',true);return;}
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

 // YUMMYDAY_FORGOT_PASSWORD_V44 - independent email OTP flow; reset token stays in JS memory only.
 stories.forgot={heading:'Lấy lại chìa khóa <em>góc bếp của bạn.</em>',description:'Quên mật khẩu không còn là trở ngại. Xác minh email để tạo mật khẩu mới và tiếp tục hành trình nấu ăn.',image:'/images/hero-02-quay-bep-am-cung.webp'};
 stories.forgotVerify={heading:'Một bước nhỏ để <em>quay lại YummyDay.</em>',description:'Mã OTP gồm 6 chữ số đã được yêu cầu gửi đến email. Hãy nhập mã để xác minh tài khoản.',image:'/images/hero-04-rau-cu-trai-cay.webp'};
 stories.forgotReset={heading:'Khởi đầu mới, <em>vẫn là căn bếp quen.</em>',description:'Tạo mật khẩu mới để giữ an toàn cho tài khoản và các công thức bạn yêu thích.',image:'/images/hero-01-com-gia-dinh.webp'};
 const forgotForms={request:$('forgotRequestForm'),verify:$('forgotVerifyForm'),reset:$('forgotResetForm')};
 const forgotDigits=Array.from(document.querySelectorAll('.forgot-otp-digit'));
 let forgotEmail='',forgotToken='',forgotSeconds=0,forgotTimer=null;
 function viewForgot(view,keepNotice=false){
   for(const name of Object.keys(forms))forms[name].hidden=true;
   verifyForm.hidden=true;
   for(const [name,form] of Object.entries(forgotForms))form.hidden=name!==view;
   $('authTabs').hidden=true;
   const heading={request:'Quên mật khẩu?',verify:'Xác minh email',reset:'Đặt mật khẩu mới'};
   const lead={request:'Nhận mã OTP để khôi phục tài khoản YummyDay.',verify:'Nhập mã xác minh được gửi về email.',reset:'Tạo mật khẩu mới rồi quay lại đăng nhập.'};
   $('authHeading').textContent=heading[view];$('authLead').textContent=lead[view];
   setStory(view==='request'?'forgot':view==='verify'?'forgotVerify':'forgotReset');
   if(!keepNotice)feedback('');
 }
 function syncForgotDigits(){
   $('forgotOtpCode').value=forgotDigits.map(i=>i.value).join('');
   forgotDigits.forEach(i=>{i.classList.toggle('filled',!!i.value);i.classList.remove('invalid');});
 }
 function fillForgotDigits(value){
   const numbers=String(value||'').replace(/\D/g,'').slice(0,6);
   forgotDigits.forEach((field,index)=>field.value=numbers[index]||'');
   syncForgotDigits();forgotDigits[Math.min(numbers.length,5)].focus();
 }
 function clearForgotDigits(){forgotDigits.forEach(i=>i.value='');syncForgotDigits();}
 forgotDigits.forEach((input,index)=>{
   input.addEventListener('input',()=>{
     const val=input.value.replace(/\D/g,'');
     if(val.length>1){fillForgotDigits(val);return;}
     input.value=val.slice(-1);syncForgotDigits();
     if(input.value&&index<5)forgotDigits[index+1].focus();
   });
   input.addEventListener('keydown',e=>{
     if(e.key==='Backspace'&&!input.value&&index>0){forgotDigits[index-1].value='';forgotDigits[index-1].focus();syncForgotDigits();}
     if(e.key==='ArrowLeft'&&index>0){e.preventDefault();forgotDigits[index-1].focus();}
     if(e.key==='ArrowRight'&&index<5){e.preventDefault();forgotDigits[index+1].focus();}
   });
   input.addEventListener('paste',e=>{
     const data=e.clipboardData?.getData('text')||'';
     if(/\d/.test(data)){e.preventDefault();fillForgotDigits(data);}
   });
 });
 function setForgotCooldown(seconds=60){
   clearInterval(forgotTimer);forgotSeconds=seconds;
   const render=()=>{
     $('btnForgotResend').disabled=forgotSeconds>0;
     $('forgotResendTimer').textContent=forgotSeconds>0?'('+forgotSeconds+'s)':'';
   };
   render();forgotTimer=setInterval(()=>{forgotSeconds--;render();if(forgotSeconds<=0){clearInterval(forgotTimer);forgotTimer=null;}},1000);
 }
 function startForgot(){
   forgotToken='';forgotEmail='';
   clearInterval(forgotTimer);forgotSeconds=0;forgotTimer=null;
   forgotForms.request.reset();forgotForms.verify.reset();forgotForms.reset.reset();clearForgotDigits();
   const maybeEmail=$('regEmail').value.trim();
   if(maybeEmail.includes('@'))$('forgotEmail').value=maybeEmail;
   viewForgot('request');$('forgotEmail').focus();
 }
 $('btnForgotOpen').addEventListener('click',startForgot);
 $('btnForgotBackLogin').addEventListener('click',()=>{forgotToken='';showForm('login');});
 $('btnForgotBackEmail').addEventListener('click',()=>{forgotToken='';viewForgot('request');$('forgotEmail').focus();});
 $('btnForgotBackStart').addEventListener('click',startForgot);
 forgotForms.request.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   if(!$('forgotEmail').checkValidity())return feedback('Vui lòng nhập địa chỉ email hợp lệ.',true);
   const email=$('forgotEmail').value.trim().toLowerCase();
   const btn=$('btnForgotSend');btn.disabled=true;btn.textContent='Đang gửi mã...';
   try{
     const out=await safeFetch('forgot-password/request',{email});
     forgotEmail=email;forgotToken='';clearForgotDigits();
     viewForgot('verify',true);
     feedback(out.message||'Nếu email tồn tại, mã OTP sẽ được gửi về email.');
     forgotDigits[0].focus();setForgotCooldown();
   }catch(err){feedback(err.message,true);}
   finally{btn.disabled=false;btn.innerHTML='Gửi mã xác minh (OTP) <span aria-hidden="true">→</span>';}
 });
 $('btnForgotResend').addEventListener('click',async()=>{
   if(forgotSeconds>0||!forgotEmail)return;
   const btn=$('btnForgotResend');btn.disabled=true;
   try{
     const out=await safeFetch('forgot-password/request',{email:forgotEmail});
     forgotToken='';clearForgotDigits();setForgotCooldown();feedback(out.message||'Vui lòng kiểm tra email.');
   }catch(err){feedback(err.message,true);btn.disabled=false;}
 });
 forgotForms.verify.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   const code=$('forgotOtpCode').value;
   if(!/^\d{6}$/.test(code)){
     forgotDigits.forEach(i=>i.classList.add('invalid'));
     forgotDigits.find(i=>!i.value)?.focus();
     return feedback('Vui lòng nhập đủ 6 chữ số OTP.',true);
   }
   const btn=$('btnForgotVerify');btn.disabled=true;btn.textContent='Đang xác minh...';
   try{
     const result=await safeFetch('forgot-password/verify',{email:forgotEmail,code});
     if(!result.reset_token)throw new Error('Không nhận được phiên đặt lại mật khẩu. Vui lòng thử lại.');
     forgotToken=result.reset_token;clearForgotDigits();viewForgot('reset',true);
     feedback(result.message||'Xác minh thành công.');$('forgotNewPass').focus();
   }catch(err){feedback(err.message,true);}
   finally{btn.disabled=false;btn.innerHTML='Xác minh mã OTP <span aria-hidden="true">→</span>';}
 });
 forgotForms.reset.addEventListener('submit',async e=>{
   e.preventDefault();feedback('');
   const new_password=$('forgotNewPass').value;
   const confirm_password=$('forgotConfirmPass').value;
   if(new_password.length<8||new TextEncoder().encode(new_password).length>72)return feedback('Mật khẩu phải có ít nhất 8 ký tự, tối đa 72 byte.',true);
   if(new_password!==confirm_password)return feedback('Hai mật khẩu mới chưa trùng khớp.',true);
   if(!forgotToken)return feedback('Phiên xác minh đã hết hạn. Hãy gửi mã OTP mới.',true);
   const btn=$('btnForgotUpdate');btn.disabled=true;btn.textContent='Đang cập nhật...';
   try{
     const out=await safeFetch('forgot-password/reset',{email:forgotEmail,reset_token:forgotToken,new_password,confirm_password});
     const loginEmail=forgotEmail;
     forgotToken='';forgotEmail='';forgotForms.reset.reset();forgotForms.verify.reset();forgotForms.request.reset();
     clearForgotDigits();clearInterval(forgotTimer);forgotTimer=null;forgotSeconds=0;
     $('logUsername').value=loginEmail;
     $('logPass').value='';showForm('login',true);
     feedback(out.message||'Đã cập nhật mật khẩu. Hãy đăng nhập bằng mật khẩu mới.');
     ($('logUsername').value.trim() ? $('logPass') : $('logUsername')).focus();
   }catch(err){feedback(err.message,true);}
   finally{btn.disabled=false;btn.innerHTML='Cập nhật mật khẩu <span aria-hidden="true">→</span>';}
 });

 if(params.get('mode')==='register')showForm('register');else setStory('login');
})();
