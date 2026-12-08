-- Display names are labels. Installation capabilities still establish ownership.
drop index public.oos_rider_unique_username;

create table public.oos_apple_subscriptions (
  environment text not null check (environment in ('Sandbox','Production')),
  original_transaction_id text not null,
  transaction_id text not null,
  product_id text not null check (product_id = 'live.outofsight.elite.monthly'),
  status integer not null check (status between 1 and 5),
  expires_at timestamptz,
  signed_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key(environment,original_transaction_id)
);
create table public.oos_apple_installations (
  profile_id uuid not null references public.oos_rider_profiles(id) on delete cascade,
  environment text not null,
  original_transaction_id text not null,
  primary key(profile_id,environment,original_transaction_id),
  foreign key(environment,original_transaction_id) references public.oos_apple_subscriptions(environment,original_transaction_id)
);
alter table public.oos_apple_subscriptions enable row level security;
alter table public.oos_apple_installations enable row level security;
revoke all on public.oos_apple_subscriptions,public.oos_apple_installations from public;
grant select,insert,update on public.oos_apple_subscriptions,public.oos_apple_installations to oos_api;
create policy apple_subscriptions_server_only on public.oos_apple_subscriptions to oos_api using(true) with check(true);
create policy apple_installations_server_only on public.oos_apple_installations to oos_api using(true) with check(true);

-- Only the AWS handler calls this after Apple's signature and current status checks.
-- A transaction can restore access on several devices without restoring a profile.
create function public.oos_apple_apply(p_state jsonb,p_owner text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare target uuid; item record; entitlement timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('oos-apple:'||(p_state->>'environment')||':'||(p_state->>'originalTransactionId'),0));
  if p_owner is not null then
    select id into target from public.oos_rider_profiles where owner_hash=p_owner;
    if target is null then raise exception 'installation_missing'; end if;
  end if;
  insert into public.oos_apple_subscriptions(environment,original_transaction_id,transaction_id,product_id,status,expires_at,signed_at)
    values(p_state->>'environment',p_state->>'originalTransactionId',p_state->>'transactionId',p_state->>'productId',(p_state->>'status')::integer,
      to_timestamp((p_state->>'expiresAt')::double precision/1000),to_timestamp((p_state->>'signedAt')::double precision/1000))
    on conflict(environment,original_transaction_id) do update set transaction_id=excluded.transaction_id,product_id=excluded.product_id,
      status=excluded.status,expires_at=excluded.expires_at,signed_at=excluded.signed_at,updated_at=now()
      where excluded.signed_at > public.oos_apple_subscriptions.signed_at;
  if target is not null then
    insert into public.oos_apple_installations values(target,p_state->>'environment',p_state->>'originalTransactionId') on conflict do nothing;
  end if;
  -- Purchase notifications may arrive before the app's activation request.
  if p_state->>'appAccountToken' is not null then
    insert into public.oos_apple_installations
      select id,p_state->>'environment',p_state->>'originalTransactionId' from public.oos_rider_profiles
      where id=(p_state->>'appAccountToken')::uuid on conflict do nothing;
  end if;
  for item in select p.id from public.oos_rider_profiles p
    join public.oos_apple_installations i on i.profile_id=p.id
    where i.environment=p_state->>'environment' and i.original_transaction_id=p_state->>'originalTransactionId'
    order by p.id for update of p loop
    select max(s.expires_at) into entitlement from public.oos_apple_subscriptions s
      join public.oos_apple_installations i using(environment,original_transaction_id)
      where i.profile_id=item.id and s.status in(1,4) and s.expires_at>now();
    update public.oos_rider_profiles set elite_until=entitlement where id=item.id;
  end loop;
  return case when target is null then jsonb_build_object('ok',true)
    else jsonb_build_object('profile',public.oos_rider_private_profile(target)) end;
end;
$$;
revoke all on function public.oos_apple_apply(jsonb,text) from public;
grant execute on function public.oos_apple_apply(jsonb,text) to oos_api;
