-- Server-registered, revocable application sessions. Never expose this table.
create table public.app_sessions (
 session_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null,
 revoked_at timestamptz,
 purpose text not null default 'normal' check (purpose in ('normal','recovery')),
 mfa_required boolean not null default false
);
create index app_sessions_user_idx on public.app_sessions(user_id);
alter table public.app_sessions enable row level security;
revoke all on public.app_sessions from public,anon,authenticated;
grant all on public.app_sessions to service_role;
create function public.app_session_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.app_sessions s where s.session_id::text=auth.jwt()->>'session_id'
 and s.user_id=auth.uid() and s.revoked_at is null and s.expires_at>now() and s.purpose='normal'
 and (not s.mfa_required or auth.jwt()->>'aal'='aal2'));
$$;
revoke all on function public.app_session_active() from public;
grant execute on function public.app_session_active() to anon,authenticated,service_role;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path='' as $$
 select auth.jwt()->>'aal'='aal2' and public.app_session_active()
 and exists(select 1 from public.staff where user_id=auth.uid());
$$;
drop policy "Read own orders or staff orders" on public.orders;
create policy "Read own orders or staff orders" on public.orders for select to authenticated
 using((customer_id=auth.uid() and public.app_session_active()) or public.is_staff());
drop policy "Read own order items" on public.order_items;
create policy "Read own order items" on public.order_items for select to authenticated
 using(exists(select 1 from public.orders o where o.id=order_id and ((o.customer_id=auth.uid() and public.app_session_active()) or public.is_staff())));
drop policy "Customers read own profile" on public.customer_profiles;
create policy "Customers read own profile" on public.customer_profiles for select to authenticated using(user_id=auth.uid() and public.app_session_active());
