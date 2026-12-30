-- Isolated portfolio demonstration. No personal data, real products, payment or shipping addresses.
begin;
create schema if not exists demo_store;
revoke all on schema demo_store from public, anon, authenticated;
create table if not exists demo_store.sessions (session_key text primary key check(session_key ~ '^[a-f0-9]{64}$'), expires_at timestamptz not null);
create table if not exists demo_store.products(id text primary key, name text not null, price bigint not null check(price between 0 and 1000000));
-- One expected catalogue drives seed and both startup/runtime consistency guards.
create or replace view demo_store.expected_catalog as
select v.id,v.name,v.price::bigint as price from (values ('tee-01','Essential Cotton Tee',34900),('shirt-01','Floral Resort Shirt',54900),('tote-01','Everyday Canvas Tote',69900),('denim-01','Straight-Leg Denim',89900),('cap-01','Weekend Cap',44900),('jacket-01','Studio Layer Jacket',129900)) v(id,name,price);
lock table demo_store.products in share row exclusive mode;
do $$begin
 if exists(select 1 from demo_store.products p left join demo_store.expected_catalog e using(id) where e.id is null or p.name is distinct from e.name or p.price is distinct from e.price) then raise exception 'Use a fresh fashion demo database; existing catalogue preserved'; end if;
end$$;
insert into demo_store.products(id,name,price) select id,name,price from demo_store.expected_catalog on conflict(id) do nothing;
create table if not exists demo_store.carts(session_key text not null references demo_store.sessions on delete cascade, product_id text not null references demo_store.products, quantity integer not null check(quantity between 1 and 10),primary key(session_key,product_id));
create table if not exists demo_store.orders(id uuid primary key default gen_random_uuid(),session_key text not null references demo_store.sessions on delete cascade, request_id text not null check(request_id ~ '^[a-zA-Z0-9_-]{16,80}$'),status integer not null check(status between 0 and 3),total bigint not null check(total>=0),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(session_key,request_id));
create table if not exists demo_store.order_items(order_id uuid not null references demo_store.orders on delete cascade,product_id text not null references demo_store.products,name text not null,price bigint not null,quantity integer not null check(quantity between 1 and 10),primary key(order_id,product_id));
alter table demo_store.sessions enable row level security;
alter table demo_store.products enable row level security;
alter table demo_store.carts enable row level security;
alter table demo_store.orders enable row level security;
alter table demo_store.order_items enable row level security;
revoke all on all tables in schema demo_store from public,anon,authenticated,service_role;
-- Only the Worker server role may call this one fixed RPC. It never receives client-supplied prices, identity or address.
create or replace function public.demo_dispatch(p_action text,p_session text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_quantity integer; v_product text; v_order uuid; v_total bigint; v_status integer; v_prior uuid;
begin
  if p_session is null or p_session !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('state','cart','order','advance') or jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'D400'; end if;
  -- The same static catalogue must match the authoritative order prices exactly.
  -- Hold a shared lock through the request so an owner edit cannot race checkout.
  lock table demo_store.products in share mode;
  if exists(select 1 from demo_store.products p full join demo_store.expected_catalog e using(id) where p.id is null or e.id is null or p.name is distinct from e.name or p.price is distinct from e.price) then raise exception 'D503'; end if;
  -- Bound concurrent session creation and lock this session before any cart/order mutation.
  if not exists(select 1 from demo_store.sessions where session_key=p_session and expires_at>now()) then
    if p_action<>'state' then raise exception 'D401'; end if;
    perform pg_catalog.pg_advisory_xact_lock(60983211);
    delete from demo_store.sessions where expires_at<=now();
    if (select count(*) from demo_store.sessions)>=5000 then raise exception 'D429'; end if;
    insert into demo_store.sessions values(p_session,now()+interval '1 day') on conflict(session_key) do nothing;
  end if;
  perform 1 from demo_store.sessions where session_key=p_session and expires_at>now() for update;
  if not found then raise exception 'D401'; end if;
  if p_action='state' then
    if p_payload<>'{}'::jsonb then raise exception 'D400'; end if;
  elsif p_action='cart' then
    if not (p_payload ?& array['productId','quantity']) or (select count(*) from jsonb_object_keys(p_payload))<>2 or jsonb_typeof(p_payload->'quantity')<>'number' or (p_payload->>'quantity') !~ '^(0|[1-9]|10)$' then raise exception 'D400'; end if;
    v_product:=p_payload->>'productId';v_quantity:=(p_payload->>'quantity')::integer;
    if v_product is null or v_product not in ('tee-01','shirt-01','tote-01','denim-01','cap-01','jacket-01') then raise exception 'D400'; end if;
    if v_quantity=0 then delete from demo_store.carts where session_key=p_session and product_id=v_product;
    else insert into demo_store.carts values(p_session,v_product,v_quantity) on conflict(session_key,product_id) do update set quantity=excluded.quantity; end if;
  elsif p_action='order' then
    if not (p_payload ? 'requestId') or (select count(*) from jsonb_object_keys(p_payload))<>1 or coalesce(p_payload->>'requestId','') !~ '^[a-zA-Z0-9_-]{16,80}$' then raise exception 'D400'; end if;
    select id into v_prior from demo_store.orders where session_key=p_session and request_id=p_payload->>'requestId';
    if v_prior is null then
      if (select count(*) from demo_store.orders where session_key=p_session)>=20 then raise exception 'D429'; end if;
      select sum(c.quantity*p.price) into v_total from demo_store.carts c join demo_store.products p on p.id=c.product_id where c.session_key=p_session;
      if v_total is null then raise exception 'D409'; end if;
      insert into demo_store.orders(session_key,request_id,status,total) values(p_session,p_payload->>'requestId',0,v_total) returning id into v_order;
      insert into demo_store.order_items select v_order,p.id,p.name,p.price,c.quantity from demo_store.carts c join demo_store.products p on p.id=c.product_id where c.session_key=p_session;
      delete from demo_store.carts where session_key=p_session;
    end if;
  elsif p_action='advance' then
    if not (p_payload ? 'orderId') or (select count(*) from jsonb_object_keys(p_payload))<>1 or coalesce(p_payload->>'orderId','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'D400'; end if;
    v_order:=(p_payload->>'orderId')::uuid;
    select status into v_status from demo_store.orders where id=v_order and session_key=p_session;
    if not found then raise exception 'D404'; end if;
    if v_status<3 then update demo_store.orders set status=status+1,updated_at=now() where id=v_order and session_key=p_session; end if;
  end if;
  return jsonb_build_object(
   'cart',coalesce((select jsonb_agg(jsonb_build_object('productId',product_id,'quantity',quantity) order by product_id) from demo_store.carts where session_key=p_session),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'status',(array['confirmed','packed','in_transit','delivered'])[o.status+1],'total',o.total,'created',floor(extract(epoch from o.created_at)*1000),'updated',floor(extract(epoch from o.updated_at)*1000),'items',coalesce((select jsonb_agg(jsonb_build_object('productId',i.product_id,'name',i.name,'price',i.price,'quantity',i.quantity) order by i.product_id) from demo_store.order_items i where i.order_id=o.id),'[]'::jsonb)) order by o.created_at desc,o.id desc) from demo_store.orders o where o.session_key=p_session),'[]'::jsonb)
  );
end $$;
revoke all on function public.demo_dispatch(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.demo_dispatch(text,text,jsonb) to service_role;
commit;
