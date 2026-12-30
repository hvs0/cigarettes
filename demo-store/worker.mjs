// Hosted adapter. No external payment, fulfillment, customer account or tracking provider.
import {createApi} from './lib/api.mjs';
import {error,catalog} from './lib/catalog.mjs';
import {createAccessGate} from './lib/access.mjs';
const staticHeaders={'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'",'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const gateHeaders={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const unavailable=(authorized=false)=>new Response('{"error":"Private demo backend not configured."}',{status:503,headers:{...gateHeaders,'Content-Type':'application/json',...(authorized?{'X-Studio-Access':'tester'}:{})}});
// Format checks are local guardrails only; the isolated project authenticates the key.
// Modern opaque keys are not JWTs and must never enter the Authorization header.
function decodeJwtPart(part){if(!/^[A-Za-z0-9_-]+$/.test(part)||part.length%4===1)throw Error('Invalid key');const base64=part.replace(/-/g,'+').replace(/_/g,'/');const raw=atob(base64);if(btoa(raw).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')!==part)throw Error('Invalid key');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0))));}
function serverKeyHeaders(secret){
 if(typeof secret!=='string'||secret.length<40||secret.length>4096||/\s/.test(secret))return null;
 if(/^sb_secret_[A-Za-z0-9_-]{30,246}$/.test(secret))return {apikey:secret};
 const parts=secret.split('.');if(parts.length!==3||!/^[A-Za-z0-9_-]+$/.test(parts[0])||!/^[-_A-Za-z0-9]{43}$/.test(parts[2]))return null;
 try{const header=decodeJwtPart(parts[0]),payload=decodeJwtPart(parts[1]);if(!header||Array.isArray(header)||header.alg!=='HS256'||(header.typ!==undefined&&header.typ!=='JWT')||!payload||Array.isArray(payload)||payload.iss!=='supabase'||payload.role!=='service_role')return null;const sig=atob(parts[2].replace(/-/g,'+').replace(/_/g,'/'));if(sig.length!==32||btoa(sig).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')!==parts[2])return null;return {apikey:secret,Authorization:'Bearer '+secret};}catch{return null;}
}
// The Dashboard may show the project origin or its Data REST API base. Accept only those exact spellings.
// Keep the RPC target fixed and never canonicalize arbitrary URL components, paths or credentials.
function supabaseOrigin(value){if(typeof value!=='string')return null;const match=/^(https:\/\/[a-z0-9-]+\.supabase\.co)(?:\/|\/rest\/v1\/?)?$/.exec(value);return match&&match[0]===value?match[1]:null;}
export function createHosted(fetcher=fetch,options={}){const gate=createAccessGate(options);return {async fetch(req,env){
 const url=new URL(req.url);if(url.protocol!=='https:')return new Response('HTTPS required.',{status:403,headers:gateHeaders});
 const access=env.DEMO_ACCESS_CODE;if(typeof access!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(access))return unavailable();
 // Authenticate every hosted route BEFORE assets or database calls. No unauthenticated demo sessions can be allocated.
 const gateResult=await gate.check(req,access);if(gateResult instanceof Response)return gateResult;
 if(!url.pathname.startsWith('/api/')){if(typeof env.ASSETS?.fetch!=='function')return unavailable();if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed.',{status:405,headers:gateHeaders});const clean=new Headers(req.headers);clean.delete('authorization');clean.delete('cookie');const response=await env.ASSETS.fetch(new Request(req,{headers:clean})),h=new Headers(response.headers);for(const [k,v] of Object.entries(staticHeaders))h.set(k,v);if(url.pathname==='/'||url.pathname==='/index.html')h.set('Referrer-Policy','strict-origin');return new Response(response.body,{status:response.status,headers:h});}
 const remote=supabaseOrigin(env.SUPABASE_URL),keyHeaders=serverKeyHeaders(env.SUPABASE_SERVER_KEY);if(!remote||!keyHeaders)return unavailable(true);
 const dispatch=async(action,key,payload)=>{const reply=await fetcher(remote+'/rest/v1/rpc/demo_dispatch',{method:'POST',redirect:'error',headers:{...keyHeaders,'Content-Type':'application/json'},body:JSON.stringify({p_action:action,p_session:key,p_payload:payload}),signal:AbortSignal.timeout(7000)});if(!reply.ok){const detail=await reply.json().catch(()=>({}));const expected={D400:400,D401:401,D404:404,D409:409,D429:429};const code=expected[detail?.message];if(code)throw error(code,{400:'Invalid demo action.',401:'Demo session expired. Reload.',404:'Demo order not found.',409:'Your demo bag is empty.',429:'Demo limit reached.'}[code]);throw error(503,'Demo backend unavailable.');}const result=await reply.json();if(!result||!Array.isArray(result.cart)||!Array.isArray(result.orders))throw error(503,'Demo backend invalid.');return {...result,products:catalog};};
 const response=await createApi({dispatch,secure:true,hostedSessionToken:gateResult.sessionToken})(req);const h=new Headers(response.headers);h.set('X-Studio-Access','tester');return new Response(response.body,{status:response.status,headers:h});
}};}
export default createHosted();
