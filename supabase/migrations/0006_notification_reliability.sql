-- Bounded retries, recipient-scoped testing and observable delivery outcomes.
alter table public.notification_jobs add column first_attempt_at timestamptz;
alter table public.notification_jobs add column provider_id text;
alter table public.notification_jobs add column last_error text;
-- Existing attempted jobs may already have reached the provider. Use their age
-- conservatively rather than granting another idempotency window.
update public.notification_jobs set first_attempt_at=created_at where attempts>0;
create index notification_jobs_pending_idx on public.notification_jobs(created_at) where status<>'sent';
drop function public.claim_notifications();
create function public.claim_notifications(p_recipient text default null)
returns setof public.notification_jobs language plpgsql set search_path='' as $$
begin
  update public.notification_jobs set status='failed',locked_until=null,
    last_error=case when first_attempt_at<=now()-interval '23 hours' then 'retry_window_expired' else 'attempts_exhausted' end
  where status<>'sent' and (status<>'processing' or locked_until<now())
    and (attempts>=5 or first_attempt_at<=now()-interval '23 hours');
  return query
  update public.notification_jobs set status='processing',locked_until=now()+interval '5 minutes',
    attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),last_error=null
  where id in (
    select j.id from public.notification_jobs j join public.orders o on o.id=j.order_id
    where j.attempts<5 and (j.first_attempt_at is null or j.first_attempt_at>now()-interval '23 hours')
      and ((j.status in ('pending','failed') and (j.locked_until is null or j.locked_until<=now()))
        or (j.status='processing' and j.locked_until<now()))
      and (p_recipient is null or lower(o.delivery->>'email')=lower(p_recipient))
    order by j.created_at,j.id limit 3 for update of j skip locked
  ) returning *;
end;$$;
revoke execute on function public.claim_notifications(text) from public,anon,authenticated;
grant execute on function public.claim_notifications(text) to service_role;
