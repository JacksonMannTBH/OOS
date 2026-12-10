import assert from 'node:assert/strict';
import { test } from 'node:test';

test('Elite gates map and color settings without locking core features or erasing saved choices', async () => {
  Object.defineProperty(globalThis, 'CapacitorCustomPlatform', { configurable:true, value:{ name:'ios' } });
  const events: string[] = [];
  const storage = new Map<string,string>([['oos_color_mode','green'],['oos_distance_palette','ocean'],['oos_nationwide_map_enabled','1']]);
  Object.defineProperty(globalThis, 'window', { configurable:true, value:{
    dispatchEvent: (event:Event) => { events.push(event.type); return true; },
    localStorage: { getItem:(key:string)=>storage.get(key)??null, setItem:(key:string,value:string)=>storage.set(key,value), removeItem:(key:string)=>storage.delete(key) },
  } });
  const element = () => ({ dataset:{}, style:{setProperty:()=>{},removeProperty:()=>{}} });
  Object.defineProperty(globalThis, 'document', { configurable:true, value:{documentElement:element(),body:element()} });
  const { registerPlugin } = await import('@capacitor/core');
  const nativeCalls:string[] = [];
  const purchases: string[] = [];
  let pro = false;
  let elite = false;
  let fails = false;
  let pendingStatus: Promise<void> | undefined;
  let statusCalls = 0;
  let expiresAt: number | null = null;
  let outcome:'cancelled'|'pending'|undefined;
  const status = () => ({ ready:true, pro, elite, development:true, testingPlan:'store', displayPrice:'$4.00', productAvailable:true, expiresAt });
  registerPlugin('OOSPro',{ios:{
    status:async()=> {
      statusCalls++;
      if (fails) throw new Error('Unavailable');
      await pendingStatus;
      return status();
    },
    purchase:async({productId}:{productId:string})=> { purchases.push(productId); return {...status(),outcome}; },
    restore:async()=>status(),
    setTestingPlan:async({plan}:{plan:string})=> { pro=plan==='elite'; elite=plan==='elite'; return status(); },
  }});
  registerPlugin('Preferences',{ios:{ get:async({key}:{key:string})=>({value:storage.get(key)??null}), set:async({key,value}:{key:string,value:string})=>{storage.set(key,value);}, remove:async({key}:{key:string})=>{storage.delete(key);} }});
  registerPlugin('OOSRideRecorder',{ios:{
    status:async()=>({supported:true,active:null}),
    history:async()=>({supported:true,rides:[{id:'saved'}]}),
    start:async()=> { nativeCalls.push('startRide'); return {active:null}; },
    finish:async()=> { nativeCalls.push('finishRide'); return {ride:{id:'saved'}}; },
  }});
  registerPlugin('OOSLiveTracking',{ios:{
    start:async()=> {nativeCalls.push('startLive');return {};},
    stop:async()=> {nativeCalls.push('stopLive');},
  }});
  const access = await import('./pro-access');
  const { initializeDevicePreferences } = await import('./device-preferences');
  await initializeDevicePreferences();
  const rides = await import('./ride-recording');
  const live = await import('./live-tracking');
  const colors = await import('./color-mode');
  const distance = await import('./distance-colors');
  const nationwide = await import('./nationwide-map-settings');
  assert.equal(access.proSnapshot().enabled,true);
  assert.equal(access.proSnapshot().pro,false);
  for (const feature of ['ride', 'stats', 'live', 'notifications', 'paths'] as const) {
    assert.equal(await access.requirePro(feature),true);
  }
  assert(!events.includes('oos:pro-requested'));
  assert.equal(colors.readColorMode(),'color');
  assert.equal(distance.readDistancePalette(),'classic');
  assert.equal(nationwide.readNationwideMapEnabled(),false);
  for (const feature of ['elite', 'nationwide', 'color-mode', 'distance-colors'] as const) {
    assert.equal(await access.requirePro(feature),false);
  }
  await assert.rejects(colors.writeColorMode('blue'),/OOS Elite/);
  await assert.rejects(distance.writeDistancePalette('sunset'),/OOS Elite/);
  await assert.rejects(nationwide.writeNationwideMapEnabled(true),/OOS Elite/);
  assert.equal(storage.get('oos_color_mode'),'green');
  assert.equal(storage.get('oos_distance_palette'),'ocean');
  await rides.startRideRecording();
  await live.startLiveTracking();
  await rides.finishRideRecording('saved');
  await live.stopLiveTracking();
  assert.equal((await rides.getRideHistory()).rides[0]?.id,'saved');
  assert.deepEqual(nativeCalls,['startRide','startLive','finishRide','stopLive']);
  assert.equal(await access.requirePro('elite'),false);
  assert(events.includes('oos:pro-requested'));
  await assert.rejects(access.assertPro('elite'),/OOS Elite/);
  // A legacy Pro entitlement cannot unlock any Elite feature.
  pro = true;
  await access.refreshPro();
  assert.equal(await access.requirePro('paths'),true);
  assert.equal(await access.requirePro('elite'),false);
  assert.equal(await access.requirePro('color-mode'),false);
  assert.equal(await access.requirePro('distance-colors'),false);
  assert.equal(await access.requirePro('nationwide'),false);
  const beforeElite = events.filter(event => event === 'oos:pro-tier-changed').length;
  await access.setProTestingPlan('elite');
  assert.equal(access.proSnapshot().elite,true);
  assert.equal(await access.requirePro("elite"),true);
  assert.equal(await access.requirePro('notifications'),true);
  assert.equal(await access.requirePro('nationwide'),true);
  assert.equal(colors.readColorMode(),'green');
  assert.equal(distance.readDistancePalette(),'ocean');
  assert.equal(nationwide.readNationwideMapEnabled(),true);
  const callsBeforeRefresh = statusCalls;
  let finishStatus!: () => void;
  pendingStatus = new Promise<void>(resolve => { finishStatus = resolve; });
  const backgroundRefresh = access.refreshPro();
  const colorChange = colors.writeColorMode('blue');
  try {
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(statusCalls, callsBeforeRefresh + 1);
    assert.equal(colors.readColorMode(), 'blue', 'The saved color changes during the pending membership refresh');
    assert(events.includes(colors.COLOR_MODE_EVENT));
  } finally {
    finishStatus();
    pendingStatus = undefined;
    await Promise.all([backgroundRefresh, colorChange]);
  }
  await distance.writeDistancePalette('sunset');
  assert.equal(colors.readColorMode(),'blue');
  assert.equal(distance.readDistancePalette(),'sunset');
  await nationwide.writeNationwideMapEnabled(false);
  assert.equal(nationwide.readNationwideMapEnabled(),false);
  await nationwide.writeNationwideMapEnabled(true);
  assert(events.filter(event => event === 'oos:pro-tier-changed').length > beforeElite);
  await access.setProTestingPlan('free');
  assert.equal(await access.requirePro('notifications'),true);
  assert.equal(colors.readColorMode(),'color');
  assert.equal(distance.readDistancePalette(),'classic');
  assert.equal(nationwide.readNationwideMapEnabled(),false);
  assert.equal(storage.get('oos_color_mode'),'blue');
  assert.equal(storage.get('oos_distance_palette'),'sunset');
  assert.equal(storage.get('oos_nationwide_map_enabled'),'1');
  await access.setProTestingPlan('elite');
  assert.equal(colors.readColorMode(),'blue');
  assert.equal(distance.readDistancePalette(),'sunset');
  assert.equal(nationwide.readNationwideMapEnabled(),true);
  expiresAt = Date.now() - 1;
  await access.refreshPro();
  elite = false;
  await assert.rejects(colors.writeColorMode('green'), /OOS Elite/);
  assert.equal(storage.get('oos_color_mode'), 'blue');
  expiresAt = null;
  await access.setProTestingPlan('free');
  assert(events.includes('oos:pro-tier-changed'));
  for (const pending of ['cancelled','pending'] as const) {
    outcome = pending;
    assert.equal(await access.purchasePro(),pending);
    assert.equal(access.proSnapshot().pro,false);
  }
  await access.purchasePro('live.outofsight.elite.monthly.support50');
  assert.equal(purchases.at(-1),'live.outofsight.elite.monthly.support50');
  const purchaseCount = purchases.length;
  await assert.rejects(access.purchasePro('live.outofsight.elite.monthly.support500'), /unavailable/);
  assert.equal(purchases.length,purchaseCount);
  pro = true;
  await access.restorePro();
  assert.equal(access.proSnapshot().pro,true);
  fails = true;
  await assert.rejects(access.requirePro('elite'),/Unavailable/);
  // StoreKit outages cannot block any free feature, including starting a ride.
  await rides.startRideRecording();
  await live.startLiveTracking();
  await assert.rejects(colors.writeColorMode('green'),/Unavailable/);
  await assert.rejects(distance.writeDistancePalette('ocean'),/Unavailable/);
  await assert.rejects(nationwide.writeNationwideMapEnabled(true),/Unavailable/);
  // Returning to free defaults is always possible, even with StoreKit offline.
  await colors.writeColorMode('color');
  await distance.writeDistancePalette('classic');
  await nationwide.writeNationwideMapEnabled(false);
  assert.equal(await access.requirePro('notifications'),true);
  await live.stopLiveTracking();
  await rides.finishRideRecording('saved');
});
