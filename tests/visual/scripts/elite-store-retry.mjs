// Exercise the real paywall with unavailable, failed, and recovered StoreKit responses.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { webkit, expect } = await import(process.env.OOS_PLAYWRIGHT_MODULE ?? '@playwright/test');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = await mkdtemp(path.join(tmpdir(), 'oos-store-retry-'));
await build({ bundle: true, outfile: path.join(out, 'test.js'), platform: 'browser', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_OOS_MEMBERSHIP_PREVIEW': '"false"', 'process.env.NEXT_PUBLIC_OOS_MEMBERSHIP_ENABLED': '"true"' }, alias: { '@': root },
  plugins: [{name:'fixture-links',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'tsx',resolveDir:root,contents:'import React from \"react\"; export default function Link({prefetch,...props}){return <a {...props}/>;}'}));}}],
  stdin: { resolveDir: root, loader: 'tsx', contents: `
    async function run() {
      window.CapacitorCustomPlatform={name:'ios'};
      const {registerPlugin}=await import('@capacitor/core');
      const fixture=window.storeTest={disconnected:new URLSearchParams(location.search).has('testing'),available:false,fail:false,calls:0,purchases:0,closed:0,elite:false,outcome:'pending',products:undefined,lastProduct:null};
      const status=()=>({ready:true,pro:fixture.elite,elite:fixture.elite,development:fixture.disconnected,storeDisconnected:fixture.disconnected,testingPlan:fixture.disconnected?(fixture.elite?'elite':'free'):'store',productAvailable:fixture.available,productError:fixture.available?null:'Apple has not returned Elite.',products:fixture.products,displayPrice:fixture.available?'$9.99':null,expiresAt:null});
      registerPlugin('OOSPro',{ios:{
        status:async()=>{fixture.calls++;if(fixture.fail)throw new Error('App Store connection failed.');return status();},
        purchase:async(options)=>{fixture.lastProduct=options.productId;fixture.purchases++;if(fixture.fail)throw new Error('App Store connection failed.');if(!fixture.available || (fixture.products && !fixture.products.some(p=>p.productId===options.productId)))throw new Error('This monthly amount is unavailable from the App Store.');return {...status(),outcome:fixture.outcome};},
        restore:async()=>status(),
        setTestingPlan:async({plan})=>{if(fixture.fail)throw new Error('Testing activation unavailable.');fixture.elite=plan==='elite';return status();}
      }});
      const {refreshPro}=await import('./lib/pro-access');window.storeRefresh=refreshPro;
      if(!new URLSearchParams(location.search).has('unready'))await refreshPro();
      const {createRoot}=await import('react-dom/client');
      const {ProDetails}=await import('./components/ProAccess');
      const {default:Settings}=await import('./mobile/frontend/Settings');
      createRoot(document.getElementById('root')).render(new URLSearchParams(location.search).has('settings')?<Settings/>:<ProDetails onClose={()=>fixture.closed++}/>);
    }run();
  ` }, logLevel: 'silent' });
const server=createServer(async(req,res)=>{
  if(req.url==='/test.js'){res.setHeader('content-type','application/javascript');res.end(await readFile(path.join(out,'test.js')));}
  else if(req.url==='/style.css'){res.setHeader('content-type','text/css; charset=utf-8');res.end(await readFile(path.join(root,'app/globals.css')));}
  else{res.setHeader('content-type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><style>body{margin:0;background:#10110e;color:#f5f2e8;font-family:Arial;--ss-alert:#f6c431;--font-ui:Arial}#root{padding:24px;max-width:430px;margin:auto}button{font:inherit}</style><div id="root"></div><script src="/test.js"></script>');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await webkit.launch();
try {
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const url=`http://127.0.0.1:${server.address().port}`;
  await page.goto(url);
  const retry=page.getByRole('button',{name:'Retry App Store'});
  await expect(retry).toHaveCount(0);
  const subscribe=page.getByRole('button',{name:'Subscribe to Elite',exact:true});
  await expect(subscribe).toBeEnabled();
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveCount(0);
  await expect(page.getByText('Prices unavailable',{exact:true})).toHaveCount(0);
  await expect(page.locator('.ss-elite-pricing')).toHaveCount(0);
  assert.equal(await page.evaluate(()=>window.storeTest.purchases),0);
  await subscribe.click();
  assert.equal(await page.evaluate(()=>window.storeTest.purchases),1,'Unavailable cached pricing must reach the native purchase method');
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveText('This monthly amount is unavailable from the App Store.');
  await expect(subscribe).toBeEnabled();
  await page.evaluate(()=>window.storeTest.fail=true);
  await subscribe.click();
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveText('App Store connection failed.');
  await expect(subscribe).toBeEnabled();
  await page.goto(url);
  await page.evaluate(async()=>{window.storeTest.fail=true;try{await window.storeRefresh();}catch{};});
  await expect(retry).toHaveCount(0);
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveCount(0);
  await page.evaluate(()=>window.storeTest.fail=false);
  await page.evaluate(async()=>{window.storeTest.available=true;await window.storeRefresh();});
  const purchase=page.getByRole('button',{name:'$9.99/month',exact:true});
  await expect(purchase).toBeEnabled();
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveCount(0);
  assert.equal(await page.evaluate(()=>window.storeTest.purchases),0,'Background price recovery must not begin a purchase');
  await purchase.click();
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveText('Your purchase is awaiting approval.');
  assert.equal(await page.evaluate(()=>window.storeTest.closed),0);
  await page.evaluate(()=>window.storeTest.outcome='cancelled');
  await purchase.click();
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveCount(0);
  assert.equal(await page.evaluate(()=>window.storeTest.closed),0);
  await page.evaluate(()=>{window.storeTest.outcome=undefined;window.storeTest.elite=true;});
  await purchase.click();
  await expect(page.getByRole('button',{name:'Manage Subscription'})).toBeVisible();
  assert.equal(await page.evaluate(()=>window.storeTest.closed),1);
  await page.goto(url+'?unready');
  await expect(retry).toHaveCount(0);
  await expect(subscribe).toBeEnabled();
  await subscribe.click();
  assert.equal(await page.evaluate(()=>window.storeTest.purchases),1,'Unready status must reach native checkout');
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveText('This monthly amount is unavailable from the App Store.');
  await page.goto(url+'?unready');
  await page.evaluate(()=>window.storeRefresh());
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveCount(0);
  await expect(page.getByText('Prices unavailable',{exact:true})).toHaveCount(0);
  await expect(page.locator('.ss-elite-pricing')).toHaveCount(0);
  assert.equal(await page.evaluate(()=>window.storeTest.calls),1,'Unready membership recovers through refresh');
  // The slider must pass the exact selected product, including after a refresh.
  await page.evaluate(async()=>{
    window.storeTest.available=true;
    window.storeTest.products=[9.99,15,20,25,30,35,40,45,50].map(price=>({
      productId:'live.outofsight.elite.monthly'+(price===9.99?'':'.support'+price),price,displayPrice:'$'+price.toFixed(2)
    }));
  });
  await page.evaluate(()=>window.storeRefresh());
  const slider=page.getByRole('slider',{name:'Choose your monthly amount'});
  await expect(slider).toBeEnabled();
  await expect(slider).toHaveAttribute('aria-valuetext','$9.99 per month');
  await slider.focus();await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext','$50.00 per month');
  await page.setViewportSize({width:390,height:844});
  await mkdir(path.join(root,'artifacts/elite-price-slider'),{recursive:true});
  await page.screenshot({path:path.join(root,'artifacts/elite-price-slider/monthly-50.png'),fullPage:true});
  await page.getByRole('button',{name:'$50.00/month',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.storeTest.lastProduct),'live.outofsight.elite.monthly.support50');
  const purchaseCount=await page.evaluate(()=>window.storeTest.purchases);
  await page.evaluate(async()=>{
    window.storeTest.savedProducts=window.storeTest.products;
    window.storeTest.products=window.storeTest.products.slice(0,-1);
    await window.storeRefresh();
  });
  await expect(retry).toHaveCount(0);
  await expect(subscribe).toBeEnabled();
  await subscribe.click();
  assert.equal(await page.evaluate(()=>window.storeTest.purchases),purchaseCount+1);
  assert.equal(await page.evaluate(()=>window.storeTest.lastProduct),'live.outofsight.elite.monthly.support50','Unavailable selected amount must never fall back to a different product');
  await expect(page.locator('.ss-ride-error[role=status]')).toHaveText('This monthly amount is unavailable from the App Store.');
  await expect(subscribe).toBeEnabled();
  await page.evaluate(async()=>{window.storeTest.products=window.storeTest.savedProducts;await window.storeRefresh();});
  await slider.focus();await slider.press('Home');await slider.press('ArrowRight');
  await page.getByRole('button',{name:'$15.00/month',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.storeTest.lastProduct),'live.outofsight.elite.monthly.support15');
  await slider.focus();await slider.press('Home');
  await page.getByRole('button',{name:'$9.99/month',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.storeTest.lastProduct),'live.outofsight.elite.monthly');
  await page.goto(url+'?testing');
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Restore Purchases'})).toHaveCount(0);
  await expect(page.getByText(/Renews automatically/)).toHaveCount(0);
  const activate=page.getByRole('button',{name:'Activate Elite Testing',exact:true});
  await expect(activate).toBeEnabled();
  await page.evaluate(()=>window.storeTest.fail=true);
  await activate.click();
  await expect(page.getByRole('status')).toHaveText('Testing activation unavailable.');
  assert.equal(await page.evaluate(()=>window.storeTest.elite),false);
  await page.evaluate(()=>window.storeTest.fail=false);
  await activate.click();
  await expect(page.getByText('Elite testing active',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Switch to Free',exact:true}).click();
  await expect(activate).toBeEnabled();
  assert.equal(await page.evaluate(()=>window.storeTest.elite),false);
  assert.equal(await page.evaluate(()=>window.storeTest.purchases),0);
  await page.screenshot({path:path.join(root,'artifacts/elite-price-slider/store-disconnected-testing.png'),fullPage:true});
  await page.goto(url+'?testing&settings');
  await expect(page.getByRole('link',{name:'Elite Settings Elite',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Elite Settings Elite',exact:true})).toHaveAttribute('href','/settings/elite');
  await page.screenshot({path:path.join(root,'artifacts/elite-price-slider/testing-settings-menu.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('PASS: StoreKit retry and pricing, tester activation/free switching without checkout, failure recovery, and Elite Settings navigation in non-preview Elite builds');
} finally {
  await browser.close();await new Promise(resolve=>server.close(resolve));await rm(out,{recursive:true,force:true});
}
