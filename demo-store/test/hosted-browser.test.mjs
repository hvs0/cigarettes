import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer as createHttps,get as httpsGet} from 'node:https';
import {createServer as createNet} from 'node:net';
import {randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {createHosted} from '../worker.mjs';
import {createSqlite} from '../lib/sqlite.mjs';
const chrome=process.env.DEMO_CHROMIUM||['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>existsSync(p)&&spawnSync(p,['--version'],{timeout:5000}).status===0);
const ssl=spawnSync('openssl',['version'],{timeout:5000}).status===0;
async function wait(fn,label,ms=18000){let last;const end=Date.now()+ms;while(Date.now()<end){try{const value=await fn();if(value)return value;}catch(e){last=e;}await sleep(60);}throw Error(label+(last?': '+last.message:''));}
async function freePort(){const n=createNet();await new Promise(r=>n.listen(0,'127.0.0.1',r));const port=n.address().port;await new Promise(r=>n.close(r));return port;}
test('hosted HTTPS actual Chromium: tester login/logout, private state resume, bfcache and stale response refusal',{skip:!chrome||!ssl,timeout:120000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'fashion-hosted-browser-')),db=createSqlite(join(dir,'isolated.sqlite')),root=fileURLToPath(new URL('../public/',import.meta.url));
 // Test-only random credentials, isolated SQLite RPC emulation. No provider network, secret, or real user.
 const code=randomBytes(32).toString('base64url'),key='sb_secret_'+randomBytes(32).toString('base64url');
 const cert=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore',timeout:15000});assert.equal(cert.status,0);
 const mime={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
 let calls=0;
 const hosted=createHosted(async(url,opts)=>{assert.equal(url,'https://fixture.supabase.co/rest/v1/rpc/demo_dispatch');calls++;const {p_action,p_session,p_payload}=JSON.parse(opts.body);try{return Response.json(db.dispatch(p_action,p_session,p_payload));}catch(err){return Response.json({message:'D'+(err.status||503)},{status:400});}});
 const env={DEMO_ACCESS_CODE:code,SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVER_KEY:key,ASSETS:{async fetch(req){let pathname=new URL(req.url).pathname;if(pathname==='/')pathname='/index.html';const file=resolve(root,'.'+pathname);if(!file.startsWith(root.endsWith(sep)?root:root+sep))return new Response('not found',{status:404});try{return new Response(req.method==='HEAD'?null:readFileSync(file),{headers:{'Content-Type':mime[file.slice(file.lastIndexOf('.'))]||'application/octet-stream'}});}catch{return new Response('not found',{status:404});}}}};
 const server=createHttps({key:readFileSync(join(dir,'key.pem')),cert:readFileSync(join(dir,'cert.pem'))},async(req,res)=>{try{const origin='https://127.0.0.1:'+server.address().port;const out=await hosted.fetch(new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})}),env);const headers=Object.fromEntries(out.headers);const cookies=out.headers.getSetCookie();if(cookies.length)headers['set-cookie']=cookies;res.writeHead(out.status,headers);res.end(Buffer.from(await out.arrayBuffer()));}catch{res.writeHead(500);res.end('fixture unavailable');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='https://127.0.0.1:'+server.address().port,debugPort=await freePort();const anonymous=path=>new Promise((resolve,reject)=>{httpsGet(origin+path,{rejectUnauthorized:false},r=>{r.resume();resolve({status:r.statusCode,gate:r.headers['x-studio-access']});}).on('error',reject);});
 // Ignore only the disposable local self-signed certificate in this isolated Chromium process.
 const browser=spawn(chrome,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--ignore-certificate-errors','--remote-debugging-address=127.0.0.1','--remote-debugging-port='+debugPort,'--user-data-dir='+join(dir,'browser'),'about:blank'],{stdio:'ignore'});let ws,seq=0;const pending=new Map();
 try{
  const page=await wait(async()=>{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/list');return (await r.json()).find(x=>x.type==='page');},'Chromium debugger unavailable',30000);
  ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
  ws.addEventListener('message',event=>{const m=JSON.parse(event.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP '+method));},9000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});
  const ev=async expression=>{const x=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(x.exceptionDetails.text);return x.result?.value;};
  const w=(expression,label)=>wait(()=>ev(expression),label),click=async selector=>{await w('Boolean(document.querySelector('+JSON.stringify(selector)+')&&!document.querySelector('+JSON.stringify(selector)+').disabled)','Button unavailable');await ev('document.querySelector('+JSON.stringify(selector)+').click()');};
  const login=async()=>{await w('Boolean(document.querySelector("form[action=\\"/_access/login\\"]"))','Login form missing');await ev('document.querySelector("#username").value="tester";document.querySelector("#code").value='+JSON.stringify(code)+';document.querySelector("form").requestSubmit()');await w('Boolean(document.querySelector("#signout")&&!document.querySelector("#signout").hidden&&document.querySelector("#products .card"))','Hosted authenticated UI missing');};
  const privateEmpty='document.querySelector("#bagCount").textContent==="0"&&document.querySelectorAll("#cartItems .item").length===0&&document.querySelectorAll("#orderList .order").length===0';
  await send('Page.navigate',{url:origin});await w('Boolean(document.querySelector("#username"))','Private branded page missing');
  assert.equal((await anonymous('/fashion/hero.jpg')).status,401);assert.equal((await anonymous('/api/state')).gate,'required');assert.equal(calls,0);
  await login();await w('!document.querySelector("#home").hidden&&document.querySelector(".brand img").naturalWidth>0','Hosted original fashion images missing');assert.equal(await ev('document.querySelector("#signout").getAttribute("action")'),'/_access/logout');
  const jar=await send('Network.getCookies',{urls:[origin]});for(const name of ['__Host-studio_access','__Host-demo_store_session']){const c=jar.cookies.find(x=>x.name===name);assert.ok(c?.secure&&c?.httpOnly&&c?.sameSite==='Strict',name);}
  await click('nav [data-view="shop"]');await click('#products [aria-label="Add Essential Cotton Tee to bag"]');await w('document.querySelector("#bagCount").textContent==="1"','Hosted cart not updated');
  await click('nav [data-view="cart"]');await w('document.querySelector("#cartItems .item")!==null','Hosted cart detail missing');
  // Seed a real demo order and leave a new private cart item, so every rendered private area can be tested.
  await click('#placeOrder');await w('document.querySelectorAll("#orderList .order").length===1','Hosted order not created');await click('nav [data-view="shop"]');await click('#products [aria-label="Add Floral Resort Shirt to bag"]');await w('document.querySelector("#bagCount").textContent==="1"','Private bag fixture unavailable');
  // Delay an old mutation response; suspend synchronously, revalidate on visible, and reject late DOM repopulation.
  await ev('window.realFetch=window.fetch;window.oldResponse=null;window.fetch=async(...args)=>{const response=await window.realFetch(...args);if(String(args[0]).includes("/api/cart")&&!window.oldResponse)return new Promise(resolve=>window.oldResponse=()=>resolve(response));return response;};');
  await click('#products [aria-label="Add Essential Cotton Tee to bag"]');await w('typeof window.oldResponse==="function"','Delayed response fixture missing');
  assert.equal(await ev('Object.defineProperty(document,"hidden",{configurable:true,value:true});document.dispatchEvent(new Event("visibilitychange"));'+privateEmpty),true);
  assert.equal(await ev('document.querySelector("#signout").hidden'),true);
  await ev('Object.defineProperty(document,"hidden",{configurable:true,value:false});document.dispatchEvent(new Event("visibilitychange"))');
  await w('document.querySelector("#bagCount").textContent==="2"&&document.querySelectorAll("#orderList .order").length===1','Visibility revalidation did not reload current private state');
  await click('#products [aria-label="Add Floral Resort Shirt to bag"]');await w('document.querySelector("#bagCount").textContent==="3"','New epoch update missing');await ev('window.oldResponse();window.fetch=window.realFetch;delete document.hidden');await sleep(100);assert.equal(await ev('document.querySelector("#bagCount").textContent'),"3");
  // Persisted page lifecycle clears prior DOM before restoring it; hold the fresh response to prove no flash.
  assert.equal(await ev('window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));'+privateEmpty),true);
  await ev('window.resumeResponse=null;window.fetch=async(...args)=>{const response=await window.realFetch(...args);if(String(args[0]).includes("/api/state"))return new Promise(resolve=>window.resumeResponse=()=>resolve(response));return response;};window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));');
  await w('typeof window.resumeResponse==="function"','Persisted restore did not request fresh private state');assert.equal(await ev(privateEmpty),true);assert.equal(await ev('document.querySelector("#signout").hidden'),true);
  await ev('window.resumeResponse();window.fetch=window.realFetch');await w('document.querySelector("#bagCount").textContent==="3"&&document.querySelectorAll("#orderList .order").length===1','Persisted restore did not revalidate');
  // A stale independent demo cookie is rejected by the actual hosted Worker before RPC.
  // UI must clear immediately, recover once with GET, and never retry the failed mutation.
  assert.equal((await send('Network.setCookie',{name:'__Host-demo_store_session',value:'a'.repeat(64),url:origin,path:'/',secure:true,httpOnly:true,sameSite:'Strict'})).success,true);
  await ev('window.recoveryResponse=null;window.mutationAttempts=0;window.stateAttempts=0;window.fetch=async(...args)=>{if(String(args[0]).includes("/api/cart"))window.mutationAttempts++;const response=await window.realFetch(...args);if(String(args[0]).includes("/api/state")){window.stateAttempts++;return new Promise(resolve=>window.recoveryResponse=()=>resolve(response));}return response;};');
  const beforeRecovery=calls;await click('#products [aria-label="Add Essential Cotton Tee to bag"]');await w('typeof window.recoveryResponse==="function"','Stale demo cookie did not trigger a fresh GET');assert.equal(await ev(privateEmpty),true);assert.equal(await ev('document.querySelector("#signout").hidden'),true);assert.equal(calls,beforeRecovery+1,'Only recovery state GET may reach RPC');
  await ev('window.recoveryResponse()');await w('document.querySelector("#bagCount").textContent==="3"&&document.querySelectorAll("#orderList .order").length===1','Recovery must restore only current verified snapshot');
  await sleep(100);assert.equal(await ev('window.mutationAttempts'),1);assert.equal(await ev('window.stateAttempts'),1);assert.match(await ev('document.querySelector("#notification").textContent'),/retry the action manually/);
  await ev('window.fetch=window.realFetch');await click('#products [aria-label="Add Essential Cotton Tee to bag"]');await w('document.querySelector("#bagCount").textContent==="4"','Explicit manual retry not accepted');
  // If the single recovery GET itself returns tester-401, keep data hidden without any loop.
  assert.equal((await send('Network.setCookie',{name:'__Host-demo_store_session',value:'b'.repeat(64),url:origin,path:'/',secure:true,httpOnly:true,sameSite:'Strict'})).success,true);
  await ev('window.mutationAttempts=0;window.stateAttempts=0;window.fetch=async(...args)=>{if(String(args[0]).includes("/api/cart"))window.mutationAttempts++;if(String(args[0]).includes("/api/state")){window.stateAttempts++;return new Response(JSON.stringify({error:"Test recovery denied"}),{status:401,headers:{"X-Studio-Access":"tester","Content-Type":"application/json"}});}return window.realFetch(...args);};');
  await click('#products [aria-label="Add Essential Cotton Tee to bag"]');await w('document.querySelector("#notification").textContent.includes("could not be refreshed")','Bounded recovery refusal not shown');await sleep(100);assert.equal(await ev(privateEmpty),true);assert.equal(await ev('window.mutationAttempts'),1);assert.equal(await ev('window.stateAttempts'),1);
  await ev('window.fetch=window.realFetch;Object.defineProperty(document,"hidden",{configurable:true,value:true});document.dispatchEvent(new Event("visibilitychange"));Object.defineProperty(document,"hidden",{configurable:true,value:false});document.dispatchEvent(new Event("visibilitychange"));delete document.hidden');await w('document.querySelector("#bagCount").textContent==="4"&&document.querySelectorAll("#orderList .order").length===1','Later explicit visibility recovery missing');
  // Actual logout then new login: no prior cart/orders carried into the new HMAC-bound session.
  await click('#signout button');await w('Boolean(document.querySelector("#username"))','Logout did not return to sign-in');assert.equal((await anonymous('/api/state')).status,401);
  await login();assert.equal(await ev(privateEmpty),true);
  await click('nav [data-view="shop"]');await click('#products [aria-label="Add Essential Cotton Tee to bag"]');await w('document.querySelector("#bagCount").textContent==="1"','Second session cart missing');
  // Gate expiration on an existing tab: ensure sensitive DOM is synchronously cleared before the redirect.
  await send('Network.deleteCookies',{name:'__Host-studio_access',url:origin});
  await ev('window.gateClearObserver=new MutationObserver(()=>{if(document.querySelector("#bagCount").textContent==="0"&&document.querySelectorAll("#cartItems .item").length===0&&document.querySelectorAll("#orderList .order").length===0)sessionStorage.setItem("test-private-cleared","true");});window.gateClearObserver.observe(document.body,{subtree:true,childList:true,characterData:true});');
  await click('#products [aria-label="Add Floral Resort Shirt to bag"]');await w('Boolean(document.querySelector("#username"))','Gate-required 401 did not redirect to sign-in');assert.equal(await ev('document.querySelector("#bagCount")===null&&sessionStorage.getItem("test-private-cleared")==="true"'),true);
 }finally{ws?.close();if(browser.exitCode===null)browser.kill();await new Promise(r=>server.close(r));db.close();await sleep(150);rmSync(dir,{recursive:true,force:true});}
});
