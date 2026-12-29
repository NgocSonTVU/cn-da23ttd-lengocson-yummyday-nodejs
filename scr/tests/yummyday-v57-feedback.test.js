'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const path=require('node:path');
const originalLoad=Module._load;
const routes={};
const fakeExpress={Router:()=>({
 get:(p,...h)=>{routes['GET '+p]=h;},
 post:(p,...h)=>{routes['POST '+p]=h;},
 patch:(p,...h)=>{routes['PATCH '+p]=h;},
 use:()=>{}
})};
let nextId=1;
const feedback=[];
const publication=new Map();
const fakeDb={
 async query(query,params=[]){
  const sql=query.replace(/\s+/g,' ').trim().toUpperCase();
  if(sql.startsWith('CREATE TABLE IF NOT EXISTS YD_CONTACT_FEEDBACK_PUBLICATIONS'))return [{},[]];
  if(sql.startsWith('INSERT INTO YD_CONTACT_FEEDBACK (')){
   const [user_id,full_name,email,stars,comment]=params;
   const id=nextId++;feedback.push({id,user_id,full_name,email,stars,comment,created_at:'2026-12-04T09:00:00Z'});
   return [{insertId:id}];
  }
  if(sql.startsWith('INSERT INTO YD_CONTACT_FEEDBACK_PUBLICATIONS')){
   publication.set(Number(params[0]),{status:params[1],reviewed_at:null});return [{affectedRows:1}];
  }
  if(sql.startsWith('UPDATE YD_CONTACT_FEEDBACK_PUBLICATIONS')){
   const [status,id]=params;const row=publication.get(Number(id));if(!row)return [{affectedRows:0}];row.status=status;row.reviewed_at='2026-12-04T09:10:00Z';return [{affectedRows:1}];
  }
  if(sql.includes('SELECT COUNT(*) AS TOTAL')){
   const rows=feedback.filter(x=>publication.get(x.id)?.status==='published');
   return [[{total:rows.length,average:rows.length?Math.round(rows.reduce((n,x)=>n+x.stars,0)*10/rows.length)/10:null}]];
  }
  if(sql.includes('SELECT F.ID,F.FULL_NAME,F.STARS,F.COMMENT,F.CREATED_AT')){
   const [limit,offset]=params;
   const rows=feedback.filter(x=>publication.get(x.id)?.status==='published').sort((a,b)=>b.id-a.id).slice(offset,offset+limit);
   return [rows.map(({id,full_name,stars,comment,created_at})=>({id,full_name,stars,comment,created_at}))];
  }
  if(sql.includes('LEFT JOIN YD_CONTACT_FEEDBACK_PUBLICATIONS')){
   return [feedback.slice().reverse().map(x=>({...x,publication_status:publication.get(x.id)?.status||null}))];
  }
  throw Error('Unexpected SQL in test: '+query);
 },
 async getConnection(){return {
  beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release:()=>{},
  query:(q,a)=>fakeDb.query(q,a)
 };}
};
function requireAuth(req,res,next){if(req.headers.authorization!=='Bearer admin')return res.status(401).json({message:'Vui lòng đăng nhập.'});req.user={id:99,role:'admin'};next();}
function requireAdmin(req,res,next){if(req.user?.role!=='admin')return res.status(403).json({message:'Không có quyền.'});next();}
Module._load=function(request,parent,isMain){if(request==='express'&&parent?.filename.endsWith('yummyday-contact-routes.js'))return fakeExpress;return originalLoad.call(this,request,parent,isMain);};
try{require('../yummyday-contact-routes.js')({db:fakeDb,requireAuth,requireAdmin});}finally{Module._load=originalLoad;}
async function call(method,route,{body={},query={},admin=false,params={}}={}){
 const hs=routes[method+' '+route];assert.ok(hs,'route '+method+' '+route+' exists');
 const req={ip:'192.0.2.10',headers:admin?{authorization:'Bearer admin'}:{},body,query,params,socket:{remoteAddress:'192.0.2.10'}};
 let status=200,send=false,output=null,cache='';
 const res={status(x){status=x;return this;},json(x){output=x;send=true;return this;},set(key,x){cache=key+': '+x;return this;}};
 for(const middleware of hs){let continued=false;await middleware(req,res,()=>{continued=true;});if(send||!continued)break;}
 return {status,body:output,cache};
}
test('old/private feedback is not published and public API never returns email',async()=>{
 const r=await call('POST','/feedback',{body:{full_name:'Người gửi riêng tư',email:'private@example.org',stars:5,comment:'Góp ý gửi riêng cho Admin'}});
 assert.equal(r.status,201);
 const publicRes=await call('GET','/public/feedback');assert.equal(publicRes.body.total,0);
 assert.equal(publicRes.body.data.length,0);
 assert.match(r.body.message,/riêng/);
});
test('opt-in feedback stays pending; only admin can publish or hide; public fields safe',async()=>{
 const body={full_name:'Người trải nghiệm',email:'secret@example.org',stars:4,comment:'Tôi rất thích công thức dễ hiểu và gợi ý',public_consent:true};
 const save=await call('POST','/feedback',{body});assert.equal(save.status,201);
 let list=await call('GET','/public/feedback');assert.equal(list.body.total,0);
 const denied=await call('PATCH','/admin/feedback/:id/publication',{params:{id:2},body:{status:'published'}});
 assert.equal(denied.status,401);
 const ok=await call('PATCH','/admin/feedback/:id/publication',{params:{id:2},body:{status:'published'},admin:true});assert.equal(ok.status,200);
 list=await call('GET','/public/feedback');assert.equal(list.body.total,1);assert.equal(list.body.average,4);
 assert.equal(list.body.data[0].full_name,'Người trải nghiệm');
 assert.deepEqual(Object.keys(list.body.data[0]).sort(),['comment','created_at','full_name','id','stars']);
 assert.ok(!JSON.stringify(list.body).includes('secret@example.org'));
 const hide=await call('PATCH','/admin/feedback/:id/publication',{params:{id:2},body:{status:'hidden'},admin:true});assert.equal(hide.status,200);
 list=await call('GET','/public/feedback');assert.equal(list.body.total,0);
});
test('admin cannot publish previously private feedback without explicit consent',async()=>{
 const attempt=await call('PATCH','/admin/feedback/:id/publication',{params:{id:1},body:{status:'published'},admin:true});
 assert.equal(attempt.status,404);
 const adminView=await call('GET','/admin/feedback',{admin:true});
 assert.equal(adminView.body.data.length,2);
 assert.equal(adminView.body.data.find(x=>x.id===1).publication_status,null);
});
