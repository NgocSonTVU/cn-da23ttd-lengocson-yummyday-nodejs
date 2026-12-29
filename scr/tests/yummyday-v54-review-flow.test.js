'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {register}=require('../utils/yummyday-cooking-v53');
const jpeg=fs.readFileSync(path.join(__dirname,'fixtures','sample-with-exif.jpg'));
function setup(opts={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yd-review-v54-'));
  const routes=new Map();
  const app={};
  for(const method of ['get','post','put','delete'])app[method]=(route,...handlers)=>routes.set(method.toUpperCase()+' '+route,handlers.at(-1));
  const state={saved:null,commits:0,rollbacks:0,photos:0,statements:[]};
  const db={
    async query(sql,params=[]){
      state.statements.push(sql);
      if(sql.includes('CREATE TABLE'))return [[],[]];
      if(sql.includes('SELECT id,title,image_url FROM recipes'))return [[{id:3,title:'Món kiểm thử',image_url:null}],[]];
      return [[],[]];
    },
    async getConnection(){
      let pending=null;
      return {
        async beginTransaction(){state.statements.push('BEGIN');},
        async query(sql,params=[]){
          state.statements.push(sql);
          if(sql.includes('INSERT INTO reviews')){pending={rating:params[2],comment:params[3]};return [{},[]];}
          if(sql.includes('SELECT id FROM reviews'))return [[{id:88}],[]];
          if(sql.includes('SELECT COUNT(*) AS n'))return [[{n:opts.existingPhotos||0}],[]];
          if(sql.includes('INSERT INTO yummyday_review_photos_v53')){
            if(opts.failPhotoInsert){let err=new Error('mysql failure');err.code='ER_BAD_FIELD_ERROR';throw err;}
            state.photos++;return [{},[]];
          }
          return [[],[]];
        },
        async commit(){state.commits++;state.saved=pending;},
        async rollback(){state.rollbacks++;},
        release(){}
      };
    }
  };
  const fakeMulter=()=>({array:()=>((req,res,next)=>next(req.uploadError||null))});
  fakeMulter.memoryStorage=()=>({});
  register(app,{db,requireAuth:(req,res,next)=>next(),requireAdmin:(req,res,next)=>next(),ydCms:{visible:async(type,rows)=>rows},uploadsDir:dir,multer:fakeMulter});
  return {routes,state,dir};
}
function mockResponse(){
  let resolve;const finished=new Promise(r=>resolve=r);
  return {headersSent:false,code:200,finished,
    status(code){this.code=code;return this;},set(){return this;},
    json(data){this.headersSent=true;this.data=data;resolve();return this;}
  };
}
async function invoke(env,{rating='5',comment='Ngon',files=[{originalname:'nau.jpg',mimetype:'image/jpeg',buffer:jpeg}],uploadError}={}){
  const req={params:{recipeId:'3'},user:{id:9},body:{rating,comment},files,uploadError};
  const res=mockResponse();env.routes.get('POST /api/recipes/:recipeId/review-with-photos')(req,res);
  await res.finished;return res;
}
test('V54 saves rating, comment and image together and confirms actual photo count',async()=>{
  const env=setup();try{
    const res=await invoke(env);
    assert.equal(res.code,201);assert.equal(res.data.photos_saved,1);
    assert.equal(env.state.commits,1);assert.equal(env.state.rollbacks,0);
    assert.equal(env.state.saved.rating,5);assert.equal(env.state.saved.comment,'Ngon');
    assert.equal(fs.readdirSync(path.join(env.dir,'review-photos-v53')).length,1);
  }finally{fs.rmSync(env.dir,{recursive:true,force:true});}
});
test('V54 allows text-only reviews without uploads',async()=>{
  const env=setup();try{
    const res=await invoke(env,{files:[]});
    assert.equal(res.code,201);assert.equal(res.data.photos_saved,0);
    assert.equal(env.state.commits,1);assert.equal(env.state.saved.comment,'Ngon');
  }finally{fs.rmSync(env.dir,{recursive:true,force:true});}
});
test('V54 never saves a text-only review after an invalid photo fails',async()=>{
  const env=setup();try{
    const res=await invoke(env,{files:[{originalname:'fake.jpg',mimetype:'image/jpeg',buffer:Buffer.from('not a jpeg')}]});
    assert.equal(res.code,400);assert.equal(env.state.commits,0);
    assert.equal(env.state.saved,null);
  }finally{fs.rmSync(env.dir,{recursive:true,force:true});}
});
test('V54 rejects adding photos over the existing three-photo limit and rolls back rating',async()=>{
  const env=setup({existingPhotos:3});try{
    const res=await invoke(env);
    assert.equal(res.code,400);assert.match(res.data.message,/tối đa 3 ảnh/);
    assert.equal(env.state.commits,0);assert.equal(env.state.rollbacks,1);assert.equal(env.state.saved,null);
  }finally{fs.rmSync(env.dir,{recursive:true,force:true});}
});
test('V54 removes written photo and rolls back rating when DB insert fails',async()=>{
  const env=setup({failPhotoInsert:true});try{
    const res=await invoke(env);
    assert.equal(res.code,500);assert.match(res.data.message,/dữ liệu đánh giá/);
    assert.equal(env.state.commits,0);assert.equal(env.state.rollbacks,1);
    assert.equal(fs.readdirSync(path.join(env.dir,'review-photos-v53')).length,0);
  }finally{fs.rmSync(env.dir,{recursive:true,force:true});}
});
test('V54 sends clear error for rejected oversized multipart upload before DB write',async()=>{
  const env=setup();try{
    const res=await invoke(env,{uploadError:{code:'LIMIT_FILE_SIZE'}});
    assert.equal(res.code,400);assert.match(res.data.message,/3 MB/);
    assert.equal(env.state.commits,0);
  }finally{fs.rmSync(env.dir,{recursive:true,force:true});}
});
test('V54 frontend attaches only one review submit handler and cache-busts updated script',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','public','index.html'),'utf8');
  const js=fs.readFileSync(path.join(__dirname,'..','public','assets','js','yummyday-cooking-v53.js'),'utf8');
  assert.match(html,/window\.YummyV53\?\.submitReview/);
  assert.match(html,/yummyday-cooking-v53\.js\?v=54/);
  assert.doesNotMatch(js,/document\.addEventListener\('submit',onSubmitReview,true\)/);
  assert.match(js,/scrollInsideModal\(form/);
  assert.doesNotMatch(js,/form\.scrollIntoView\(/);
  assert.match(js,/review-with-photos/);
});
