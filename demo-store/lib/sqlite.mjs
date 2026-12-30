import {DatabaseSync} from 'node:sqlite';
import {catalog,statuses,error} from './catalog.mjs';
import {randomUUID} from 'node:crypto';
export function createSqlite(path=':memory:',{now=()=>Date.now()}={}){
 const db=new DatabaseSync(path);db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,name TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>=0));
 CREATE TABLE IF NOT EXISTS carts(session TEXT REFERENCES sessions(key) ON DELETE CASCADE,product TEXT REFERENCES products(id),quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 10),PRIMARY KEY(session,product));
 CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,session TEXT REFERENCES sessions(key) ON DELETE CASCADE,request TEXT NOT NULL,status INTEGER NOT NULL CHECK(status BETWEEN 0 AND 3),total INTEGER NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,UNIQUE(session,request));
 CREATE TABLE IF NOT EXISTS items(order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,product TEXT REFERENCES products(id),name TEXT NOT NULL,price INTEGER NOT NULL,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 10),PRIMARY KEY(order_id,product));`);
 const q=(sql,...args)=>db.prepare(sql).all(...args),one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const catalogMatches=(complete=false)=>{const rows=q('SELECT id,name,price FROM products');return (!complete||rows.length===catalog.length)&&rows.every(x=>catalog.some(p=>p.id===x.id&&p.name===x.name&&p.price===x.price));};
 try{db.exec('BEGIN IMMEDIATE');
  if(!catalogMatches())throw Error('Use a fresh fashion demo database; existing catalogue preserved.');
  for(const p of catalog)run('INSERT OR IGNORE INTO products VALUES(?,?,?)',p.id,p.name,p.price);
  if(!catalogMatches(true))throw Error('Fashion catalogue seed mismatch.');
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');db.close();throw e;}
 const snapshot=key=>({products:catalog,cart:q('SELECT product productId,quantity FROM carts WHERE session=? ORDER BY product',key),orders:q('SELECT id,status,total,created,updated FROM orders WHERE session=? ORDER BY created DESC,id DESC',key).map(x=>({...x,status:statuses[x.status],items:q('SELECT product productId,name,price,quantity FROM items WHERE order_id=? ORDER BY product',x.id)}))});
 function dispatch(action,key,payload){
  const timestamp=now();db.exec('BEGIN IMMEDIATE');
  try{
   if(!catalogMatches(true))throw error(503,'Demo catalogue unavailable.');
   run('DELETE FROM sessions WHERE expires<=?',timestamp);
   const existing=one('SELECT key FROM sessions WHERE key=?',key);if(!existing){if(action!=='state')throw error(401,'Demo session expired. Reload.');if(one('SELECT count(*) n FROM sessions').n>=5000)throw error(429,'Demo capacity reached.');run('INSERT INTO sessions VALUES(?,?)',key,timestamp+86400000);}
   if(action==='cart'){if(payload.quantity===0)run('DELETE FROM carts WHERE session=? AND product=?',key,payload.productId);else run('INSERT INTO carts VALUES(?,?,?) ON CONFLICT(session,product) DO UPDATE SET quantity=excluded.quantity',key,payload.productId,payload.quantity);}
   if(action==='order'){
    const prior=one('SELECT id FROM orders WHERE session=? AND request=?',key,payload.requestId);if(!prior){const rows=q('SELECT p.id,p.name,p.price,c.quantity FROM carts c JOIN products p ON p.id=c.product WHERE c.session=?',key);if(!rows.length)throw error(409,'Your demo bag is empty.');if(one('SELECT count(*) n FROM orders WHERE session=?',key).n>=20)throw error(429,'Demo order limit reached.');const id=randomUUID(),total=rows.reduce((sum,x)=>sum+x.price*x.quantity,0);run('INSERT INTO orders VALUES(?,?,?,?,?,?,?)',id,key,payload.requestId,0,total,timestamp,timestamp);for(const x of rows)run('INSERT INTO items VALUES(?,?,?,?,?)',id,x.id,x.name,x.price,x.quantity);run('DELETE FROM carts WHERE session=?',key);}
   }
   if(action==='advance'){const o=one('SELECT status FROM orders WHERE id=? AND session=?',payload.orderId,key);if(!o)throw error(404,'Demo order not found.');if(o.status<3)run('UPDATE orders SET status=status+1,updated=? WHERE id=? AND session=?',timestamp,payload.orderId,key);}
   const response=snapshot(key);db.exec('COMMIT');return response;
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 return {dispatch,close:()=>db.close()};
}
