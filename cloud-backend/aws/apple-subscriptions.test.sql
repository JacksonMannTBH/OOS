-- Synthetic installations only, always inside schema verifyOnly's rollback.
do $$
declare owner1 text:=md5(gen_random_uuid()::text)||md5(gen_random_uuid()::text);
  owner2 text:=md5(gen_random_uuid()::text)||md5(gen_random_uuid()::text);
  id1 uuid; id2 uuid; state jsonb; epoch double precision:=extract(epoch from now())*1000;
  result jsonb; amount integer;
begin
  id1:=(public.oos_rider_command(owner1,'register','{}')#>>'{result,profile,id}')::uuid;
  id2:=(public.oos_rider_command(owner2,'register','{}')#>>'{result,profile,id}')::uuid;
  state:=jsonb_build_object('environment','Sandbox','originalTransactionId',id1::text,'transactionId','1',
    'productId','live.outofsight.elite.monthly','status',1,'expiresAt',epoch+3600000,'signedAt',epoch,'appAccountToken',id1);
  result:=public.oos_apple_apply(state,owner1);
  assert result#>>'{profile,elite}'='true','purchase activates original installation';
  perform public.oos_apple_apply(state,owner2);
  assert (select elite_until>now() from public.oos_rider_profiles where id=id2),'restore activates another installation';
  assert id1<>id2,'restore preserves separate internal profiles';
  perform public.oos_rider_command(owner1,'update','{"username":"SharedName"}');
  perform public.oos_rider_command(owner2,'update','{"username":"SharedName"}');
  assert (select count(*) from public.oos_rider_profiles where id in(id1,id2) and username='SharedName')=2,'duplicate names permitted';
  perform public.oos_rider_command(owner2,'update','{"username":"sharedname"}');
  assert (select username='sharedname' from public.oos_rider_profiles where id=id2),'case variants permitted';
  perform public.oos_apple_apply(state||jsonb_build_object('status',5,'expiresAt',null,'signedAt',epoch+1));
  assert (select count(*) from public.oos_rider_profiles where id in(id1,id2) and elite_until is null)=2,'refund revokes both installations';
  perform public.oos_apple_apply(state,owner1);
  assert (select elite_until is null from public.oos_rider_profiles where id=id1),'old receipt cannot overwrite refund';
  perform public.oos_apple_apply(state||jsonb_build_object('status',4,'expiresAt',epoch+600000,'signedAt',epoch+2));
  assert (select elite_until>now() from public.oos_rider_profiles where id=id1),'billing grace grants bounded access';
  perform public.oos_apple_apply(state||jsonb_build_object('environment','Production','signedAt',epoch+3),owner1);
  perform public.oos_apple_apply(state||jsonb_build_object('status',2,'expiresAt',null,'signedAt',epoch+4));
  assert (select elite_until>now() from public.oos_rider_profiles where id=id1),'sandbox expiry cannot revoke active production subscription';
  assert (select elite_until is null from public.oos_rider_profiles where id=id2),'unrelated installation receives no production access';
  foreach amount in array array[15,20,25,30,35,40,45,50] loop
    result:=public.oos_apple_apply(state||jsonb_build_object('productId','live.outofsight.elite.monthly.support'||amount,
      'signedAt',epoch+amount),owner2);
    assert result#>>'{profile,elite}'='true','support amount grants Elite';
  end loop;
  begin
    perform public.oos_apple_apply(state||jsonb_build_object('productId','live.outofsight.elite.monthly.support500','signedAt',epoch+100));
    raise exception 'unconfigured amount was accepted';
  exception when check_violation then null;
  end;
end $$;
