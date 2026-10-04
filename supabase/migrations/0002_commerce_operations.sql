-- Run after 0001. Only the server service role may execute these mutations.
alter table public.products add column metadata jsonb not null default '{}';
alter table public.variants add constraint one_variant_per_product unique(product_id);
alter table public.orders alter column idempotency_key type text using idempotency_key::text;
alter table public.orders add column fingerprint text not null default '';
alter table public.orders add column tracking_hash text unique;
alter table public.orders add column carrier text not null default '';
alter table public.orders add column tracking_number text not null default '';
create table public.store_settings(id integer primary key check(id=1),value jsonb not null);
insert into public.store_settings values(1,'{"shippingFee":25000,"freeShippingThreshold":300000,"checkoutEnabled":false,"supportEmail":"","supportPhone":"","deliveryEstimate":"","returnsPolicy":"","privacyPolicy":"","termsPolicy":""}');
create table public.audit_events(id uuid primary key default gen_random_uuid(),actor uuid references auth.users(id),action text not null,entity_id text,created_at timestamptz not null default now());
create table public.notification_jobs(id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders(id),event text not null,status text not null default 'pending' check(status in ('pending','processing','sent','failed')),attempts integer not null default 0,locked_until timestamptz,created_at timestamptz not null default now(),unique(order_id,event));
create table public.request_limits(key text primary key,count integer not null,expires_at timestamptz not null);
alter table public.store_settings enable row level security;
alter table public.audit_events enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.request_limits enable row level security;
revoke all on public.store_settings,public.audit_events,public.notification_jobs,public.request_limits from anon,authenticated;
grant all on public.store_settings,public.audit_events,public.notification_jobs,public.request_limits to service_role;

create function public.consume_rate_limit(p_key text,p_limit integer) returns boolean language plpgsql set search_path='' as $$
declare n integer;
begin
 delete from public.request_limits where expires_at<now();
 insert into public.request_limits(key,count,expires_at) values(p_key,1,now()+interval '10 minutes') on conflict(key) do update set count=public.request_limits.count+1 returning count into n;
 return n<=p_limit;
end;$$;

create function public.place_cod_order(p_customer jsonb,p_lines jsonb,p_key text,p_fingerprint text,p_tracking_hash text,p_expected_total bigint) returns jsonb language plpgsql set search_path='' as $$
declare existing public.orders; config jsonb; line jsonb; v record; qty integer; subtotal bigint:=0; delivery_fee bigint; total bigint; order_id uuid:=gen_random_uuid(); ref text; snapshot jsonb:='[]';
begin
 if p_key is null or p_key !~ '^[a-zA-Z0-9-]{16,80}$' then raise exception 'Invalid checkout identifier.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key,0));
 select * into existing from public.orders where idempotency_key=p_key;
 if found then
  if existing.fingerprint<>p_fingerprint then raise exception 'Your checkout changed. Please start a new checkout.';end if;
  return jsonb_build_object('reference',existing.reference,'total',existing.total_minor);
 end if;
 select value into config from public.store_settings where id=1 for share;
 if not coalesce((config->>'checkoutEnabled')::boolean,false) then raise exception 'Ordering will open soon.';end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 30 then raise exception 'Please check your bag.';end if;
 if (select count(*)<>count(distinct e->>'productId') from jsonb_array_elements(p_lines) e) then raise exception 'Duplicate product in bag.';end if;
 if coalesce(length(p_customer->>'name'),0) not between 2 and 80 or coalesce(length(p_customer->>'address'),0) not between 8 and 300 or coalesce(length(p_customer->>'city'),0) not between 2 and 80 then raise exception 'Check your delivery details.';end if;
 for line in select value from jsonb_array_elements(p_lines) order by value->>'productId' loop
  if coalesce(line->>'quantity','') !~ '^[0-9]+$' then raise exception 'Choose a valid quantity.';end if;
  qty:=(line->>'quantity')::integer;if qty not between 1 and 10 then raise exception 'Choose between 1 and 10 of each product.';end if;
  select va.*,p.name,p.published,p.metadata into v from public.variants va join public.products p on p.id=va.product_id where va.id=(line->>'productId')::uuid for update of va,p;
  if not found or not v.published or not coalesce((v.metadata->>'approved')::boolean,false) then raise exception 'A product in your bag is not available for purchase.';end if;
  if v.stock<qty then raise exception 'Stock changed. Please refresh your bag.';end if;
  subtotal:=subtotal+v.price_minor*qty;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant',v.id,'name',v.name,'qty',qty,'price',v.price_minor));
  update public.variants set stock=stock-qty where id=v.id;
 end loop;
 delivery_fee:=coalesce((config->>'shippingFee')::bigint,25000);
 if coalesce((config->>'freeShippingThreshold')::bigint,0)>0 and subtotal>=(config->>'freeShippingThreshold')::bigint then delivery_fee:=0;end if;
 total:=subtotal+delivery_fee;if p_expected_total is null or p_expected_total<>total then raise exception 'Prices or delivery charges changed. Review your updated total.';end if;ref:='SC-'||upper(replace(order_id::text,'-',''));
 insert into public.orders(id,reference,idempotency_key,fingerprint,tracking_hash,payment_method,subtotal_minor,shipping_minor,total_minor,delivery) values(order_id,ref,p_key,p_fingerprint,p_tracking_hash,'cod',subtotal,delivery_fee,total,p_customer);
 for line in select value from jsonb_array_elements(snapshot) loop
  insert into public.order_items(order_id,variant_id,product_name,quantity,unit_price_minor) values(order_id,(line->>'variant')::uuid,line->>'name',(line->>'qty')::integer,(line->>'price')::bigint);
 end loop;
 insert into public.notification_jobs(order_id,event) values(order_id,'confirmation');
 return jsonb_build_object('reference',ref,'total',total);
end;$$;

create function public.change_order_status(p_id uuid,p_status text,p_carrier text,p_tracking text,p_actor uuid) returns void language plpgsql set search_path='' as $$
declare o public.orders;item record;
begin
 select * into o from public.orders where id=p_id for update;
 if not found then raise exception 'Order not found.';end if;
 if o.status=p_status then return;end if;
 if not ((o.status='new' and p_status in ('confirmed','cancelled')) or (o.status='confirmed' and p_status in ('dispatched','cancelled')) or (o.status='dispatched' and p_status='delivered')) then raise exception 'That order status change is not available.';end if;
 if p_status='dispatched' and (length(trim(p_carrier))=0 or length(trim(p_tracking))=0) then raise exception 'Enter a courier and tracking number before dispatch.';end if;
 if p_status='cancelled' then
  for item in select variant_id,quantity from public.order_items where order_id=p_id order by variant_id loop
   update public.variants set stock=stock+item.quantity where id=item.variant_id;
  end loop;
 end if;
 update public.orders set status=p_status,carrier=case when p_status='dispatched' then p_carrier else carrier end,tracking_number=case when p_status='dispatched' then p_tracking else tracking_number end where id=p_id;
 insert into public.audit_events(actor,action,entity_id) values(p_actor,'order.'||p_status,p_id::text);
 insert into public.notification_jobs(order_id,event) values(p_id,p_status) on conflict do nothing;
end;$$;

create function public.save_product(p_product jsonb,p_actor uuid) returns void language plpgsql set search_path='' as $$
declare v_product_id uuid;v_category_id uuid;variant_id uuid:=(p_product->>'id')::uuid;
begin
 select id into v_category_id from public.categories where name=p_product->>'category';if v_category_id is null then raise exception 'Unknown category.';end if;
 select v.product_id into v_product_id from public.variants v where v.id=variant_id for update;
 if v_product_id is null then v_product_id:=gen_random_uuid();insert into public.products(id,category_id,slug,name) values(v_product_id,v_category_id,p_product->>'slug',p_product->>'name');end if;
 update public.products set category_id=v_category_id,slug=p_product->>'slug',name=p_product->>'name',description=p_product->>'description',ingredients=p_product->>'ingredients',usage=p_product->>'directions',published=coalesce((p_product->>'published')::boolean,false),metadata=p_product-ARRAY['id','price','stock','name','slug','description','ingredients','directions','published'] where id=v_product_id;
 insert into public.variants(id,product_id,sku,label,price_minor,stock) values(variant_id,v_product_id,variant_id::text,p_product->>'size',(p_product->>'price')::bigint,(p_product->>'stock')::integer) on conflict(id) do update set label=excluded.label,price_minor=excluded.price_minor,stock=excluded.stock;
 insert into public.audit_events(actor,action,entity_id) values(p_actor,'product.save',variant_id::text);
end;$$;

create function public.save_store_settings(p_settings jsonb,p_actor uuid) returns void language plpgsql set search_path='' as $$
begin
 update public.store_settings set value=p_settings where id=1;
 insert into public.audit_events(actor,action,entity_id) values(p_actor,'settings.save','1');
end;$$;

create function public.claim_notifications() returns setof public.notification_jobs language sql set search_path='' as $$
 update public.notification_jobs set status='processing',locked_until=now()+interval '5 minutes',attempts=attempts+1 where id in(select id from public.notification_jobs where attempts<5 and (status in ('pending','failed') or (status='processing' and locked_until<now())) order by created_at limit 10 for update skip locked) returning *;
$$;

revoke execute on function public.consume_rate_limit(text,integer),public.place_cod_order(jsonb,jsonb,text,text,text,bigint),public.change_order_status(uuid,text,text,text,uuid),public.save_product(jsonb,uuid),public.save_store_settings(jsonb,uuid),public.claim_notifications() from public,anon,authenticated;
grant execute on function public.consume_rate_limit(text,integer),public.place_cod_order(jsonb,jsonb,text,text,text,bigint),public.change_order_status(uuid,text,text,text,uuid),public.save_product(jsonb,uuid),public.save_store_settings(jsonb,uuid),public.claim_notifications() to service_role;
