// Real settings and access code, mocked native billing/preferences; no purchases.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { webkit } = await import(process.env.OOS_PLAYWRIGHT_MODULE ?? "@playwright/test");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const out = await mkdtemp(path.join(tmpdir(), "oos-elite-settings-"));
await build({ bundle: true, outfile: path.join(out, "test.js"), platform: "browser", jsx: "automatic",
  external: ["/fonts/*", "/icons/*"],
  define: { "process.env.NODE_ENV": '"production"' }, alias: { "@": root },
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import './app/globals.css';
    async function run() {
      window.CapacitorCustomPlatform={name:'ios'};
      const {registerPlugin}=await import('@capacitor/core');
      const parameters=new URLSearchParams(location.search);
      const fixture=window.eliteSettings={elite:parameters.get('elite')==='1',statusReady:parameters.get('wait')!=='1',configurations:[],nationwideRequests:0};
      fixture.verificationPending=parameters.get('syncPending')==='1';
      for(const [key,value] of Object.entries({oos_app_intro_seen_v1:parameters.get('intro')==='1'?'0':'1',oos_color_mode:'green',oos_distance_palette:'ocean',oos_nationwide_map_enabled:'1'})) localStorage.setItem(key,value);
      if(parameters.get('legacyProfile')==='1') localStorage.setItem('oos_rider_server_profile',JSON.stringify({elite:true,eliteUntil:Date.now()+3600000}));
      registerPlugin('Preferences',{ios:{get:async({key})=>({value:localStorage.getItem(key)}),set:async({key,value})=>localStorage.setItem(key,value),remove:async({key})=>localStorage.removeItem(key)}});
      registerPlugin('OOSPro',{ios:{status:async()=>{
        if(!fixture.statusReady)await new Promise(resolve=>fixture.releaseStatus=()=>{fixture.statusReady=true;resolve();});
        return {ready:true,enabled:true,pro:fixture.elite,elite:fixture.elite,development:false,testingPlan:'store',productAvailable:true,displayPrice:'$9.99',expiresAt:fixture.elite?Date.now()+3600000:null,appearanceVerificationPending:fixture.verificationPending};
      }}});
      registerPlugin('OOSLiveTracking',{ios:{configure:async options=>fixture.configurations.push(options)}});
      const {initializeDevicePreferences}=await import('./lib/device-preferences');
      await initializeDevicePreferences();
      const {refreshPro,proSnapshot}=await import('./lib/pro-access');
      fixture.status=proSnapshot;
      fixture.changePlan=async elite=>{fixture.elite=elite;fixture.verificationPending=false;await refreshPro();};
      const intro=await import('./lib/app-intro');
      fixture.finishIntro=async()=>{intro.setAppIntroActive(true);await intro.markAppIntroSeen();};
      fixture.closeIntro=()=>intro.setAppIntroActive(false);
      const {createRoot}=await import('react-dom/client');
      const {ProProvider}=await import('./components/ProAccess');
      const {ThemeController}=await import('./components/ThemeController');
      const {LiveTrackingPreferenceSync}=await import('./components/LiveTrackingPreferenceSync');
      const {ColorModeSetting}=await import('./components/ColorModeSetting');
      const {DistanceColorSetting}=await import('./components/DistanceColorSetting');
      const {NationwideMapSetting}=await import('./components/NationwideMapSetting');
      const {useNationwideMapEnabled}=await import('./lib/hooks/useNationwideMapEnabled');
      const {useNationwideMapAircraft}=await import('./lib/hooks/useNationwideMapAircraft');
      window.fetch=async()=>{fixture.nationwideRequests++;return new Response('',{status:503});};
      function MapDemand(){useNationwideMapAircraft(useNationwideMapEnabled());return null;}
      createRoot(document.getElementById('root')).render(<ProProvider><ThemeController/><LiveTrackingPreferenceSync/><MapDemand/><NationwideMapSetting/><ColorModeSetting/><DistanceColorSetting/></ProProvider>);
    }
    run();
  ` }, logLevel: "silent" });
const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/test.css"><style>body{margin:0;padding:16px;background:#050607}#root{display:grid;gap:16px}</style></head><body><div id="root"></div><script src="/test.js"></script></body></html>';
const server = createServer(async (req,res) => {
  if(["/fonts/manrope/Manrope-Variable.ttf", "/fonts/space-grotesk/SpaceGrotesk-Regular.ttf"].includes(req.url)) {
    res.setHeader("content-type","font/ttf");res.end(await readFile(path.join(root,"public",req.url)));
  } else if(req.url === "/test.js" || req.url === "/test.css") {
    res.setHeader("content-type",req.url.endsWith(".js")?"application/javascript":"text/css");
    res.end(await readFile(path.join(out,req.url.slice(1))));
  } else {res.setHeader("content-type","text/html");res.end(html);}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await webkit.launch();
try {
  const page=await browser.newPage({viewport:{width:Number(process.env.OOS_SETTINGS_WIDTH ?? 390),height:844}});
  await page.clock.install();
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.locator('.ss-color-mode-row').waitFor();
  await page.waitForFunction(()=>window.eliteSettings.configurations.length>0);
  const welcome=page.getByRole('dialog',{name:'Out Of Sight Membership'});
  await welcome.waitFor();
  assert((await welcome.innerText()).includes('$9.99/month'));
  if(process.env.OOS_WELCOME_SCREENSHOT) {
    await mkdir(path.dirname(process.env.OOS_WELCOME_SCREENSHOT),{recursive:true});
    await page.screenshot({path:process.env.OOS_WELCOME_SCREENSHOT});
  }
  await welcome.getByRole('button',{name:'Not now',exact:true}).click();
  await welcome.waitFor({state:'detached'});
  await page.waitForFunction(()=>localStorage.getItem('oos_elite_welcome_seen_v1')==='1');
  await page.evaluate(()=>window.eliteSettings.changePlan(false));
  await page.clock.runFor(31000);
  assert.equal(await page.getByRole('dialog').count(),0,'Refreshing membership cannot reopen the welcome panel');
  await page.reload();
  await page.waitForFunction(()=>window.eliteSettings?.status().ready&&window.eliteSettings.configurations.length>0);
  assert.equal(await page.getByRole('dialog').count(),0,'A fresh JS session/app reload remembers the first presentation');
  assert.equal(await page.locator('.ss-elite-badge').count(),3);
  assert.equal(await page.getByRole('switch').isChecked(),false);
  assert.deepEqual(await page.evaluate(()=>[document.body.dataset.colorMode,document.body.dataset.distancePalette]),['color','classic']);
  assert.equal(await page.evaluate(()=>window.eliteSettings.nationwideRequests),0,'A saved nationwide preference cannot fetch nationwide data for Free');
  for(const control of [page.getByRole('switch'),page.locator('.ss-color-mode-row'),page.locator('.ss-distance-color-row')]) {
    await control.click();
    const paywall=page.getByRole('dialog',{name:'Out Of Sight Membership'});
    await paywall.waitFor();
    for(const benefit of ['Nationwide Map','Color Mode','Distance colors']) assert((await paywall.innerText()).includes(benefit));
    await page.keyboard.press('Escape');
    await paywall.waitFor({state:'detached'});
  }
  if(process.env.OOS_SETTINGS_SCREENSHOT) {
    await mkdir(path.dirname(process.env.OOS_SETTINGS_SCREENSHOT),{recursive:true});
    await page.screenshot({path:process.env.OOS_SETTINGS_SCREENSHOT});
  }
  await page.evaluate(()=>window.eliteSettings.changePlan(true));
  await page.waitForFunction(()=>document.body.dataset.colorMode==='green'&&document.body.dataset.distancePalette==='ocean'&&window.eliteSettings.nationwideRequests===1);
  assert.equal(await page.getByRole('switch').isChecked(),true);
  assert.equal(await page.locator('.ss-elite-badge').count(),0);
  await page.locator('.ss-color-mode-row').click();
  await page.getByRole('dialog',{name:'Color Mode',exact:true}).waitFor();
  await page.getByRole('button',{name:'Blue',exact:true}).click();
  await page.waitForFunction(()=>document.body.dataset.colorMode==='blue');
  await page.locator('.ss-distance-color-row').click();
  await page.getByRole('dialog',{name:'Distance colors',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sunset',exact:true}).click();
  await page.waitForFunction(()=>document.body.dataset.distancePalette==='sunset');
  // Expiry while a selector is already open closes it and resets applied values.
  await page.locator('.ss-color-mode-row').click();
  await page.evaluate(()=>window.eliteSettings.changePlan(false));
  await page.getByRole('dialog').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.body.dataset.colorMode==='color'&&document.body.dataset.distancePalette==='classic');
  assert.equal(await page.getByRole('switch').isChecked(),false);
  assert.deepEqual(await page.evaluate(()=>{const f=window.eliteSettings.configurations.at(-1);return [f.colorMode,f.distancePalette];}),['color','classic'],'Native Live Activity receives free defaults after expiry');
  assert.deepEqual(await page.evaluate(()=>['oos_color_mode','oos_distance_palette','oos_nationwide_map_enabled'].map(key=>localStorage.getItem(key))),['blue','sunset','1'],'Expiry preserves saved Elite choices');
  await page.clock.runFor(16000);
  assert.equal(await page.evaluate(()=>window.eliteSettings.nationwideRequests),1,'Expiry stops nationwide polling');
  await page.evaluate(()=>window.eliteSettings.changePlan(true));
  await page.waitForFunction(()=>document.body.dataset.colorMode==='blue'&&document.body.dataset.distancePalette==='sunset');
  assert.equal(await page.getByRole('switch').isChecked(),true);
  assert.deepEqual(errors,[]);
  const member=await browser.newPage();
  await member.goto(`http://127.0.0.1:${server.address().port}/?elite=1`);
  await member.waitForFunction(()=>localStorage.getItem('oos_elite_welcome_seen_v1')==='1');
  assert.equal(await member.getByRole('dialog').count(),0,'Existing Elite members never receive the automatic promotion');
  await member.waitForFunction(()=>Number(localStorage.getItem('oos_color_mode_elite_until'))>Date.now());
  await member.goto(`http://127.0.0.1:${server.address().port}/?wait=1&syncPending=1`);
  await member.waitForFunction(()=>typeof window.eliteSettings?.releaseStatus==='function'&&document.body.dataset.colorMode==='green');
  assert.equal(await member.evaluate(()=>window.eliteSettings.status().ready),false,'The appearance loads while billing is still pending');
  assert.equal(await member.evaluate(()=>window.eliteSettings.nationwideRequests),0,'Cached appearance grants no additional Elite access');
  await member.evaluate(()=>window.eliteSettings.releaseStatus());
  await member.waitForFunction(()=>window.eliteSettings.status().appearanceVerificationPending);
  assert.equal(await member.evaluate(()=>document.body.dataset.colorMode),'green','An unavailable verifier does not discard the remembered appearance');
  await member.evaluate(()=>window.eliteSettings.changePlan(false));
  await member.waitForFunction(()=>document.body.dataset.colorMode==='color'&&localStorage.getItem('oos_color_mode_elite_until')==='0');
  await member.locator('.ss-elite-badge').first().waitFor();
  assert.equal(await member.getByRole('dialog').count(),0,'A later expiry does not count as a first visit');
  await member.goto(`http://127.0.0.1:${server.address().port}/?wait=1`);
  await member.waitForFunction(()=>typeof window.eliteSettings?.releaseStatus==='function'&&document.body.dataset.colorMode==='color');
  await member.close();
  const upgraded=await browser.newPage();
  await upgraded.goto(`http://127.0.0.1:${server.address().port}/?wait=1&legacyProfile=1`);
  await upgraded.waitForFunction(()=>typeof window.eliteSettings?.releaseStatus==='function'&&document.body.dataset.colorMode==='green');
  await upgraded.close();
  console.log('PASS remembered Color Mode paints before verification and resets after a confirmed downgrade');
  const waiting=await browser.newPage();
  await waiting.goto(`http://127.0.0.1:${server.address().port}/?wait=1`);
  await waiting.waitForFunction(()=>typeof window.eliteSettings?.releaseStatus==='function');
  assert.equal(await waiting.getByRole('dialog').count(),0,'Wait for membership status before promoting Elite');
  await waiting.evaluate(()=>window.eliteSettings.releaseStatus());
  await waiting.getByRole('dialog',{name:'Out Of Sight Membership'}).waitFor();
  await waiting.close();
  const introduction=await browser.newPage();
  await introduction.goto(`http://127.0.0.1:${server.address().port}/?intro=1`);
  await introduction.locator('.ss-elite-badge').first().waitFor();
  await introduction.waitForTimeout(200);
  assert.equal(await introduction.getByRole('dialog').count(),0,'First-use introduction precedes membership promotion');
  await introduction.evaluate(()=>window.eliteSettings.finishIntro());
  await introduction.waitForTimeout(200);
  assert.equal(await introduction.getByRole('dialog').count(),0,'Promotion waits until the introduction closes');
  await introduction.evaluate(()=>window.eliteSettings.closeIntro());
  await introduction.getByRole('dialog',{name:'Out Of Sight Membership'}).waitFor();
  await introduction.close();
  console.log('PASS introduction defers membership promotion until dismissal');
  console.log('PASS Elite display settings: locked controls/paywalls, saved-preference protection, Elite editing, expiry, nationwide polling cleanup, native color synchronization and restored choices');
  console.log('PASS Elite welcome: first presentation, Not now, no refresh/relaunch repeat, existing-member suppression and delayed membership status');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));await rm(out,{recursive:true,force:true});}
