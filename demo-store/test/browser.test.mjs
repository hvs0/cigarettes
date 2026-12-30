import test from 'node:test';import assert from 'node:assert/strict';import {spawn,spawnSync} from 'node:child_process';import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync,mkdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {setTimeout as sleep} from 'node:timers/promises';import {createServer} from 'node:net';
const chrome=process.env.DEMO_CHROMIUM||['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>existsSync(p)&&spawnSync(p,['--version'],{timeout:5000}).status===0);
async function wait(fn,label,ms=12000){let last;const end=Date.now()+ms;while(Date.now()<end){try{const result=await fn();if(result)return result;}catch(e){last=e;}await sleep(70);}throw Error(label+(last?': '+last.message:''));}
async function freePort(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
test('Chromium real local application: catalogue, dark mode, persistent cart, demo order, scoped tracking and phone layout',{skip:!chrome,timeout:90000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-demo-browser-')),port=await freePort(),origin='http://127.0.0.1:'+port;
 const server=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,DEMO_DB:join(dir,'test.sqlite'),PORT:String(port)},stdio:'ignore'});const browser=spawn(chrome,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+join(dir,'browser'),'about:blank'],{stdio:'ignore'});let ws,seq=0;const pending=new Map();
 const captureDir=process.env.DEMO_CAPTURE_DIR;if(captureDir)mkdirSync(captureDir,{recursive:true});let frame=0;
 try{
  await wait(async()=>{const r=await fetch(origin);return r.ok;},'Local server failed');
  const debugPort=await wait(()=>Number(readFileSync(join(dir,'browser','DevToolsActivePort'),'utf8').split('\n')[0]),'Chrome debugger not ready');
  const page=await wait(async()=>{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/list');return (await r.json()).find(p=>p.type==='page');},'Chrome page missing');
  ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
  ws.addEventListener('message',event=>{const m=JSON.parse(event.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP '+method));},8000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const x=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(x.exceptionDetails.text);return x.result?.value;};
  const waitPage=(expression,label)=>wait(()=>evaluate(expression),label);
  const act=async selector=>{await waitPage('Boolean(document.querySelector('+JSON.stringify(selector)+')&&!document.querySelector('+JSON.stringify(selector)+').disabled)','Button unavailable '+selector);await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');};
  async function capture(name){if(!captureDir)return;await sleep(180);const pic=await send('Page.captureScreenshot',{format:'png',fromSurface:true});writeFileSync(join(captureDir,String(++frame).padStart(2,'0')+'-'+name+'.png'),Buffer.from(pic.data,'base64'));}
  const viewport=async(width,height,mobile=false)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});
  await viewport(1280,900);await send('Page.navigate',{url:origin});await waitPage('document.querySelectorAll("#products .card").length===6','Catalog missing');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await capture('catalog');await evaluate('document.querySelector("#collection").scrollIntoView({block:"start"})');await capture('collection');
  await evaluate('[...document.querySelectorAll("#filters button")].find(b=>b.textContent==="T-Shirts").click()');
  assert.equal(await evaluate('document.querySelectorAll("#products .card").length'),1);
  assert.match(await evaluate('document.querySelector("#products").textContent'),/Essential Cotton Tee/);
  await evaluate('[...document.querySelectorAll("#filters button")].find(b=>b.textContent==="All").click()');
  await act('#theme');assert.equal(await evaluate('document.documentElement.dataset.theme'),'dark');await capture('dark');
  await act('[aria-label="Switch to light mode"]');
  await act('[aria-label="Add Essential Cotton Tee to bag"]');await waitPage('document.querySelector("#bagCount").textContent==="1"','Cart not updated');await act('[aria-label="Add Floral Resort Shirt to bag"]');await waitPage('document.querySelector("#bagCount").textContent==="2"','Second item missing');
  await act('nav [data-view="cart"]');assert.match(await evaluate('document.querySelector("#total").textContent'),/898/);await capture('bag');
  await send('Page.reload');await waitPage('document.querySelector("#bagCount").textContent==="2"&&!document.querySelector("#cart").hidden','Bag not persisted');
  await act('#placeOrder');await waitPage('!document.querySelector("#orders").hidden&&document.querySelector(".tracking li[aria-current=step]")?.textContent==="Confirmed"','Order not placed');assert.equal(await evaluate('document.querySelector("#bagCount").textContent'),'0');await capture('confirmed');
  for(const stage of ['Packed','In transit','Delivered']){await act('.order button');await waitPage('document.querySelector(".tracking li[aria-current=step]")?.textContent==='+JSON.stringify(stage),'Tracking missing');await capture(stage.toLowerCase().replace(' ','-'));}
  assert.equal(await evaluate('document.querySelector(".order button").disabled'),true);
  await viewport(390,844,true);assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Phone overflow');await capture('mobile-tracking');await act('nav [data-view="shop"]');await capture('mobile-catalog');
  const manifest=await evaluate('fetch("/manifest.webmanifest").then(r=>r.json())');assert.equal(manifest.display,'standalone');
  await send('Network.clearBrowserCookies');await send('Page.reload');await waitPage('document.querySelectorAll("#products .card").length===6','Fresh session missing');await act('nav [data-view="orders"]');assert.equal(await evaluate('document.querySelectorAll("#orderList .order").length'),0);
 }finally{ws?.close();for(const child of [browser,server]){if(child.exitCode===null)child.kill();}await sleep(150);rmSync(dir,{recursive:true,force:true});}
});
