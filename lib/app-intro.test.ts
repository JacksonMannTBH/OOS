import assert from "node:assert/strict";
import { test } from "node:test";
import { introCardPosition, type IntroRect } from "./app-intro-layout";

for (const [name, target, viewport, card] of [
  ["portrait map", { left:20, top:450, width:350, height:270 }, {left:0,top:47,width:390,height:763}, {width:352,height:260}],
  ["portrait start", { left:85, top:760, width:285, height:64 }, {left:0,top:47,width:390,height:763}, {width:352,height:260}],
  ["top settings", { left:325, top:55, width:44, height:44 }, {left:0,top:47,width:390,height:763}, {width:352,height:260}],
  ["landscape map", { left:328, top:12, width:323, height:350 }, {left:0,top:0,width:667,height:375}, {width:300,height:260}],
] as const) {
  test(`intro card fits without covering ${name}`, () => {
    const pos = introCardPosition(target, card, viewport);
    assert(pos.left >= viewport.left && pos.top >= viewport.top);
    assert(pos.left + card.width <= viewport.left + viewport.width);
    assert(pos.top + card.height <= viewport.top + viewport.height);
    assert(pos.left + card.width <= target.left || pos.left >= target.left + target.width ||
      pos.top + card.height <= target.top || pos.top >= target.top + target.height);
  });
}
test("missing or crowded targets still leave the introduction controls in view", () => {
  const viewport: IntroRect = {left:0,top:0,width:320,height:568};
  const card = {width:296,height:300};
  for (const target of [null, {left:0,top:0,width:320,height:568}]) {
    const pos = introCardPosition(target, card, viewport);
    assert(pos.left>=0&&pos.top>=0&&pos.left+card.width<=320&&pos.top+card.height<=568);
  }
});

test("intro finish/skip persists outside resettable preferences and wins over stale reads", async () => {
  Object.defineProperty(globalThis, "CapacitorCustomPlatform", { configurable:true,value:{name:"ios"} });
  const values=new Map<string,string>();
  Object.defineProperty(globalThis,"window",{ configurable:true,value:{ dispatchEvent:()=>true,localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}} } });
  const {registerPlugin}=await import("@capacitor/core");
  let delayed=false,fail=false;
  let resolveRead: ((value:{value:null})=>void)|undefined;
  registerPlugin("Preferences",{ios:{
    get:async({key}:{key:string})=>delayed?new Promise<{value:null}>(resolve=>{resolveRead=resolve;}):({value:values.get(key)??null}),
    set:async({key,value}:{key:string;value:string})=>{if(fail)throw Error("Unavailable");values.set(key,value);},
  }});
  const intro=await import("./app-intro");
  assert.equal(await intro.hasSeenAppIntro(),false);
  intro.setAppIntroActive(true);assert.equal(intro.isAppIntroActive(),true);
  delayed=true;const pending=intro.hasSeenAppIntro();
  while(!resolveRead)await new Promise(resolve=>setImmediate(resolve));
  await intro.markAppIntroSeen();resolveRead({value:null});
  assert.equal(await pending,true);
  delayed=false;intro.setAppIntroActive(false);
  const {initializeDevicePreferences,resetDevicePreferences}=await import("./device-preferences");
  await initializeDevicePreferences();await resetDevicePreferences();
  assert.equal(values.get(intro.APP_INTRO_SEEN_KEY),"1");
  fail=true;await assert.rejects(intro.markAppIntroSeen());
  assert.equal(await intro.hasSeenAppIntro(),true);
});
