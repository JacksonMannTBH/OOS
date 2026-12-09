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
await build({ bundle: true, outfile: path.join(out, "test.js"), platform: "browser", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_OOS_TEST_RIDER": JSON.stringify(String(testRider)) }, alias: { "@": root },
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import {createRoot} from 'react-dom/client';
    import maplibregl from 'maplibre-gl';
    import 'maplibre-gl/dist/maplibre-gl.css';
    import {RiderLayer} from './components/RiderLayer';
    import {RIDER_MAX_MAP_ZOOM} from './lib/rider-sharing';
    import {DINKIE_RIDER_ICONS} from './lib/elite-rider-icons';
    const fixture=window.riderZoom={subscriptions:[],maxZoom:RIDER_MAX_MAP_ZOOM,icons:DINKIE_RIDER_ICONS};
    const map=fixture.map=new maplibregl.Map({container:'map',center:[-122.3,47.5],zoom:12,
      style:{version:8,sources:{},layers:[]},attributionControl:false,renderWorldCopies:false});
    const root=createRoot(document.getElementById('root'));
    fixture.enable=enabled=>root.render(<RiderLayer map={map} enabled={enabled}/>);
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
const riderCSS=(await readFile(path.join(root,'app/globals.css'),'utf8')).match(/^\.ss-rider[^\n]+/gm).join('\n');
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/test.css"><style>body{margin:0}#map{position:absolute;inset:0}${riderCSS}</style></head><body><div id="map"></div><div id="root"></div><script src="/test.js"></script></body></html>`;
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
  const measurements=await page.evaluate(()=>{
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
    f.map.jumpTo({zoom:6});const wide=measure();
    f.map.jumpTo({zoom:10.5});const close=measure();
    f.map.jumpTo({zoom:9});
    return {icons,wide,normal,close};
  });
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
  await page.evaluate(()=>window.riderZoom.map.jumpTo({zoom:5.99}));
  await page.waitForTimeout(400);
  assert.equal(await page.locator(".ss-rider-marker").count(),0,"Very wide map keeps its existing minimum zoom cutoff");
  await page.evaluate(()=>window.riderZoom.map.jumpTo({zoom:6}));
  await page.getByRole("button",{name:/Rider RiderOne/}).waitFor();
  await page.evaluate(()=>window.riderZoom.enable(false));
  await page.waitForFunction(()=>!document.querySelector('.ss-rider-marker')&&window.riderZoom.subscriptions.every(s=>!s.active));
  assert.deepEqual(errors,[]);
  console.log(`PASS rider zoom (test rider ${testRider?'on':'off'}): all artwork centered, zoom sizing, tap targets, cutoff, stopped updates, stale callbacks, animated zoom, restore and cleanup`);
} finally { await browser.close();await new Promise(resolve=>server.close(resolve));await rm(out,{recursive:true,force:true}); }
