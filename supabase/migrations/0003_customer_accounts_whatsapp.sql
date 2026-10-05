alter table public.orders
  add column customer_response text check (
    customer_response in ('pending', 'confirmed', 'cancelled')
  ),
  add column confirm_token_hash text,
  add column cancel_token_hash text;

alter table public.notification_jobs
  add column email_sent_at timestamptz,
  add column whatsapp_sent_at timestamptz;

create table public.whatsapp_inbound_events (
  message_id text primary key,
  received_at timestamptz not null default now()
);
alter table public.whatsapp_inbound_events enable row level security;
revoke all on public.whatsapp_inbound_events from anon, authenticated;
grant all on public.whatsapp_inbound_events to service_role;

drop function public.place_cod_order(
  jsonb, jsonb, text, text, text, bigint
);

create function public.place_cod_order(
  p_customer jsonb,
  p_lines jsonb,
  p_key text,
  p_fingerprint text,
  p_tracking_hash text,
  p_expected_total bigint,
  p_customer_id uuid
) returns jsonb language plpgsql set search_path='' as $$
declare
  existing public.orders;
  config jsonb;
  line jsonb;
  v record;
  qty integer;
  subtotal bigint:=0;
  delivery_fee bigint;
  total bigint;
  order_id uuid:=gen_random_uuid();
  ref text;
  snapshot jsonb:='[]';
begin
  if p_key is null or p_key !~ '^[a-zA-Z0-9-]{16,80}$' then
    raise exception 'Invalid checkout identifier.';
  end if;
  if not coalesce((p_customer->>'whatsappUpdates')::boolean,false) then
    raise exception 'WhatsApp order-update consent is required.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key,0));
  select * into existing from public.orders where idempotency_key=p_key;
  if found then
    if existing.fingerprint<>p_fingerprint then
      raise exception 'Your checkout changed. Please start a new checkout.';
    end if;
    return jsonb_build_object('reference',existing.reference,'total',existing.total_minor);
  end if;
  select value into config from public.store_settings where id=1 for share;
  if not coalesce((config->>'checkoutEnabled')::boolean,false) then
    raise exception 'Ordering will open soon.';
  end if;
  if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 30 then
    raise exception 'Please check your bag.';
  end if;
  if (select count(*)<>count(distinct e->>'productId') from jsonb_array_elements(p_lines) e) then
    raise exception 'Duplicate product in bag.';
  end if;
  if coalesce(length(p_customer->>'name'),0) not between 2 and 80
    or coalesce(length(p_customer->>'address'),0) not between 8 and 300
    or coalesce(length(p_customer->>'city'),0) not between 2 and 80 then
    raise exception 'Check your delivery details.';
  end if;
  for line in select value from jsonb_array_elements(p_lines) order by value->>'productId' loop
    if coalesce(line->>'quantity','') !~ '^[0-9]+$' then
      raise exception 'Choose a valid quantity.';
    end if;
    qty:=(line->>'quantity')::integer;
    if qty not between 1 and 10 then
      raise exception 'Choose between 1 and 10 of each product.';
    end if;
    select va.*,p.name,p.published,p.metadata into v
      from public.variants va join public.products p on p.id=va.product_id
      where va.id=(line->>'productId')::uuid for update of va,p;
    if not found or not v.published or not coalesce((v.metadata->>'approved')::boolean,false) then
      raise exception 'A product in your bag is not available for purchase.';
    end if;
    if v.stock<qty then
      raise exception 'Stock changed. Please refresh your bag.';
    end if;
    subtotal:=subtotal+v.price_minor*qty;
    snapshot:=snapshot||jsonb_build_array(jsonb_build_object(
      'variant',v.id,'name',v.name,'qty',qty,'price',v.price_minor
    ));
    update public.variants set stock=stock-qty where id=v.id;
  end loop;
  delivery_fee:=coalesce((config->>'shippingFee')::bigint,25000);
  if coalesce((config->>'freeShippingThreshold')::bigint,0)>0
    and subtotal>=(config->>'freeShippingThreshold')::bigint then
    delivery_fee:=0;
  end if;
  total:=subtotal+delivery_fee;
  if p_expected_total is null or p_expected_total<>total then
    raise exception 'Prices or delivery charges changed. Review your updated total.';
  end if;
  ref:='SC-'||upper(replace(order_id::text,'-',''));
  insert into public.orders(
    id,reference,idempotency_key,fingerprint,tracking_hash,customer_id,
    payment_method,subtotal_minor,shipping_minor,total_minor,delivery
  ) values(
    order_id,ref,p_key,p_fingerprint,p_tracking_hash,p_customer_id,
    'cod',subtotal,delivery_fee,total,p_customer
  );
  for line in select value from jsonb_array_elements(snapshot) loop
    insert into public.order_items(
      order_id,variant_id,product_name,quantity,unit_price_minor
    ) values(
      order_id,(line->>'variant')::uuid,line->>'name',
      (line->>'qty')::integer,(line->>'price')::bigint
    );
  end loop;
  insert into public.notification_jobs(order_id,event)
    values(order_id,'confirmation');
  return jsonb_build_object('reference',ref,'total',total);
end;
$$;

create function public.change_order_status_secure(
  p_id uuid,
  p_status text,
  p_carrier text,
  p_tracking text,
  p_actor uuid,
  p_confirm_hash text,
  p_cancel_hash text
) returns void language plpgsql set search_path='' as $$
declare
  o public.orders;
  item record;
begin
  select * into o from public.orders where id=p_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status=p_status then return; end if;
  if not (
    (o.status='new' and p_status in ('confirmed','cancelled'))
    or (o.status='confirmed' and p_status in ('dispatched','cancelled'))
    or (o.status='dispatched' and p_status='delivered')
  ) then
    raise exception 'That order status change is not available.';
  end if;
  if p_status='dispatched'
    and (length(trim(p_carrier))=0 or length(trim(p_tracking))=0) then
    raise exception 'Enter a courier and tracking number before dispatch.';
  end if;
  if p_status='confirmed'
    and (
      coalesce(length(p_confirm_hash),0)<>64
      or coalesce(length(p_cancel_hash),0)<>64
    ) then
    raise exception 'Unable to prepare customer confirmation.';
  end if;
  if p_status='cancelled' then
    for item in
      select variant_id,quantity from public.order_items
      where order_id=p_id order by variant_id
    loop
      update public.variants set stock=stock+item.quantity
        where id=item.variant_id;
    end loop;
  end if;
  update public.orders set
    status=p_status,
    carrier=case when p_status='dispatched' then p_carrier else carrier end,
    tracking_number=case when p_status='dispatched' then p_tracking else tracking_number end,
    customer_response=case when p_status='confirmed' then 'pending' else customer_response end,
    confirm_token_hash=case when p_status='confirmed' then p_confirm_hash else null end,
    cancel_token_hash=case when p_status='confirmed' then p_cancel_hash else null end
    where id=p_id;
  insert into public.audit_events(actor,action,entity_id)
    values(p_actor,'order.'||p_status,p_id::text);
  insert into public.notification_jobs(order_id,event)
    values(p_id,p_status) on conflict do nothing;
end;
$$;

create function public.respond_to_order(
  p_message_id text,
  p_order_id uuid,
  p_action text,
  p_phone text,
  p_token_hash text
) returns jsonb language plpgsql set search_path='' as $$
declare
  o public.orders;
  item record;
  inserted_id text;
  saved_phone text;
begin
  if coalesce(length(p_message_id),0) not between 1 and 200
    or p_action is null or p_action not in ('confirm','cancel') then
    raise exception 'Invalid WhatsApp response.';
  end if;
  insert into public.whatsapp_inbound_events(message_id)
    values(p_message_id) on conflict do nothing returning message_id into inserted_id;
  if inserted_id is null then
    return jsonb_build_object('duplicate',true);
  end if;
  select * into o from public.orders where id=p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if not coalesce((o.delivery->>'whatsappUpdates')::boolean,false) then
    raise exception 'This customer did not opt in to WhatsApp order updates.';
  end if;
  if p_action='confirm' and o.customer_response='confirmed'
    or p_action='cancel' and o.customer_response='cancelled' then
    return jsonb_build_object('duplicate',true,'response',o.customer_response);
  end if;
  if o.status<>'confirmed' or o.customer_response<>'pending' then
    raise exception 'This order is no longer awaiting a response.';
  end if;
  if p_action='confirm' and o.confirm_token_hash is distinct from p_token_hash
    or p_action='cancel' and o.cancel_token_hash is distinct from p_token_hash then
    raise exception 'Invalid order response token.';
  end if;
  saved_phone:=regexp_replace(coalesce(o.delivery->>'phone',''),'[^0-9]','','g');
  if left(saved_phone,1)='0' then
    saved_phone:='92'||substr(saved_phone,2);
  end if;
  if saved_phone is distinct from p_phone then
    raise exception 'WhatsApp number does not match the order.';
  end if;
  if p_action='cancel' then
    for item in
      select variant_id,quantity from public.order_items
      where order_id=p_order_id order by variant_id
    loop
      update public.variants set stock=stock+item.quantity
        where id=item.variant_id;
    end loop;
    update public.orders set
      status='cancelled',customer_response='cancelled'
      where id=p_order_id;
  else
    update public.orders set customer_response='confirmed'
      where id=p_order_id;
  end if;
  insert into public.audit_events(actor,action,entity_id)
    values(o.customer_id,'order.customer_'||p_action,p_order_id::text);
  return jsonb_build_object(
    'duplicate',false,'response',p_action,'reference',o.reference
  );
end;
$$;

revoke execute on function public.place_cod_order(
  jsonb,jsonb,text,text,text,bigint,uuid
), public.change_order_status_secure(
  uuid,text,text,text,uuid,text,text
), public.respond_to_order(
  text,uuid,text,text,text
) from public, anon, authenticated;
grant execute on function public.place_cod_order(
  jsonb,jsonb,text,text,text,bigint,uuid
), public.change_order_status_secure(
  uuid,text,text,text,uuid,text,text
), public.respond_to_order(
  text,uuid,text,text,text
) to service_role;
