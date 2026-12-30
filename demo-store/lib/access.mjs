// Private fashion tester access; not customer authentication. No external dependencies.
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const COOKIE='__Host-studio_access',TTL=8*60*60,WINDOW=5*60*1000,MAX_BODY=512;
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
// Browser form POST must carry a verifiable Origin. no-referrer turns same-origin form Origin into null.
const htmlHeaders={...headers,'Referrer-Policy':'strict-origin','Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"};
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const clearCookie=name=>name+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
const redirect=(cookies=[])=>{const h=new Headers({...headers,Location:'/'});for(const value of cookies)h.append('Set-Cookie',value);return new Response(null,{status:303,headers:h});};
function page(message='',status=200,extra={}){
 const doc='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Studio Store · Private access</title><style>'+
 ':root{color-scheme:light;--ink:#252722;--muted:#67665e;--plum:#68536e;--paper:#fffcf7}*{box-sizing:border-box}body{margin:0;background:#f5f0e9;color:var(--ink);font:16px/1.55 system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;padding:24px}main{width:min(100%,960px);min-height:570px;display:grid;grid-template-columns:1fr 1fr;background:var(--paper);border:1px solid #e2ded4;border-radius:24px;overflow:hidden;box-shadow:0 24px 72px #44324620}.cover{background:radial-gradient(ellipse at 25% 20%,#ac8fa9,transparent 55%),linear-gradient(155deg,#78607d,#3d3048);color:white;padding:44px;display:flex;flex-direction:column;justify-content:space-between;position:relative;isolation:isolate;overflow:hidden}.cover:before,.cover:after{content:"";position:absolute;border:1px solid #fff5;border-radius:50%;z-index:-1;width:420px;height:420px;bottom:-180px;right:-110px}.cover:after{bottom:-125px;right:-165px}.brand{font-size:14px;letter-spacing:.18em;font-weight:750;display:flex;align-items:center;gap:12px}.mark{font:normal 32px Georgia,serif;border:1px solid #fff8;border-radius:10px;padding:1px 10px;letter-spacing:0}.eyebrow{font-size:11px;letter-spacing:.18em;font-weight:700;text-transform:uppercase}.cover h1{font:400 clamp(40px,6vw,70px)/.98 Georgia,serif;margin:14px 0 16px;letter-spacing:-.05em}.cover p{color:#f0e8ef;max-width:32ch}.panel{padding:clamp(24px,5vw,56px);display:flex;flex-direction:column;justify-content:center}.panel .eyebrow{color:var(--plum)}h2{margin:10px 0 0;font:400 38px/1.1 Georgia,serif;letter-spacing:-.04em}.panel p{margin:12px 0 24px;color:var(--muted)}label{display:block;font-size:13px;font-weight:650;margin:16px 0 6px}input{display:block;width:100%;border:1px solid #d8d0c7;border-radius:9px;padding:13px;font:inherit;background:white;color:var(--ink)}input:focus-visible,button:focus-visible{outline:3px solid #68536e;outline-offset:3px}button{display:block;width:100%;margin-top:24px;border:0;border-radius:9px;background:var(--plum);color:white;padding:13px 16px;font:650 15px system-ui;cursor:pointer}.error{color:#94251d!important;border-left:3px solid #94251d;padding-left:10px;margin:10px 0!important}.fine{font-size:12px;margin:18px 0 0!important}.foot{font-size:12px;letter-spacing:.06em;color:#eee3ef}@media(max-width:660px){main{grid-template-columns:1fr;min-height:0}.cover{min-height:220px;padding:24px}.cover h1{font-size:44px}.cover p{margin:0}.foot{display:none}.panel{padding:28px}body{padding:12px}}'+
 '</style></head><body><main><section class="cover" aria-label="Studio Store"><div class="brand"><span class="mark">S.</span> STUDIO STORE</div><div><span class="eyebrow">Private portfolio preview</span><h1>Wear it<br>your way.</h1><p>A contemporary fashion demonstration, curated for invited testers.</p></div><div class="foot">THE STUDIO EDIT / PREVIEW ONLY</div></section><section class="panel" aria-labelledby="title"><span class="eyebrow">Invitation access</span><h2 id="title">Welcome to Studio.</h2><p>Sign in with your private tester credentials to explore the demo.</p>'+
 (message?'<p class="error" role="alert">'+message+'</p>':'')+
 '<form method="post" action="/_access/login"><label for="username">Username</label><input id="username" name="username" type="text" autocomplete="username" required maxlength="32"><label for="code">Access code</label><input id="code" name="code" type="password" autocomplete="current-password" required maxlength="128"><button type="submit">Enter Studio</button></form><p class="fine">Invite-only demonstration. No customer accounts, real purchases, payments or deliveries.</p></section></main></body></html>';
 return new Response(doc,{status,headers:{...htmlHeaders,...extra}});
}
async function sign(code,origin,payload,purpose='private-access'){
 const key=await crypto.subtle.importKey('raw',encoder.encode(code),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 // Host and format context prevent reuse for another purpose or origin.
 return new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('studio-fashion/'+purpose+'/v1\0'+origin+'\0'+payload)));
}
async function equal(a,b){
 const [x,y]=await Promise.all([crypto.subtle.digest('SHA-256',encoder.encode(a)),crypto.subtle.digest('SHA-256',encoder.encode(b))]);
 const p=new Uint8Array(x),q=new Uint8Array(y);let difference=0;for(let i=0;i<p.length;i++)difference|=p[i]^q[i];return difference===0;
}
function cookieValue(req){const raw=req.headers.get('cookie')||'';if(raw.length>4096)return null;const values=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));return values.length===1?values[0].slice(COOKIE.length+1):null;}
async function valid(req,access,now){
 const value=cookieValue(req);if(!value||!/^v1\.[0-9]{1,12}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(value))return false;
 const [version,expiry,nonce,sig]=value.split('.'),seconds=Math.floor(now()/1000),exp=Number(expiry);
 if(!Number.isSafeInteger(exp)||exp<=seconds||exp>seconds+TTL)return false;
 const payload=[version,expiry,nonce].join('.');
 if(!await equal(sig,hex(await sign(access,new URL(req.url).origin,payload))))return null;
 // Distinct HMAC domain for the hosted demo session. Never accept a separate demo
 // cookie as an authority to change session identity across verified access logins.
 return {sessionToken:hex(await sign(access,new URL(req.url).origin,payload,'demo-session'))};
}
async function createCookie(access,origin,now){
 const payload='v1.'+(Math.floor(now()/1000)+TTL)+'.'+random();
 return COOKIE+'='+payload+'.'+hex(await sign(access,origin,payload))+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+TTL;
}
function sameOrigin(req,url){const site=req.headers.get('sec-fetch-site');return req.headers.get('origin')===url.origin&&(!site||site==='same-origin');}
async function readForm(req){
 const type=req.headers.get('content-type')||'',length=req.headers.get('content-length');
 if(!/^application\/x-www-form-urlencoded(?:;\s*charset=utf-8)?$/i.test(type))return {status:415};
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY))return {status:413};
 const reader=req.body?.getReader();if(!reader)return {status:400};let n=0,chunks=0;const bytes=new Uint8Array(MAX_BODY);
 try{while(true){const {done,value}=await reader.read();if(done)break;if(++chunks>MAX_BODY||n+value.length>MAX_BODY){void reader.cancel().catch(()=>{});return {status:413};}bytes.set(value,n);n+=value.length;}}catch{return {status:400};}finally{reader.releaseLock();}
 try{return {form:new URLSearchParams(decoder.decode(bytes.subarray(0,n)))};}catch{return {status:400};}
}
export function createAccessGate({now=Date.now}={}){
 // Best-effort per-isolate limiter, not a distributed WAF. Bounded, in-memory, no logs or persistence.
 const attempts=new Map();let windowStart=0,globalCount=0;
 function permit(req){
  const time=now();if(time-windowStart>=WINDOW||time<windowStart){windowStart=time;globalCount=0;attempts.clear();}
  if(globalCount>=128)return false;
  const ip=req.headers.get('cf-connecting-ip')||'',key=/^[a-fA-F0-9:.]{1,45}$/.test(ip)?ip:'unknown',count=attempts.get(key)||0;
  if(count>=8)return false;attempts.set(key,count+1);globalCount++;return true;
 }
 const reject=()=>new Response('{"error":"Private tester access required."}',{status:401,headers:{...headers,'Content-Type':'application/json; charset=utf-8','X-Studio-Access':'required'}});
 return {
  async check(req,access){
   const url=new URL(req.url),path=url.pathname;
   if(path==='/_access/login'||path==='/_access/logout'){
    if(req.method!=='POST'||url.search)return new Response('Method not allowed.',{status:405,headers:{...headers,Allow:'POST'}});
    if(!sameOrigin(req,url))return new Response('Same-origin request required.',{status:403,headers});
    if(path==='/_access/login'&&!permit(req))return page('Too many attempts. Please wait five minutes and try again.',429,{'Retry-After':'300'});
    const parsed=await readForm(req);if(!parsed.form)return page('Unable to process request. Try again.',parsed.status);
    const form=parsed.form;
    if(path==='/_access/logout'){
     if([...form.keys()].length!==1||form.get('confirm')!=='1')return new Response('Invalid request.',{status:400,headers});
     // Local browser sign-out; the shared code may be rotated to revoke all outstanding bearer cookies.
     return redirect([clearCookie(COOKIE),clearCookie('__Host-demo_store_session')]);
    }
    const username=form.get('username')||'',candidate=form.get('code')||'';
    if([...form.keys()].length!==2||form.getAll('username').length!==1||form.getAll('code').length!==1||username.length>32||candidate.length>128)return page('Unable to sign in. Check your tester credentials.',401);
    if(!await equal('tester:'+access,username+':'+candidate))return page('Unable to sign in. Check your tester credentials.',401);
    return redirect([await createCookie(access,url.origin,now),clearCookie('__Host-demo_store_session')]);
   }
   const identity=await valid(req,access,now);if(identity)return identity;
   if((req.method==='GET'||req.method==='HEAD')&&!url.search&&(path==='/'||path==='/index.html'||path==='/_access')){
    const response=page();return req.method==='HEAD'?new Response(null,{status:response.status,headers:response.headers}):response;
   }
   return reject();
  }
 };
}
