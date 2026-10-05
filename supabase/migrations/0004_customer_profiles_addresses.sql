create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  label text not null check (length(trim(label)) between 1 and 40),
  recipient_name text not null check (length(trim(recipient_name)) between 2 and 80),
  phone text not null check (phone ~ '^\+923[0-9]{9}$'),
  address text not null check (length(trim(address)) between 8 and 300),
  city text not null check (length(trim(city)) between 2 and 80),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index customer_addresses_one_default
  on public.customer_addresses(customer_id)
  where is_default;
create index customer_addresses_customer_created
  on public.customer_addresses(customer_id, created_at);

alter table public.customer_addresses enable row level security;
revoke all on public.customer_addresses from anon, authenticated;
grant all on public.customer_addresses to service_role;

create function public.save_customer_address(
  p_customer_id uuid,
  p_address jsonb
) returns jsonb language plpgsql set search_path='' as $$
declare
  address_id uuid;
  normalized_phone text;
  saved public.customer_addresses;
  default_requested boolean;
begin
  if p_customer_id is null or jsonb_typeof(p_address)<>'object' then
    raise exception 'Enter a delivery address.';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('customer-addresses:'||p_customer_id::text,0)
  );
  address_id:=nullif(p_address->>'id','')::uuid;
  default_requested:=coalesce((p_address->>'isDefault')::boolean,false);
  normalized_phone:=regexp_replace(
    coalesce(p_address->>'phone',''),
    '[[:space:]()-]',
    '',
    'g'
  );
  if coalesce(length(trim(p_address->>'label')),0) not between 1 and 40
    or coalesce(length(trim(p_address->>'recipientName')),0) not between 2 and 80
    or normalized_phone !~ '^(\+92|0)3[0-9]{9}$'
    or coalesce(length(trim(p_address->>'address')),0) not between 8 and 300
    or coalesce(length(trim(p_address->>'city')),0) not between 2 and 80 then
    raise exception 'Check the delivery address details.';
  end if;
  if normalized_phone ~ '^03[0-9]{9}$' then
    normalized_phone:='+92'||substr(normalized_phone,2);
  end if;
  if address_id is null then
    if (select count(*) from public.customer_addresses
      where customer_id=p_customer_id)>=10 then
      raise exception 'You can save up to 10 delivery addresses.';
    end if;
    if not exists (
      select 1 from public.customer_addresses
      where customer_id=p_customer_id
    ) then
      default_requested:=true;
    end if;
  elsif not exists (
    select 1 from public.customer_addresses
    where id=address_id and customer_id=p_customer_id
  ) then
    raise exception 'Delivery address not found.';
  end if;
  if default_requested then
    update public.customer_addresses
      set is_default=false,updated_at=now()
      where customer_id=p_customer_id and is_default;
  end if;
  if address_id is null then
    insert into public.customer_addresses(
      customer_id,label,recipient_name,phone,address,city,is_default
    ) values (
      p_customer_id,trim(p_address->>'label'),
      trim(p_address->>'recipientName'),normalized_phone,
      trim(p_address->>'address'),trim(p_address->>'city'),
      default_requested
    ) returning * into saved;
  else
    update public.customer_addresses set
      label=trim(p_address->>'label'),
      recipient_name=trim(p_address->>'recipientName'),
      phone=normalized_phone,
      address=trim(p_address->>'address'),
      city=trim(p_address->>'city'),
      is_default=default_requested,
      updated_at=now()
      where id=address_id and customer_id=p_customer_id
      returning * into saved;
  end if;
  return to_jsonb(saved);
end;
$$;

create function public.delete_customer_address(
  p_customer_id uuid,
  p_address_id uuid
) returns void language plpgsql set search_path='' as $$
declare
  was_default boolean;
  next_id uuid;
begin
  if p_customer_id is null then raise exception 'Sign in to manage addresses.'; end if;
  perform pg_advisory_xact_lock(
    hashtextextended('customer-addresses:'||p_customer_id::text,0)
  );
  delete from public.customer_addresses
    where id=p_address_id and customer_id=p_customer_id
    returning is_default into was_default;
  if not found then raise exception 'Delivery address not found.'; end if;
  if was_default then
    select id into next_id from public.customer_addresses
      where customer_id=p_customer_id
      order by created_at,id limit 1;
    if next_id is not null then
      update public.customer_addresses
        set is_default=true,updated_at=now()
        where id=next_id;
    end if;
  end if;
end;
$$;

revoke execute on function public.save_customer_address(uuid,jsonb),
  public.delete_customer_address(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.save_customer_address(uuid,jsonb),
  public.delete_customer_address(uuid,uuid)
  to service_role;
