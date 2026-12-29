'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {sessionFingerprint, issueSessionToken, sessionIsCurrent} = require('../utils/yummyday-session-security');
const {newRateLimiter, normalizedIdentity} = require('../utils/yummyday-auth-rate-limit');
const {publicReviewerName} = require('../utils/yummyday-public-reviewer');

const SECRET = 'local-test-only-key-32-bytes-xxxxxxxxxxxxxxxxxxxxxxxx';
const alice = {id:7,password_hash:'$2b$12$OLD_BCRYPT_HASH_FAKE',username:'0380000000'};
function fakeJwt() {return {sign(payload,key,options){assert.equal(key,SECRET);assert.equal(options.expiresIn,'2h');return payload;}};}
function invoke(mw,{ip='127.0.0.1',identity='User',nowValue}={}) {
  const req = {ip,body:{username:identity},socket:{remoteAddress:ip},headers:{'x-forwarded-for':'1.1.1.1'}};
  const r = {statusCode:200,headers:{},set(k,v){this.headers[k]=v;return this;},status(n){this.statusCode=n;return this;},json(x){this.body=x;return this;}};
  let passed = false;
  mw(req,r,()=>{passed=true;});
  return {r,passed};
}
test('new token contains only keyed digest, not password hash',()=>{
  const jwt=fakeJwt();const payload=issueSessionToken(jwt,SECRET,alice);
  assert.equal(payload.id,7);
  assert.equal(payload.session_rev,sessionFingerprint(alice,SECRET));
  assert.equal(JSON.stringify(payload).includes('BCRYPT_HASH'),false);
  assert.equal(sessionIsCurrent(payload,alice,SECRET),true);
});
test('password change instantly invalidates all previous tokens',()=>{
  const first=issueSessionToken(fakeJwt(),SECRET,alice);
  const changed={...alice,password_hash:'$2b$12$SOME_NEW_BCRYPT_HASH'};
  assert.equal(sessionIsCurrent(first,changed,SECRET),false);
  assert.equal(sessionIsCurrent(issueSessionToken(fakeJwt(),SECRET,changed),changed,SECRET),true);
});
test('legacy JWT tokens do not bypass session revocation',()=>{
  assert.equal(sessionIsCurrent({id:7},alice,SECRET),false);
  assert.equal(sessionIsCurrent({id:8,session_rev:sessionFingerprint(alice,SECRET)},alice,SECRET),false);
  assert.equal(sessionIsCurrent({id:7,session_rev:'fake'},alice,SECRET),false);
});
test('review display prefers name, never raw phone/email',()=>{
  assert.equal(publicReviewerName('Nguyễn Văn A'), 'Nguyễn Văn A');
  assert.equal(publicReviewerName(''), 'Thành viên YummyDay');
  assert.equal(publicReviewerName('0368 970 319'), 'Thành viên YummyDay');
  assert.equal(publicReviewerName('A +84 368 970 319'), 'Thành viên YummyDay');
  assert.equal(publicReviewerName('test@example.com'), 'Thành viên YummyDay');
  assert.equal(publicReviewerName(null), 'Thành viên YummyDay');
});
test('phone variants count as the same login identity',()=>{
  assert.equal(normalizedIdentity({username:'0368970319'}),'+84368970319');
  assert.equal(normalizedIdentity({phone:'+84368970319'}),'+84368970319');
  assert.equal(normalizedIdentity({username:'ADMINSON'}),'adminson');
});
test('per-account limiter blocks multiple IPs after configurable attempts',()=>{
  let t=1000;const limiter=newRateLimiter({name:'unit-id',perIp:100,perIdentity:3,now:()=>t});
  for(let i=0;i<3;i++)assert.equal(invoke(limiter,{ip:'10.0.0.'+i,identity:'NgocSon'}).passed,true);
  const blocked=invoke(limiter,{ip:'10.0.0.5',identity:'NGOCSON'});
  assert.equal(blocked.passed,false);
  assert.equal(blocked.r.statusCode,429);
  assert.ok(Number(blocked.r.headers['Retry-After'])>0);
  assert.match(blocked.r.body.message,/quá nhiều/);
  t+=15*60*1000+1;
  assert.equal(invoke(limiter,{ip:'10.0.0.5',identity:'NgocSon'}).passed,true);
});
test('IP limiter ignores forged forwarded-for header in default direct deployment',()=>{
  const limiter=newRateLimiter({name:'unit-ip',perIp:2,now:()=>1234});
  assert.equal(invoke(limiter,{ip:'127.0.0.1',identity:'alice'}).passed,true);
  assert.equal(invoke(limiter,{ip:'127.0.0.1',identity:'bob'}).passed,true);
  assert.equal(invoke(limiter,{ip:'127.0.0.1',identity:'charlie'}).r.statusCode,429);
});
test('application uses guards, review privacy and issueSessionToken on every sign-in',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  const server=read('server.js');
  const otp=read('utils/yummyday-auth-otp-v36.js');
  const social=read('utils/yummyday-social-login-v40.js');
  const ui=read('public/index.html');
  assert.match(server,/installAuthRateLimits\(app\)/);
  assert.match(server,/sessionIsCurrent\(payload/);
  assert.match(server,/SELECT v\.id,v\.rating,v\.comment,v\.created_at,u\.full_name/);
  assert.match(server,/display_name:publicReviewerName/);
  assert.doesNotMatch(ui,/escapeHtml\(v\.username/);
  assert.match(ui,/escapeHtml\(v\.display_name/);
  assert.match(server,/issueSessionToken\(jwt, JWT_SECRET, user\)/);
  assert.match(otp,/issueSessionToken\(jwt,jwtSecret,user\)/);
  assert.match(social,/issueSessionToken\(jwt,jwtSecret,user\)/);
  assert.match(social,/u\.password_hash/);
  assert.match(social,/password_hash:randomPassword/);
});
