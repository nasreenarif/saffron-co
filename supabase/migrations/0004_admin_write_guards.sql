-- Prevent an old product editor from undoing inventory changes caused by orders.
create or replace function public.save_product(p_product jsonb,p_actor uuid) returns void language plpgsql set search_path='' as $$
declare v_product_id uuid;v_category_id uuid;variant_id uuid:=(p_product->>'id')::uuid;v_stock integer;
begin
 select id into v_category_id from public.categories where name=p_product->>'category';
 if v_category_id is null then raise exception 'Unknown category.';end if;
 select v.product_id,v.stock into v_product_id,v_stock from public.variants v where v.id=variant_id for update;
 if found and ((p_product->>'expectedStock') is null or v_stock<>(p_product->>'expectedStock')::integer) then
  raise exception 'Product stock changed or this editor is out of date. Refresh the dashboard and reopen the product before saving.';
 end if;
 if v_product_id is null then v_product_id:=gen_random_uuid();insert into public.products(id,category_id,slug,name) values(v_product_id,v_category_id,p_product->>'slug',p_product->>'name');end if;
 update public.products set category_id=v_category_id,slug=p_product->>'slug',name=p_product->>'name',description=p_product->>'description',ingredients=p_product->>'ingredients',usage=p_product->>'directions',published=coalesce((p_product->>'published')::boolean,false),metadata=p_product-ARRAY['id','price','stock','name','slug','description','ingredients','directions','published','expectedStock'] where id=v_product_id;
 insert into public.variants(id,product_id,sku,label,price_minor,stock) values(variant_id,v_product_id,variant_id::text,p_product->>'size',(p_product->>'price')::bigint,(p_product->>'stock')::integer) on conflict(id) do update set label=excluded.label,price_minor=excluded.price_minor,stock=excluded.stock;
 insert into public.audit_events(actor,action,entity_id) values(p_actor,'product.save',variant_id::text);
end;$$;

create or replace function public.change_order_status(p_id uuid,p_status text,p_carrier text,p_tracking text,p_actor uuid) returns void language plpgsql set search_path='' as $$
declare o public.orders;item record;
begin
 select * into o from public.orders where id=p_id for update;
 if not found then raise exception 'Order not found.';end if;
 if p_status is null or p_status not in ('new','confirmed','dispatched','delivered','cancelled') then raise exception 'Choose a valid status.';end if;
 if o.status=p_status then return;end if;
 if not ((o.status='new' and p_status in ('confirmed','cancelled')) or (o.status='confirmed' and p_status in ('dispatched','cancelled')) or (o.status='dispatched' and p_status='delivered')) then raise exception 'That order status change is not available.';end if;
 if p_status='dispatched' and (length(trim(coalesce(p_carrier,'')))=0 or length(trim(coalesce(p_tracking,'')))=0) then raise exception 'Enter a courier and tracking number before dispatch.';end if;
 if length(p_carrier)>100 or length(p_tracking)>150 then raise exception 'Tracking details are too long.';end if;
 if p_status='cancelled' then
  for item in select variant_id,quantity from public.order_items where order_id=p_id order by variant_id loop
   update public.variants set stock=stock+item.quantity where id=item.variant_id;
  end loop;
 end if;
 update public.orders set status=p_status,carrier=case when p_status='dispatched' then trim(p_carrier) else carrier end,tracking_number=case when p_status='dispatched' then trim(p_tracking) else tracking_number end where id=p_id;
 insert into public.audit_events(actor,action,entity_id) values(p_actor,'order.'||p_status,p_id::text);
 insert into public.notification_jobs(order_id,event) values(p_id,p_status) on conflict do nothing;
end;$$;
