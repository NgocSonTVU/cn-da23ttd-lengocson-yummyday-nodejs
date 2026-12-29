'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sanitizeImage}=require('../utils/yummyday-image-sanitizer-v53');
const {register,publicName,goodId}=require('../utils/yummyday-cooking-v53');
const fixtures=path.join(__dirname,'fixtures');
const realJpeg=()=>fs.readFileSync(path.join(fixtures,'sample-with-exif.jpg'));
const realPng=()=>fs.readFileSync(path.join(fixtures,'sample-with-text.png'));
test('accept JPEG, remove EXIF and keep picture bitstream',()=>{
 const img=sanitizeImage(realJpeg(),'image/jpeg');assert.equal(img.extension,'jpg');
 assert.ok(img.data[0]===255&&img.data[1]===216);assert.ok(!img.data.includes(Buffer.from('GPS sensitive')));
 assert.ok(img.data.length<realJpeg().length);
});
test('PNG strips GPS/text chunks while preserving image chunks',()=>{
 const img=sanitizeImage(realPng(),'image/png');assert.equal(img.extension,'png');
 assert.ok(!img.data.includes(Buffer.from('10.123,101.111')));
 assert.ok(img.data.includes(Buffer.from('IDAT')));
});
test('reject fake image, huge payload and mismatched MIME',()=>{
 assert.throws(()=>sanitizeImage(Buffer.from('<script>alert(1)</script>'),'image/jpeg'));
 assert.throws(()=>sanitizeImage(realPng(),'image/jpeg'));
 assert.throws(()=>sanitizeImage(Buffer.alloc(3*1024*1024+1),'image/png'));
});
test('never expose a phone number as review author',()=>{
 assert.equal(publicName(null),'Thành viên YummyDay');
 assert.equal(publicName('0368970319'),'Thành viên YummyDay');
 assert.equal(publicName('user@example.com'),'Thành viên YummyDay');
 assert.equal(publicName('+84 368 970 319'),'Thành viên YummyDay');
 assert.equal(publicName('Lê Ngọc Sơn'),'Lê Ngọc Sơn');
 assert.equal(goodId('3'),3);assert.equal(goodId('abc'),0);
});
function appAndDb(){
 const routes={};const pathDir=fs.mkdtempSync(path.join(os.tmpdir(),'yummyday-v53-test-'));
 const app={};for(const method of ['get','post','put','delete']) app[method]=(p,...handlers)=>{routes[method.toUpperCase()+' '+p]=handlers.at(-1);};
 const mock={queries:[],async query(sql,params=[]){this.queries.push({sql,params});
   if(sql.includes('CREATE TABLE'))return [{},[]];
   if(sql.includes('SELECT id,title,image_url FROM recipes'))return [[{id:3,title:'Canh chay'}]];
   if(/FROM reviews v\s+JOIN users u ON u.id=v.user_id/.test(sql))return [[{id:5,rating:5,comment:'Rất ngon',created_at:'2026-12-03',full_name:'Lê Ngọc Sơn'}]];
   if(/FROM yummyday_review_photos_v53\s+WHERE review_id/.test(sql))return [[{id:8,review_id:5,file_name:'a'.repeat(32)+'.jpg',created_at:'2026-12-03'}]];
   if(sql.includes('JOIN reviews v ON v.id=p.review_id JOIN recipes r'))return [[{id:8,recipe_id:3,file_name:'a'.repeat(32)+'.jpg',created_at:'2026-12-03',rating:5,full_name:'Lê Ngọc Sơn',recipe_title:'Canh chay'}]];
   if(sql.includes('SELECT id,rating,comment FROM reviews WHERE'))return [[{id:5,rating:5,comment:'Rất ngon'}]];
   if(sql.includes('JOIN reviews v ON v.id=p.review_id WHERE p.id=')){
     if(params.length>1&&params[1]!==12)return [[]];
     return [[{id:8,file_name:'a'.repeat(32)+'.jpg'}]];
   }
   if(sql.includes('SELECT id FROM reviews WHERE recipe_id='))return [[{id:5}]];
   if(sql.includes('SELECT COUNT(*) AS n FROM yummyday_review_photos_v53 WHERE review_id'))return [[{n:0}]];
   return [[],[]];
 },async getConnection(){return {beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release:()=>{},query:mock.query.bind(mock)};}};
 const fakeMulter=()=>({array:()=>((req,res,next)=>next())});fakeMulter.memoryStorage=()=>({});
 register(app,{db:mock,requireAuth:(req,res,next)=>next(),requireAdmin:(req,res,next)=>next(),ydCms:{visible:async(kind,rows)=>rows},uploadsDir:pathDir,multer:fakeMulter});
 return {app,routes,db:mock,dir:pathDir};
}
function res(){let finish;const finished=new Promise(resolve=>finish=resolve);return {code:200,headersSent:false,finished,status(v){this.code=v;return this;},set(){return this;},json(v){this.data=v;this.headersSent=true;finish();return this;}};}
test('public review list includes sanitized names and photos; no login required',async()=>{
 const {routes,dir}=appAndDb(),response=res();
 await routes['GET /api/recipes/:id/reviews']({params:{id:'3'}},response);
 assert.equal(response.code,200);assert.equal(response.data.data[0].username,'Lê Ngọc Sơn');
 assert.equal(response.data.data[0].photos[0].url,'/uploads/review-photos-v53/'+ 'a'.repeat(32)+'.jpg');
 fs.rmSync(dir,{recursive:true,force:true});
});
test('public photo feed is accessible without bearer token',async()=>{
 const {routes,dir}=appAndDb(),response=res();await routes['GET /api/community/review-photos']({},response);
 assert.equal(response.code,200);assert.equal(response.data.data[0].display_name,'Lê Ngọc Sơn');
 assert.ok(response.data.data[0].photo_url.startsWith('/uploads/'));
 fs.rmSync(dir,{recursive:true,force:true});
});
test('a different user cannot delete uploaded review photos',async()=>{
 const {routes,dir}=appAndDb(),response=res();await routes['DELETE /api/reviews/photos/:photoId']({params:{photoId:'8'},user:{id:99}},response);
 assert.equal(response.code,404);fs.rmSync(dir,{recursive:true,force:true});
});
test('photo upload needs a rating first and saves valid images after reviewing',async()=>{
 const {routes,db,dir}=appAndDb(),response=res();
 await routes['POST /api/recipes/:recipeId/review-photos']({params:{recipeId:'3'},user:{id:12},files:[{buffer:realJpeg(),mimetype:'image/jpeg',originalname:'photo.jpg'}]},response);
 await response.finished;assert.equal(response.code,201);assert.ok(db.queries.some(q=>q.sql.includes('INSERT INTO yummyday_review_photos_v53')));
 await response.finished;
 const list=fs.readdirSync(path.join(dir,'review-photos-v53'));assert.equal(list.length,1);
 assert.equal(list[0].length,36);fs.rmSync(dir,{recursive:true,force:true});
});
