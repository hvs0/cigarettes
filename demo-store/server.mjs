import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createApi} from './lib/api.mjs';
import {createSqlite} from './lib/sqlite.mjs';
const dir=fileURLToPath(new URL('./public/',import.meta.url)),db=createSqlite(process.env.DEMO_DB||'fashion-demo.sqlite'),api=createApi({dispatch:db.dispatch,secure:false});
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const allowed=new Set(['/','/index.html','/style.css','/app.mjs','/art.svg','/manifest.webmanifest','/icon.svg','/icon-maskable.svg','/icon-192.png','/icon-512.png','/sw.mjs']);
const headers={'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'};
const port=Number(process.env.PORT||8787),host='127.0.0.1';
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://'+host+':'+port);if(url.pathname.startsWith('/api/')){const request=new Request(url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})});const out=await api(request);res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));return;}
 if(!allowed.has(url.pathname)||req.method!=='GET'){res.writeHead(404,headers);return res.end('Not found');}const p=url.pathname==='/'?'/index.html':url.pathname;const data=await readFile(join(dir,p.slice(1)));res.writeHead(200,{...headers,'Content-Type':mime[p.slice(p.lastIndexOf('.'))]||'text/plain'});res.end(data);
 }catch{res.writeHead(503,headers);res.end('Demo unavailable');}});
server.listen(port,host,()=>console.log('Local portfolio demo: http://'+host+':'+port));process.on('SIGTERM',()=>server.close(()=>db.close()));
