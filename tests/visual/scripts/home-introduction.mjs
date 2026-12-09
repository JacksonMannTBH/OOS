import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fixture} from '../fixtures/ride.mjs';
const {webkit,expect}=await import(process.env.OOS_PLAYWRIGHT_MODULE ?? '@playwright/test');
const base=process.env.OOS_VISUAL_BASE_URL ?? 'http://127.0.0.1:4183';
const out=process.env.OOS_REVIEW_OUTPUT ?? '.local/home-introduction';
await mkdir(out,{recursive:true});
const browser=await webkit.launch();
const titles=['Explore your map','Start a ride','Your ride summaries','Start Live Tracking','Make it yours'];
try {
 for(const [width,height] of [[390,844],[320,568],[667,375]]) {
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await fixture(page,true,0,{introSeen:false});
  await page.goto(base+'/home');
  const intro=page.locator('.ss-home-intro');
  await expect(intro).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  for(let i=0;i<titles.length;i++) {
    await expect(intro.getByRole('heading')).toHaveText(titles[i]);
    await expect(intro.locator('.ss-home-intro-progress')).toHaveAttribute('aria-label',`Step ${i+1} of 5`);
    await page.screenshot({path:`${out}/${width}-step-${i+1}.png`});
    await expect.poll(()=>intro.evaluate(dialog=>{
      const card=dialog.querySelector('.ss-home-intro-card').getBoundingClientRect();
      const hole=dialog.querySelector('.ss-home-intro-spotlight')?.getBoundingClientRect();
      const inView=card.left>=0&&card.top>=0&&card.right<=innerWidth+1&&card.bottom<=innerHeight+1;
      const apart=hole&&(card.right<=hole.left||card.left>=hole.right||card.bottom<=hole.top||card.top>=hole.bottom);
      return !!(inView&&apart);
    })).toBe(true);
    const next=intro.getByRole('button',{name:i===4?'Get started':'Next',exact:true});
    await expect(next).toBeVisible();
    const hole=await intro.locator('.ss-home-intro-spotlight').boundingBox();
    await page.mouse.click(hole.x+hole.width/2,hole.y+hole.height/2);
    assert.equal(new URL(page.url()).pathname,'/home','Highlight taps never activate underlying controls');
    await page.screenshot({path:`${out}/${width}-step-${i+1}.png`});
    if(i===1) {
      await intro.getByRole('button',{name:'Back',exact:true}).click();
      await expect(intro.getByRole('heading')).toHaveText(titles[0]);
      await intro.getByRole('button',{name:'Next',exact:true}).click();
    }
    await next.click();
  }
  await expect(intro).toHaveCount(0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('oos_app_intro_seen_v1')),'1');
  assert.equal(await page.evaluate(()=>window.rideBridgeCalls.filter(c=>['start','finish'].includes(c.method)).length),0);
  assert.equal(await page.evaluate(()=>window.rideFixture.live),false,'Highlight taps never start Live Tracking');
  await page.reload();await page.getByRole('button',{name:'Start Ride',exact:true}).waitFor();
  await page.waitForTimeout(200);
  await expect(intro).toHaveCount(0);
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  await page.getByRole('link',{name:'App introduction',exact:true}).click();
  await expect(intro).toBeVisible();
  await intro.getByRole('button',{name:'Skip',exact:true}).click();
  await expect(intro).toHaveCount(0);
  await page.waitForURL('**/home');
  await page.goto(base+'/home?intro=1');await expect(intro).toBeVisible();
  await page.keyboard.press('Escape');await expect(intro).toHaveCount(0);
  await page.goto(base+'/home?intro=1');await expect(intro).toBeVisible();
  await page.setViewportSize({width:height,height:width});
  await expect(intro.getByRole('button',{name:'Next',exact:true})).toBeInViewport();
  await intro.getByRole('button',{name:'Skip',exact:true}).click();
  assert.deepEqual(errors,[]);
  await page.close();
 }
 // Skipping a first presentation is also permanent, and summary links take priority.
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await fixture(page,true,0,{introSeen:false});
 await page.goto(base+'/home?rideSummary=one');
 await expect(page.getByRole('dialog',{name:'Ride summary',exact:true})).toBeVisible();
 await expect(page.locator('.ss-home-intro')).toHaveCount(0);
 await page.goto(base+'/home');
 await page.locator('.ss-home-intro').getByRole('button',{name:'Skip',exact:true}).click();
 await page.reload();await page.getByRole('button',{name:'Start Ride',exact:true}).waitFor();
 await expect(page.locator('.ss-home-intro')).toHaveCount(0);
 await page.close();
 const unsupported=await browser.newPage({viewport:{width:390,height:844}});
 await fixture(unsupported,true,0,{introSeen:false,liveSupported:false});
 await unsupported.goto(base+'/home');
 const tour=unsupported.locator('.ss-home-intro');
 for(let i=0;i<3;i++)await tour.getByRole('button',{name:'Next',exact:true}).click();
 await expect(tour).toContainText('On supported iPhones');
 await expect(tour.locator('.ss-home-intro-shade')).toBeVisible();
 await tour.getByRole('button',{name:'Next',exact:true}).click();
 await expect(tour.getByRole('heading')).toHaveText('Make it yours');
 await unsupported.close();
 console.log('PASS all five spotlights, compact/portrait/landscape placement, inert targets, Back, finish, Skip, persistence, Settings replay, Escape, and summary deep links');
}finally{await browser.close();}
