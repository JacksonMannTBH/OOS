-- A worker may reuse a catalog only if it sees the same committed revision.
create schema oos_ingest_internal;
revoke all on schema oos_ingest_internal from public, anon, authenticated;
grant usage on schema oos_ingest_internal to service_role;

create table oos_ingest_internal.catalog_revision (
  singleton boolean primary key default true check (singleton),
  revision uuid not null default gen_random_uuid()
);
insert into oos_ingest_internal.catalog_revision default values;
revoke all on oos_ingest_internal.catalog_revision from public, anon, authenticated;
grant select on oos_ingest_internal.catalog_revision to service_role;

create function oos_ingest_internal.invalidate_catalog()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update oos_ingest_internal.catalog_revision set revision = pg_catalog.gen_random_uuid()
  where singleton;
  return null;
end;
$$;
revoke all on function oos_ingest_internal.invalidate_catalog() from public, anon, authenticated;

create trigger oos_ingest_catalog_changed
after insert or update or delete or truncate on public.aircraft
for each statement execute function oos_ingest_internal.invalidate_catalog();
create trigger oos_ingest_profiles_changed
after insert or update or delete or truncate on public.aircraft_performance_profiles
for each statement execute function oos_ingest_internal.invalidate_catalog();

create function public.read_aircraft_ingestion_catalog(known_revision uuid, supported_states text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('revision', r.revision, 'rows',
    case when r.revision is distinct from known_revision then (
      select coalesce(jsonb_agg(to_jsonb(c) order by c.tail), '[]'::jsonb)
      from public.aircraft_catalog_public c where c.home_state_code = any(supported_states)
    ) end)
  from oos_ingest_internal.catalog_revision r where r.singleton
$$;
revoke all on function public.read_aircraft_ingestion_catalog(uuid, text[]) from public, anon, authenticated;
grant execute on function public.read_aircraft_ingestion_catalog(uuid, text[]) to service_role;

-- Return a scalar array so PostgREST's result-row cap cannot truncate the fleet.
create function public.read_aircraft_ingestion_states(aircraft_ids uuid[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
  from (
    select aircraft_id, flight_session_id, observation_status, observed_at, last_seen_at,
           consecutive_airborne, consecutive_grounded, last_grounded_at, last_airborne_at,
           airborne_candidate_started_at, landing_candidate_started_at
    from public.aircraft_current_state where aircraft_id = any(aircraft_ids)
  ) s
$$;
revoke all on function public.read_aircraft_ingestion_states(uuid[]) from public, anon, authenticated;
grant execute on function public.read_aircraft_ingestion_states(uuid[]) to service_role;
