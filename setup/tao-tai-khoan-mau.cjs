// Run once on a new, local YummyDay demo database after importing smart_recipe_db_demo.sql.
'use strict';
const path=require('node:path');
const crypto=require('node:crypto');
const src=path.resolve(__dirname,'../scr');
const fromApp=require('node:module').createRequire(path.join(src,'package.json'));
const mysql=fromApp('mysql2/promise');
const bcrypt=fromApp('bcrypt');
async function run() {
  const env=fromApp('dotenv').parse(require('node:fs').readFileSync(path.join(src,'.env')));
  if (!['127.0.0.1','localhost','::1'].includes(env.DB_HOST) || env.DB_NAME!=='smart_recipe_db' || env.NODE_ENV==='production') {
    throw new Error('Chỉ dùng cho smart_recipe_db chạy cục bộ trong môi trường thử.');
  }
  if(!env.DB_USER || !Number.isInteger(Number(env.DB_PORT)) || !env.DB_PORT) throw new Error('Kiểm tra DB_USER và DB_PORT trong scr/.env.');
  const db=await mysql.createConnection({host:env.DB_HOST, port:Number(env.DB_PORT),user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_NAME});
  try {
    await db.beginTransaction();
    const accounts=[['demo_admin','admin'],['demo_member','user']];
    const issued=[];
    for (const [name,role] of accounts) {
      const pass=crypto.randomBytes(18).toString('base64url');
      const [result]=await db.execute('UPDATE users SET password_hash=? WHERE username=? AND email=? AND role=? AND password_hash=? AND is_active=1',
        [await bcrypt.hash(pass,12),name,name+'@example.invalid',role,'!YUMMYDAY_DEMO_LOCKED!']);
      if(result.affectedRows!==1) throw new Error('Tài khoản mẫu đã được khởi tạo hoặc bản dữ liệu không đúng. Không thay đổi mật khẩu nào.');
      issued.push([name,pass]);
    }
    await db.commit();
    console.log('Lưu riêng hai mật khẩu sau. Không đưa chúng lên GitHub.');
    for(const [n,p] of issued) console.log(n+'  '+p);
  } catch(err) {await db.rollback();throw err;}
  finally {await db.end();}
}
run().catch(err=>{console.error(err.message);process.exitCode=1;});
