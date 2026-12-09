// Real MapLibre / React rider layer, synthetic riders, no live backend or GPS.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, webkit } = await import(process.env.OOS_PLAYWRIGHT_MODULE ?? "@playwright/test");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const out = await mkdtemp(path.join(tmpdir(), "oos-rider-zoom-"));
const testRider = process.env.OOS_TEST_RIDER === "1";
await build({ bundle: true, outfile: path.join(out, "test.js"), platform: "browser", format: "esm", jsx: "automatic",
  external: ["/fonts/*", "/icons/*"],
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_OOS_TEST_RIDER": JSON.stringify(String(testRider)) }, alias: { "@": root },
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import {createRoot} from 'react-dom/client';
    import {registerPlugin} from '@capacitor/core';
    import maplibregl from 'maplibre-gl';
    import 'maplibre-gl/dist/maplibre-gl.css';
    import './app/globals.css';
    import {RIDER_MIN_MAP_ZOOM,RIDER_MAX_MAP_ZOOM,validRiderBounds} from './lib/rider-sharing';
    import {DINKIE_RIDER_ICONS} from './lib/elite-rider-icons';
    const fixture=window.riderZoom={subscriptions:[],minZoom:RIDER_MIN_MAP_ZOOM,maxZoom:RIDER_MAX_MAP_ZOOM,validRiderBounds,icons:DINKIE_RIDER_ICONS,purchases:0};
    registerPlugin('OOSPro',{ios:{
      status:async()=>({ready:true,pro:false,elite:false,development:false,testingPlan:'store',productAvailable:false,displayPrice:null,expiresAt:null}),
      purchase:async()=>{fixture.purchases++;throw new Error('Unexpected purchase');}
    }});
    const {RiderLayer}=await import('./components/RiderLayer');
    const {ProProvider}=await import('./components/ProAccess');
    const map=fixture.map=new maplibregl.Map({container:'map',center:[-122.3,47.5],zoom:12,
      style:{version:8,sources:{},layers:[]},attributionControl:false,renderWorldCopies:false});
    const root=createRoot(document.getElementById('root'));
    fixture.enable=enabled=>root.render(<ProProvider><RiderLayer map={map} enabled={enabled}/></ProProvider>);
    map.on('load',()=>{fixture.enable(true);fixture.loaded=true;});
  ` },
  plugins: [{ name: "isolated-riders", setup(build) {
    build.onResolve({ filter: /^@\/lib\/(rider-feed|rider-profile-client)$/ }, args => ({ path: args.path, namespace: "fixture" }));
    build.onLoad({ filter: /rider-profile-client$/, namespace: "fixture" }, () => ({ contents: "export const ownRiderID=()=>null;", loader: "js" }));
    build.onLoad({ filter: /rider-feed$/, namespace: "fixture" }, () => ({ contents: `
      export function subscribeRiders(bounds, listener) {
        const item={bounds,listener,active:true};window.riderZoom.subscriptions.push(item);
        listener([{id:'11111111-1111-4111-8111-111111111111',username:'RiderOne',icon:'eye',lat:47.5,lon:-122.3,speedMps:10}]);
        return ()=>{item.active=false};
      }`, loader: "js" }));
  } }], logLevel: "silent" });
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/test.css"><style>body{margin:0}#map{position:absolute;inset:0}</style><script>window.CapacitorCustomPlatform={name:'ios'}</script></head><body><div id="map"></div><div id="root"></div><script type="module" src="/test.js"></script></body></html>`;
const server = createServer(async (req,res) => {
  if(req.url === "/test.js" || req.url === "/test.css") {
    res.setHeader("content-type",req.url.endsWith(".js")?"application/javascript":"text/css");
    res.end(await readFile(path.join(out,req.url.slice(1))));
  } else { res.setHeader("content-type","text/html");res.end(html); }
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await (process.env.OOS_WEBKIT === "1" ? webkit : chromium).launch();
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(()=>window.riderZoom?.loaded);
  await page.waitForTimeout(400);
  assert.equal(await page.locator(".ss-rider-marker").count(),0,"Initially close maps never show riders");
  assert.equal(await page.evaluate(()=>window.riderZoom.subscriptions.length),0);
  await page.evaluate(()=>window.riderZoom.map.jumpTo({zoom:9}));
  await page.getByRole("button",{name:/Rider RiderOne/}).waitFor();
  const measurements=await page.evaluate(preview=>{
    const f=window.riderZoom;
    const measure=()=>{
      const button=document.querySelector('[aria-label^="Rider RiderOne"]');
      const target=button.getBoundingClientRect(),box=button.querySelector('.ss-rider-marker__icon').getBoundingClientRect(),ink=button.querySelector('path').getBoundingClientRect();
      return {targetWidth:target.width,targetHeight:target.height,size:box.width,dx:Math.abs(ink.x+ink.width/2-box.x-box.width/2),dy:Math.abs(ink.y+ink.height/2-box.y-box.height/2)};
    };
    const icons=f.icons.map(icon=>{
      f.subscriptions.at(-1).listener([{id:'11111111-1111-4111-8111-111111111111',username:'RiderOne',icon:icon.id,lat:47.5,lon:-122.3,speedMps:10}]);
      return {id:icon.id,...measure()};
    });
    const normal=measure();
    // At lower zoom, the preview rider joins the measured rider's pin.
    f.map.jumpTo({zoom:preview?8.5:6});const wide=measure();
    f.map.jumpTo({zoom:10.5});const close=measure();
    f.map.jumpTo({zoom:9});
    return {icons,wide,normal,close};
  },testRider);
  for(const icon of measurements.icons) assert(icon.dx<.6&&icon.dy<.6,`${icon.id} artwork is centered inside its box`);
  assert(measurements.wide.size<measurements.normal.size&&measurements.normal.size<measurements.close.size,'Rider boxes shrink immediately as the map zooms out');
  for(const scale of ['wide','normal','close']) assert(measurements[scale].targetWidth===44&&measurements[scale].targetHeight===44,'Small icons retain a usable tap target');
  assert.equal(await page.getByRole("button",{name:/^Rider Test rider/}).count(),testRider?1:0,"Dummy rider requires explicit preview opt-in");
  assert.equal(await page.locator('.ss-rider-marker').first().textContent(),'', 'Names appear only inside the card');
  if(testRider) {
    await page.evaluate(()=>window.riderZoom.subscriptions[0].listener([]));
    assert.equal(await page.getByRole("button",{name:/^Rider Test rider/}).count(),1,"An empty live feed leaves the local test point available");
    await page.getByRole("button",{name:/^Rider Test rider/}).click();
  } else await page.getByRole("button",{name:/Rider RiderOne/}).click();
  await page.locator(".ss-rider-popup-shell").waitFor();
  assert.doesNotMatch(await page.locator('.ss-rider-popup-shell').innerText(),/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9-]{23}/i,'Internal profile IDs never appear in the rider card');
  assert.equal(await page.locator('.ss-rider-popup-shell .maplibregl-popup-close-button').count(),0,'Rider cards have no close cross');
  const membership=page.getByRole('dialog',{name:'Out Of Sight Membership'});
  async function openMembership(badge, keyboard=false) {
    if(keyboard) await badge.press('Enter');
    else await badge.click();
    await membership.waitFor();
    assert.equal(await page.evaluate(()=>window.riderZoom.purchases),0,'The badge opens membership without starting a purchase');
    await page.keyboard.press('Escape');
    await membership.waitFor({state:'detached'});
    assert.equal(await page.locator('.ss-rider-popup-shell').count(),1,'The rider card stays open after closing membership');
  }
  await openMembership(page.getByRole('button',{name:'Elite membership',exact:true}));
  if(testRider) {
    assert.match(await page.locator('.ss-rider-popup').textContent(),/Test rider.*Speed35 MPH.*Distance18\.4 mi.*Duration42 min/);
    if(process.env.OOS_RIDER_SCREENSHOT) {
      await mkdir(path.dirname(process.env.OOS_RIDER_SCREENSHOT),{recursive:true});
      await page.screenshot({path:process.env.OOS_RIDER_SCREENSHOT});
    }
  } else {
    assert.equal(await page.locator('.ss-rider-popup dd').filter({hasText:'—'}).count(),2,'Older riders show unknown totals instead of fabricated zeros');
    assert.match(await page.locator('.ss-rider-popup').innerText(),/22 MPH/,'Received live speed is converted to MPH');
    await page.evaluate(()=>{
      const subscription=window.riderZoom.subscriptions.find(s=>s.active);
      subscription.listener([{id:'11111111-1111-4111-8111-111111111111',username:'RiderOne',icon:'eye',lat:47.5,lon:-122.3,speedMps:0}]);
    });
    assert.match(await page.locator('.ss-rider-popup').innerText(),/0 MPH/,'A stationary rider still has a visible speed row');
    await page.evaluate(()=>{
      const subscription=window.riderZoom.subscriptions.find(s=>s.active);
      subscription.listener([{id:'11111111-1111-4111-8111-111111111111',username:'RiderOne',icon:'eye',lat:47.5,lon:-122.3}]);
    });
    assert.doesNotMatch(await page.locator('.ss-rider-popup').innerText(),/Speed|MPH/,'Withheld or invalid speed removes the previous value immediately');
  }
  await page.locator('.maplibregl-canvas').click({position:{x:15,y:15}});
  assert.equal(await page.locator('.ss-rider-popup-shell').count(),0,'Tapping outside closes the card');
  await page.getByRole("button",{name:testRider?/^Rider Test rider/:/Rider RiderOne/}).click();
  await page.locator('.ss-rider-popup-shell').waitFor();
  const hidden=await page.evaluate(()=>{
    const f=window.riderZoom;f.oldButton=document.querySelector('.ss-rider-marker');
    f.map.jumpTo({zoom:f.maxZoom});
    return {markers:document.querySelectorAll('.ss-rider-marker').length,popups:document.querySelectorAll('.ss-rider-popup-shell').length,active:f.subscriptions.filter(s=>s.active).length};
  });
  assert.deepEqual(hidden,{markers:0,popups:0,active:0},"Hide synchronously at the cutoff, including popup and subscription");
  await page.evaluate(()=>{
    const f=window.riderZoom;
    f.subscriptions[0].listener([{id:'late',username:'StaleRider',icon:'eye',lat:47.5,lon:-122.3}]);
    f.oldButton.click();
  });
  assert.equal(await page.locator(".ss-rider-marker,.ss-rider-popup-shell").count(),0,"Late updates and queued clicks cannot reveal hidden riders");
  const count=await page.evaluate(()=>window.riderZoom.subscriptions.length);
  await page.evaluate(()=>window.riderZoom.map.jumpTo({zoom:16}));
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(()=>window.riderZoom.subscriptions.length),count,"Close zoom never requests riders");
  await page.evaluate(()=>window.riderZoom.map.jumpTo({zoom:window.riderZoom.maxZoom-.01}));
  await page.getByRole("button",{name:/Rider RiderOne/}).waitFor();
  assert.equal(await page.evaluate(()=>window.riderZoom.subscriptions.filter(s=>s.active).length),1);
  await page.evaluate(()=>window.riderZoom.subscriptions[0].listener([{id:'late',username:'StaleRider',icon:'eye',lat:47.5,lon:-122.3}]));
  assert.equal(await page.getByRole("button",{name:/StaleRider/}).count(),0,"Old subscriptions stay invalid after zooming back out");
  await page.evaluate(()=>{
    const f=window.riderZoom;f.violations=[];
    f.check=()=>{if(f.map.getZoom()>=f.maxZoom&&document.querySelector('.ss-rider-marker,.ss-rider-popup-shell'))f.violations.push(f.map.getZoom())};
    f.map.on('zoom',f.check);f.map.easeTo({zoom:13,duration:800});
  });
  await page.waitForFunction(()=>!window.riderZoom.map.isMoving());
  assert.deepEqual(await page.evaluate(()=>window.riderZoom.violations),[],"Animated zoom never exposes a rider above the cutoff");
  await page.evaluate(()=>window.riderZoom.map.jumpTo({zoom:window.riderZoom.minZoom-.01}));
  await page.waitForTimeout(400);
  assert.equal(await page.locator(".ss-rider-marker").count(),0,"Riders disappear below the new minimum zoom");
  await page.evaluate(()=>window.riderZoom.map.jumpTo({zoom:5}));
  await page.locator(".ss-rider-marker").first().waitFor();
  assert(await page.evaluate(()=>{
    const f=window.riderZoom, tiles=f.subscriptions.find(s=>s.active).bounds;
    const view=f.map.getBounds();
    return tiles.length>1 && tiles.every(f.validRiderBounds) &&
      Math.min(...tiles.map(b=>b.west))<=view.getWest() && Math.max(...tiles.map(b=>b.east))>=view.getEast() &&
      Math.min(...tiles.map(b=>b.south))<=view.getSouth() && Math.max(...tiles.map(b=>b.north))>=view.getNorth();
  }),"At zoom 5, bounded requests cover the full phone viewport");
  if(!testRider) {
    await page.evaluate(()=>{
      const f=window.riderZoom;
      f.pair=[
        {id:'11111111-1111-4111-8111-111111111111',username:'RiderOne',icon:'eye',lat:47.5,lon:-122.3,speedMps:10},
        {id:'22222222-2222-4222-8222-222222222222',username:'RiderTwo',icon:'skull',lat:47.5,lon:-122.27},
      ];
      f.subscriptions.find(s=>s.active).listener(f.pair);
    });
    const group=page.getByRole('button',{name:'2 Elite riders',exact:true});
    assert.equal(await group.locator('.ss-rider-marker__count').innerText(),'2');
    assert.equal(await group.locator('.ss-rider-marker__icon').count(),2);
    const target = await group.boundingBox();
    const icons = group.locator('.ss-rider-marker__group');
    const frame = await icons.boundingBox();
    assert.deepEqual([target.width, target.height, frame.width, frame.height], [44, 44, 38, 18]);
    assert.equal(await icons.evaluate(el=>getComputedStyle(el).borderTopWidth), '0px');
    await group.click({position:{x:22,y:40}});
    const cards=page.locator('.ss-rider-popup');
    assert.equal(await cards.count(),2);
    const tip = await page.locator('.ss-rider-popup-shell.maplibregl-popup-anchor-bottom .maplibregl-popup-tip').boundingBox();
    assert(Math.abs(tip.x+tip.width/2-frame.x-frame.width/2)<1, 'Card connector is centered over the icons');
    assert(Math.abs(tip.y+tip.height-frame.y)<=2, 'Card connector reaches the icons');
    assert.match(await cards.nth(0).innerText(),/RiderOne[\s\S]*22 MPH/);
    assert.match(await cards.nth(1).innerText(),/RiderTwo/);
    assert.doesNotMatch(await cards.nth(1).innerText(),/Speed|MPH/);
    await openMembership(cards.nth(1).getByRole('button',{name:'Elite membership',exact:true}),true);
    if(process.env.OOS_RIDER_PAIR_SCREENSHOT) await page.screenshot({path:process.env.OOS_RIDER_PAIR_SCREENSHOT});
    const split=await page.evaluate(()=>{
      window.riderZoom.map.jumpTo({zoom:10.5});
      return [...document.querySelectorAll('.ss-rider-marker')].map(el=>el.getAttribute('aria-label'));
    });
    assert.deepEqual(split.sort(),['Rider RiderOne, 22 miles per hour','Rider RiderTwo']);
    assert.equal(await cards.count(),1,"An open group card follows its first rider when the pins separate");
  }
  await page.evaluate(()=>window.riderZoom.enable(false));
  await page.waitForFunction(()=>!document.querySelector('.ss-rider-marker')&&window.riderZoom.subscriptions.every(s=>!s.active));
  assert.deepEqual(errors,[]);
  console.log(`PASS rider zoom (test rider ${testRider?'on':'off'}): all artwork centered, zoom sizing, tap targets, cutoff, stopped updates, stale callbacks, animated zoom, restore and cleanup`);
} finally { await browser.close();await new Promise(resolve=>server.close(resolve));await rm(out,{recursive:true,force:true}); }
