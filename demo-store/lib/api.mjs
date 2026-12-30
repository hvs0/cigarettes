// Same-origin server boundary, shared by local SQLite and Cloudflare/Supabase.
import {validateAction,error} from './catalog.mjs';
const ttl=86400;
const json=(value,status=200,extra={})=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',...extra}});
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
function sessionToken(req,COOKIE){const matches=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));if(matches.length===1){const token=matches[0].slice(COOKIE.length+1);if(/^[a-f0-9]{64}$/.test(token))return token;}return null;}
async function readJson(req){const type=req.headers.get('content-type')||'';if(!/^application\/json(?:;|$)/i.test(type))throw error(415,'Use JSON.');const length=Number(req.headers.get('content-length'));if(length>2048)throw error(413,'Payload too large.');const reader=req.body?.getReader();if(!reader)throw error(400,'Payload required.');let total=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>2048){await reader.cancel();throw error(413,'Payload too large.');}parts.push(value);}}finally{reader.releaseLock();}const all=new Uint8Array(total);let offset=0;for(const part of parts){all.set(part,offset);offset+=part.length;}try{return JSON.parse(new TextDecoder().decode(all));}catch{throw error(400,'Invalid JSON.');}}
export function createApi({dispatch,secure=true,hostedSessionToken=null}){
 if(hostedSessionToken!==null&&(!secure||typeof hostedSessionToken!=='string'||!/^[a-f0-9]{64}$/.test(hostedSessionToken)))throw Error('Invalid hosted session binding');
 const COOKIE=secure?'__Host-demo_store_session':'demo_store_session';
 return async req=>{try{
  const url=new URL(req.url),routes={'/api/state':['GET','state'],'/api/cart':['POST','cart'],'/api/orders':['POST','order'],'/api/tracking/advance':['POST','advance']},route=routes[url.pathname];
  if(!route||url.search||req.method!==route[0])return json({error:'Unsupported demo route.'},404);
  if(req.method==='POST'&&(req.headers.get('origin')!==url.origin||req.headers.get('x-demo-action')!=='1'))return json({error:'Same-origin request required.'},403);
  const payload=validateAction(route[1],req.method==='POST'?await readJson(req):{});
  let token=sessionToken(req,COOKIE);
  // Hosted identity comes only from the already authenticated access nonce.
  // Ignore stale or replayed demo cookies on GET; reject them on mutation.
  if(hostedSessionToken!==null&&token!==hostedSessionToken)token=null;
  const fresh=!token;if(!token){if(req.method!=='GET')return json({error:'Load the demo first.'},401);token=hostedSessionToken??random();}
  const key=await hash(token);const answer=await dispatch(route[1],key,payload);
  const cookie=fresh?{ 'Set-Cookie': COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+ttl+(secure?'; Secure':'') }:{};
  return json(answer,200,cookie);
 }catch(e){const status=[400,401,403,404,409,413,415,429].includes(e?.status)?e.status:503;return json({error:status===503?'Demo temporarily unavailable. No real purchase was made.':e.message},status);}};
}
