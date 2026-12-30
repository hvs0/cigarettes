-- Run in an isolated/local PostgreSQL/Supabase test database after 001_demo.sql. Roll back all fixtures.
begin;
do $$begin
 if has_schema_privilege('anon','demo_store','USAGE') or has_schema_privilege('authenticated','demo_store','USAGE') then raise exception 'Direct schema access'; end if;
 if has_function_privilege('anon','public.demo_dispatch(text,text,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.demo_dispatch(text,text,jsonb)','EXECUTE') then raise exception 'Unexpected RPC access'; end if;
 if not has_function_privilege('service_role','public.demo_dispatch(text,text,jsonb)','EXECUTE') then raise exception 'Service access absent'; end if;
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='demo_store' and c.relkind='r' and not c.relrowsecurity) then raise exception 'RLS missing';end if;
end$$;
set local role service_role;
do $$declare a text:=repeat('a',64);b text:=repeat('b',64);x jsonb;y jsonb;order_id text;begin
 perform public.demo_dispatch('state',a,'{}');perform public.demo_dispatch('state',b,'{}');
 perform public.demo_dispatch('cart',a,'{"productId":"paper-01","quantity":2}');
 y:=public.demo_dispatch('state',b,'{}');if jsonb_array_length(y->'cart')<>0 then raise exception 'Cross-session cart';end if;
 x:=public.demo_dispatch('order',a,'{"requestId":"test-order-000001"}');if x->'orders'->0->>'total'<>'69800' or jsonb_array_length(x->'cart')<>0 then raise exception 'Incorrect order';end if;
 order_id:=x->'orders'->0->>'id';
 x:=public.demo_dispatch('order',a,'{"requestId":"test-order-000001"}');if jsonb_array_length(x->'orders')<>1 then raise exception 'Non-idempotent';end if;
 begin perform public.demo_dispatch('advance',b,jsonb_build_object('orderId',order_id));raise exception 'Cross-session mutation accepted';exception when others then if sqlerrm<>'D404' then raise;end if;end;
 x:=public.demo_dispatch('advance',a,jsonb_build_object('orderId',order_id));if x->'orders'->0->>'status'<>'packed' then raise exception 'Wrong status';end if;
 y:=public.demo_dispatch('state',b,'{}');if jsonb_array_length(y->'orders')<>0 then raise exception 'Cross-session order';end if;
end$$;
rollback;
