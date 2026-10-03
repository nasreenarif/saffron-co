-- Supabase foundation for the production phase. Not used by the local JSON preview.
create extension if not exists pgcrypto;
create table public.staff (user_id uuid primary key references auth.users(id) on delete cascade, role text not null check(role in ('owner','manager')));
create function public.is_staff() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.staff where user_id=auth.uid()); $$;
create table public.categories(id uuid primary key default gen_random_uuid(),slug text unique not null,name text not null,position integer not null default 0);
create table public.products(id uuid primary key default gen_random_uuid(),category_id uuid references public.categories(id),slug text unique not null,name text not null,description text not null default '',ingredients text,usage text,published boolean not null default false,created_at timestamptz not null default now());
create table public.variants(id uuid primary key default gen_random_uuid(),product_id uuid not null references public.products(id),sku text unique not null,label text not null,currency char(3) not null default 'PKR',price_minor bigint not null check(price_minor>0),stock integer not null default 0 check(stock>=0));
create table public.product_images(id uuid primary key default gen_random_uuid(),product_id uuid not null references public.products(id),storage_path text not null,alt_text text not null,position integer not null default 0);
create table public.orders(id uuid primary key default gen_random_uuid(),customer_id uuid references auth.users(id),reference text unique not null,idempotency_key uuid unique not null,status text not null default 'new' check(status in ('new','confirmed','dispatched','delivered','cancelled')),payment_method text not null check(payment_method in ('cod','jazzcash','easypaisa')),payment_status text not null default 'unpaid' check(payment_status in ('unpaid','pending','paid','refunded','failed')),currency char(3) not null default 'PKR',subtotal_minor bigint not null check(subtotal_minor>=0),shipping_minor bigint not null check(shipping_minor>=0),total_minor bigint not null check(total_minor=subtotal_minor+shipping_minor),delivery jsonb not null,created_at timestamptz not null default now());
create table public.order_items(id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders(id),variant_id uuid not null references public.variants(id),product_name text not null,quantity integer not null check(quantity between 1 and 10),unit_price_minor bigint not null check(unit_price_minor>0));
alter table public.staff enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.variants enable row level security;
alter table public.product_images enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
create policy "Read own staff role" on public.staff for select to authenticated using(user_id=auth.uid());
create policy "Read categories" on public.categories for select using(true);
create policy "Read published products" on public.products for select using(published or public.is_staff());
create policy "Read visible variants" on public.variants for select using(exists(select 1 from public.products p where p.id=product_id and (p.published or public.is_staff())));
create policy "Read visible images" on public.product_images for select using(exists(select 1 from public.products p where p.id=product_id and (p.published or public.is_staff())));
create policy "Read own orders or staff orders" on public.orders for select to authenticated using(customer_id=auth.uid() or public.is_staff());
create policy "Read own order items" on public.order_items for select to authenticated using(exists(select 1 from public.orders o where o.id=order_id and (o.customer_id=auth.uid() or public.is_staff())));
-- No browser insert/update/delete policies: writes must go through authenticated server operations.
-- Before launch, implement an atomic order RPC with stock locks, idempotency, trusted totals,
-- payment event verification, and inventory reconciliation. Never expose a service-role key.
create index orders_customer_idx on public.orders(customer_id,created_at desc);
create index order_items_order_idx on public.order_items(order_id);
create index variants_product_idx on public.variants(product_id);
