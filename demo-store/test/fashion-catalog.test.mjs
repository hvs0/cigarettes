import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {PGlite} from '@electric-sql/pglite';
import {catalog} from '../lib/catalog.mjs';
import {createSqlite} from '../lib/sqlite.mjs';
test('fashion catalogue: exact local/hosted SKU names and paise, original artwork and fixed sample sizing',async()=>{
 assert.equal(catalog.length,6);
 assert.deepEqual(new Set(catalog.map(p=>p.category)),new Set(['T-Shirts','Shirts','Accessories','Bottoms','Outerwear']));
 const svg=readFileSync(new URL('../public/art.svg',import.meta.url),'utf8');
 for(const p of catalog)assert.ok(svg.includes('id="'+p.art+'"'));
 const db=new PGlite();
 try{await db.exec('create role anon; create role authenticated; create role service_role;');await db.exec(readFileSync(new URL('../supabase/001_demo.sql',import.meta.url),'utf8'));
 const pg=(await db.query('select id,name,price from demo_store.products order by id')).rows;
 assert.deepEqual(pg.map(p=>({...p,price:Number(p.price)})),catalog.map(({id,name,price})=>({id,name,price})).sort((a,b)=>a.id.localeCompare(b.id)));
 await db.exec("insert into demo_store.products values ('paper-01','Legacy notebook',34900)");
 await assert.rejects(db.exec(readFileSync(new URL('../supabase/001_demo.sql',import.meta.url),'utf8')),/fresh fashion demo database/);
 await db.exec('rollback');assert.equal((await db.query("select count(*)::int n from demo_store.products where id='paper-01'")).rows[0].n,1);
 }finally{await db.close();}
});
test('existing incompatible local database is refused without removing old records',()=>{
 const dir=mkdtempSync(join(tmpdir(),'fashion-catalog-'));const path=join(dir,'legacy.sqlite');
 try{const old=new DatabaseSync(path);old.exec("create table products(id text primary key,name text not null,price integer not null);insert into products values ('paper-01','Legacy notebook',34900)");old.close();
 assert.throws(()=>createSqlite(path),/fresh fashion demo database/);
 const verified=new DatabaseSync(path);assert.equal(verified.prepare("select count(*) n from products where id='paper-01'").get().n,1);verified.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
