-- Executed only by schema.migrate({verifyOnly:true}), which always rolls back.
do $$
declare owner text:=md5(gen_random_uuid()::text)||md5(gen_random_uuid()::text);
  id uuid; session uuid:=gen_random_uuid(); next_session uuid:=gen_random_uuid();
  point jsonb; response jsonb; card jsonb; icon_id text;
begin
  response:=public.oos_rider_command(owner,'register','{}');
  id:=(response#>>'{result,profile,id}')::uuid;
  assert id is not null, 'fixture registration';
  update public.oos_rider_profiles set elite_until=now()+interval '1 hour' where owner_hash=owner;
  perform public.oos_rider_command(owner,'update',jsonb_build_object('username','Test'||substr(replace(id::text,'-',''),1,16),'visible',true,'shareSpeed',true));
  perform public.oos_rider_command(owner,'start',jsonb_build_object('session',session));
  point:=jsonb_build_object('session',session,'sequence',1,'lat',0,'lon',0,'accuracy',10,'capturedAt',extract(epoch from now())*1000,'speedMps',12,'distanceMeters',29611.9296,'durationSeconds',2520);
  response:=public.oos_rider_command(owner,'heartbeat',point);
  card:=response#>'{events,0,payload,rider}';
  assert (card->>'distanceMeters')::double precision=29611.9296, 'distance returned';
  assert (card->>'durationSeconds')::double precision=2520, 'duration returned';
  assert (public.oos_rider_card(id)->>'durationSeconds')::double precision=2520, 'snapshot returns current totals';
  foreach icon_id in array array['car','truck','cheese','motorcycle','dog'] loop
    response:=public.oos_rider_command(owner,'update',jsonb_build_object('icon',icon_id));
    assert response#>>'{result,profile,icon}'=icon_id, 'profile saves the new icon';
    assert public.oos_rider_card(id)->>'icon'=icon_id, 'map card returns the new icon';
  end loop;
  response:=public.oos_rider_command(owner,'update','{"shareSpeed":false}');
  card:=response#>'{events,0,payload,rider}';
  assert not card?'speedMps' and card?'distanceMeters' and card?'durationSeconds', 'speed preference remains independent';
  response:=public.oos_rider_command(owner,'heartbeat',point||'{"distanceMeters":1,"durationSeconds":1}');
  assert response#>>'{result,ignored}'='true', 'late sample ignored';
  assert (public.oos_rider_card(id)->>'durationSeconds')::double precision=2520, 'late stats cannot overwrite current totals';
  begin
    perform public.oos_rider_command(owner,'heartbeat',point||'{"distanceMeters":-1}');
    raise exception 'negative distance accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid_ride_stats' then raise; end if;
  end;
  begin
    perform public.oos_rider_command(owner,'heartbeat',point||'{"durationSeconds":"oops"}');
    raise exception 'malformed duration accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid_ride_stats' then raise; end if;
  end;
  perform public.oos_rider_command(owner,'stop',jsonb_build_object('session',session));
  assert public.oos_rider_card(id) is null, 'end removes totals and position';
  assert public.oos_rider_command(owner,'heartbeat',point)#>>'{result,error}'='session_ended', 'ended ride cannot return';
  perform public.oos_rider_command(owner,'start',jsonb_build_object('session',next_session));
  perform public.oos_rider_command(owner,'heartbeat',(point-'distanceMeters'-'durationSeconds')||jsonb_build_object('session',next_session));
  card:=public.oos_rider_card(id);
  assert not card?'distanceMeters' and not card?'durationSeconds', 'older clients stay compatible without stale totals';
  perform public.oos_rider_command(owner,'update','{"visible":false}');
  assert public.oos_rider_card(id) is null, 'hiding removes all shared details';
end $$;
