// Hosted adapter. No external payment, fulfillment, customer account or tracking provider.
import {createApi} from './lib/api.mjs';
import {error,catalog} from './lib/catalog.mjs';
const staticHeaders={'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'",'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const gateHeaders={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const unavailable=()=>new Response('{"error":"Private demo backend not configured."}',{status:503,headers:{...gateHeaders,'Content-Type':'application/json'}});
const denied=()=>new Response('Private tester access required.',{status:401,headers:{...gateHeaders,'WWW-Authenticate':'Basic realm="Studio Store private demo", charset="UTF-8"','Content-Type':'text/plain; charset=utf-8'}});
async function authorized(req,code){const header=req.headers.get('authorization')||'';if(header.length>256||!/^Basic [A-Za-z0-9+/]+={0,2}$/i.test(header))return false;let candidate;try{candidate=atob(header.slice(6));}catch{return false;}const bytes=new TextEncoder(),a=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.encode(candidate))),b=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.encode('tester:'+code)));let different=0;for(let i=0;i<a.length;i++)different|=a[i]^b[i];return different===0;}
// Format checks are local guardrails only; the isolated project authenticates the key.
// Modern opaque keys are not JWTs and must never enter the Authorization header.
function decodeJwtPart(part){if(!/^[A-Za-z0-9_-]+$/.test(part)||part.length%4===1)throw Error('Invalid key');const base64=part.replace(/-/g,'+').replace(/_/g,'/');const raw=atob(base64);if(btoa(raw).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')!==part)throw Error('Invalid key');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0))));}
function serverKeyHeaders(secret){
 if(typeof secret!=='string'||secret.length<40||secret.length>4096||/\s/.test(secret))return null;
 if(/^sb_secret_[A-Za-z0-9_-]{30,246}$/.test(secret))return {apikey:secret};
 const parts=secret.split('.');if(parts.length!==3||!/^[A-Za-z0-9_-]+$/.test(parts[0])||!/^[-_A-Za-z0-9]{43}$/.test(parts[2]))return null;
 try{const header=decodeJwtPart(parts[0]),payload=decodeJwtPart(parts[1]);if(!header||Array.isArray(header)||header.alg!=='HS256'||(header.typ!==undefined&&header.typ!=='JWT')||!payload||Array.isArray(payload)||payload.iss!=='supabase'||payload.role!=='service_role')return null;const sig=atob(parts[2].replace(/-/g,'+').replace(/_/g,'/'));if(sig.length!==32||btoa(sig).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')!==parts[2])return null;return {apikey:secret,Authorization:'Bearer '+secret};}catch{return null;}
}
export function createHosted(fetcher=fetch){return {async fetch(req,env){
 const url=new URL(req.url);if(url.protocol!=='https:')return new Response('HTTPS required.',{status:403,headers:gateHeaders});
 const access=env.DEMO_ACCESS_CODE;if(typeof access!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(access))return unavailable();
 // Authenticate every hosted route BEFORE assets or database calls. No unauthenticated demo sessions can be allocated.
 if(!await authorized(req,access))return denied();
 if(!url.pathname.startsWith('/api/')){if(typeof env.ASSETS?.fetch!=='function')return unavailable();if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed.',{status:405,headers:gateHeaders});const clean=new Headers(req.headers);clean.delete('authorization');clean.delete('cookie');const response=await env.ASSETS.fetch(new Request(req,{headers:clean})),h=new Headers(response.headers);for(const [k,v] of Object.entries(staticHeaders))h.set(k,v);return new Response(response.body,{status:response.status,headers:h});}
 const remote=env.SUPABASE_URL,keyHeaders=serverKeyHeaders(env.SUPABASE_SERVER_KEY);if(typeof remote!=='string'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(remote)||!keyHeaders)return unavailable();
 const dispatch=async(action,key,payload)=>{const reply=await fetcher(remote+'/rest/v1/rpc/demo_dispatch',{method:'POST',redirect:'error',headers:{...keyHeaders,'Content-Type':'application/json'},body:JSON.stringify({p_action:action,p_session:key,p_payload:payload}),signal:AbortSignal.timeout(7000)});if(!reply.ok){const detail=await reply.json().catch(()=>({}));const expected={D400:400,D401:401,D404:404,D409:409,D429:429};const code=expected[detail?.message];if(code)throw error(code,{400:'Invalid demo action.',401:'Demo session expired. Reload.',404:'Demo order not found.',409:'Your demo bag is empty.',429:'Demo limit reached.'}[code]);throw error(503,'Demo backend unavailable.');}const result=await reply.json();if(!result||!Array.isArray(result.cart)||!Array.isArray(result.orders))throw error(503,'Demo backend invalid.');return {...result,products:catalog};};
 return createApi({dispatch,secure:true})(req);
}};}
export default createHosted();
