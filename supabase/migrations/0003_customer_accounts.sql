create table public.customer_profiles(user_id uuid primary key references auth.users(id) on delete cascade,address jsonb not null default '{}');
alter table public.customer_profiles enable row level security;
create policy "Customers read own profile" on public.customer_profiles for select to authenticated using(user_id=auth.uid());
revoke all on public.customer_profiles from anon,authenticated;
grant select on public.customer_profiles to authenticated;
grant all on public.customer_profiles to service_role;
create function public.place_customer_order(p_customer jsonb,p_lines jsonb,p_key text,p_fingerprint text,p_tracking_hash text,p_expected_total bigint,p_customer_id uuid) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb;
begin
 if coalesce(p_customer->>'country','PK')<>'PK' then raise exception 'Delivery is currently available in Pakistan only.';end if;
 result:=public.place_cod_order(p_customer,p_lines,p_key,p_fingerprint,p_tracking_hash,p_expected_total);
 if p_customer_id is not null then
  update public.orders set customer_id=p_customer_id where idempotency_key=p_key and (customer_id is null or customer_id=p_customer_id);
  if not found then raise exception 'This order belongs to another account.';end if;
 end if;
 return result;
end;$$;
revoke execute on function public.place_customer_order(jsonb,jsonb,text,text,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.place_customer_order(jsonb,jsonb,text,text,text,bigint,uuid) to service_role;
