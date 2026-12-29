const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(__dirname+'/../PATCH/public/assets/js/yummyday-contact-v23.js','utf8');
function el(id=''){
 const e={id,hidden:false,textContent:'',value:'',disabled:false,scrollHeight:0,scrollTop:0,clientHeight:0,children:[],eventHandlers:{},classList:{toggle(){}},
  addEventListener(n,fn){this.eventHandlers[n]=fn;},setAttribute(){},append(...n){this.children.push(...n);},replaceChildren(...n){this.children=[...n];},after(){},
  querySelector(sel){if(sel==='p')return this.p||(this.p=el('p'));if(sel==='button[type="submit"]')return el('submit');return null},reportValidity(){return true}};
 return e;
}
function store(obj){return {getItem:k=>obj[k]||null,setItem:(k,v)=>obj[k]=String(v),removeItem:k=>delete obj[k],state:obj};}
async function runCase({local='',session='',status={},failThreads=false}){
 const ids={},ls=store(local?{token:local,user:JSON.stringify({id:2,username:'MinhHuy',role:'user'})}:{}),ss=store(session?{token:session}:{}),calls=[];
 const mockDoc={getElementById:id=>ids[id]||(ids[id]=el(id)),createElement:t=>el(t),addEventListener(){},querySelectorAll:()=>[]};
 const fetch=async(url,options={})=>{
  const auth=String(options.headers?.Authorization||'').replace('Bearer ','');calls.push([url,auth]);
  let response;
  if(url==='/api/me/profile'){
   const st=status[auth]||'401';
   if(st==='ok')response={status:200,data:{data:{id:2,username:'MinhHuy',full_name:'Lý Minh Huy',email:'huy@example.com',role:'user'}}};
   else if(st==='network')throw Error('Network error');
   else response={status:401,data:{message:'Phiên hết hạn.'}};
  }else if(url==='/api/contact/threads/mine')response=failThreads?{status:500,data:{message:'Database error'}}:{status:200,data:{data:null}};
  else if(url==='/api/contact/threads')response={status:201,data:{message:'Đã gửi'}};
  else response={status:200,data:{message:'OK'}};
  return {ok:response.status<400,status:response.status,json:async()=>response.data};
 };
 const context={document:mockDoc,window:{addEventListener(){}},localStorage:ls,sessionStorage:ss,fetch,location:{href:''},setInterval(){},console,Date,Set};
 vm.runInNewContext(code,context);
 await new Promise(r=>setTimeout(r,15));
 return {ids,ls,ss,calls};
}
(async()=>{
 {const t=await runCase({local:'local-valid',session:'session-expired',status:{'local-valid':'ok','session-expired':'401'}});
  assert.equal(t.ids.ydcChatWorkspace.hidden,false,'valid header token should open chat');
  assert.equal(t.ids.ydcAuthGate.hidden,true);assert.equal(t.calls[0][1],'local-valid','should prioritize navbar token');}
 {const t=await runCase({local:'local-expired',session:'session-valid',status:{'local-expired':'401','session-valid':'ok'}});
  assert.equal(t.ids.ydcChatWorkspace.hidden,false,'fall back to valid token');assert.equal(t.ls.getItem('token'),'session-valid');}
 {const t=await runCase({local:'expired',status:{expired:'401'}});
  assert.equal(t.ids.ydcAuthGate.hidden,false,'expired tokens should prompt login');
  assert.equal(t.ls.getItem('token'),null,'invalid token cleared');assert.equal(t.ids.ydSharedAccount.children[0].textContent,'Đăng nhập / Đăng ký');}
 {const t=await runCase({});assert.equal(t.ids.ydcAuthGate.hidden,false,'guest should see login gate');}
 {const t=await runCase({local:'valid',status:{valid:'ok'},failThreads:true});
  assert.equal(t.ids.ydcAuthGate.hidden,true,'API error must not become guest-login screen');
  assert.equal(t.ids.ydcChatWorkspace.hidden,false,'authenticated workspace stays open on chat server error');}
 {const t=await runCase({local:'net',status:{net:'network'}});
  assert.equal(t.ids.ydcAuthGate.hidden,true,'network error must not become guest-login screen');
  assert.equal(t.ids.ydcChatWorkspace.hidden,true);assert.equal(t.ls.getItem('token'),'net','do not clear token after network failure');}
 console.log('PASS: 6 auth/chat UI regression cases (valid local, fallback, expired, guest, API error, network error).');
})().catch(e=>{console.error(e);process.exit(1)});
