// Exercise the real AWS rider subscription with virtual time and synthetic data.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const { webkit } = await import(process.env.OOS_PLAYWRIGHT_MODULE ?? '@playwright/test');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const bundle = await build({bundle:true,write:false,platform:'browser',format:'iife',
  stdin:{resolveDir:root,loader:'ts',contents:`
    import {subscribeRiders} from './lib/rider-feed';
    const f=window.riderTiming={requests:[],emissions:[],offline:false};
    f.rider={id:'11111111-1111-4111-8111-111111111111',username:'TimingTest',icon:'eye',
      lat:47.5,lon:-122.3,version:1,capturedAt:Date.now(),expiresAt:Date.now()+45000,
      distanceMeters:1000,durationSeconds:60};
    window.fetch=async()=>{f.requests.push(Date.now());if(f.offline)throw Error('offline');
      return Response.json({riders:[f.rider],serverTime:Date.now()});};
    f.stop=subscribeRiders({west:-123,east:-121,south:47,north:48},riders=>
      f.emissions.push({time:Date.now(),riders:riders.map(r=>({...r}))}));
    f.startWide=()=>{
      const now=Date.now();
      const west={...f.rider,capturedAt:now,expiresAt:now+45000};
      const east={...west,id:'22222222-2222-4222-8222-222222222222',username:'EastRider',lon:-114};
      window.fetch=async(url)=>{
        const query=new URL(url,location.href==='about:blank'?'https://fixture.invalid':location.href).searchParams;
        if(Number(query.get('west'))===-124) return Response.json({riders:f.clearWest?[]:[west],serverTime:Date.now()});
        return f.clearWest?new Response(null,{status:503}):Response.json({riders:[east],serverTime:Date.now()});
      };
      f.stop=subscribeRiders([{west:-124,east:-116,south:47,north:48},{west:-116,east:-110,south:47,north:48}],riders=>{
        f.wide=riders.map(r=>r.username).sort();
      });
    };
  `},plugins:[{name:'isolated-transport',setup(build){
    build.onResolve({filter:/^\.\/(backend-realtime|apple-backend|rider-profile-client)$/},args=>({path:args.path,namespace:'fixture'}));
    build.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'js',contents:
      args.path.endsWith('backend-realtime')?'export const createBackendRealtimeClient=()=>null;':
      args.path.endsWith('apple-backend')?'export const IOS_BUILD=true;export const usesAppleBackend=()=>true;':
      'export const ridersBackendURL="/unused";'}));
  }}],logLevel:'silent'});
const browser=await webkit.launch();
try {
  const page=await browser.newPage();
  await page.clock.install({time:new Date('2026-12-06T20:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-06T20:00:01Z'));
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.waitForFunction(()=>window.riderTiming.emissions.length===1);
  await page.clock.runFor(9999);
  assert.equal(await page.evaluate(()=>window.riderTiming.requests.length),1,'No intermediate polls');
  assert.equal(await page.evaluate(()=>window.riderTiming.emissions.length),1,'Expiry checks do not redraw unchanged riders');
  await page.clock.runFor(1);
  assert.equal(await page.evaluate(()=>window.riderTiming.requests.length),2,'Refresh at ten seconds');
  assert.equal(await page.evaluate(()=>window.riderTiming.emissions.length),1,'Identical snapshot does not redraw');
  await page.evaluate(()=>{const f=window.riderTiming;f.rider={...f.rider,version:2,distanceMeters:2000,durationSeconds:80,capturedAt:Date.now(),expiresAt:Date.now()+45000};});
  await page.clock.runFor(10000);
  assert.equal(await page.evaluate(()=>window.riderTiming.emissions.at(-1).riders[0].distanceMeters),2000,'Changed trip totals arrive on the next refresh');
  const times=await page.evaluate(()=>window.riderTiming.requests);
  assert.deepEqual(times.map(t=>t-times[0]),[0,10000,20000]);
  await page.evaluate(()=>window.riderTiming.offline=true);
  await page.clock.runFor(36000);
  assert.equal(await page.evaluate(()=>window.riderTiming.emissions.at(-1).riders.length),0,'Expired rider disappears promptly even offline');
  await page.evaluate(()=>window.riderTiming.stop());
  const stopped=await page.evaluate(()=>window.riderTiming.requests.length);
  await page.clock.runFor(30000);
  assert.equal(await page.evaluate(()=>window.riderTiming.requests.length),stopped,'Unsubscribing stops polling');
  await page.evaluate(()=>window.riderTiming.startWide());
  await page.waitForFunction(()=>window.riderTiming.wide?.length===2);
  assert.deepEqual(await page.evaluate(()=>window.riderTiming.wide),['EastRider','TimingTest']);
  await page.evaluate(()=>window.riderTiming.clearWest=true);
  await page.clock.runFor(10000);
  await page.waitForFunction(()=>window.riderTiming.wide?.length===1);
  assert.deepEqual(await page.evaluate(()=>window.riderTiming.wide),['EastRider'],'A missing rider clears only from a successfully refreshed area');
  await page.evaluate(()=>window.riderTiming.stop());
  console.log('PASS rider feed: ten-second refresh, deduplication, trip totals, offline expiry, cleanup, and partial wide-view refresh');
} finally {await browser.close();}
