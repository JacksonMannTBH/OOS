// Live smoke check: creates and deletes only its own temporary installation.
// It never grants Elite or publishes a location, username, icon or notification.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
const backend=JSON.parse(await readFile(new URL("../mobile/backend.json",import.meta.url),"utf8"));
const base=backend.url.replace(/\/oos-app$/, "/oos-riders");
const token=randomBytes(32).toString("hex");
async function call(path,method="GET",body,credential=token,key=backend.publishableKey){
  const response=await fetch(`${base}/${path}`,{method,headers:{apikey:key,authorization:`Bearer ${credential}`,"Content-Type":"application/json"},body:method==="GET"?undefined:JSON.stringify(body??{}),signal:AbortSignal.timeout(20_000)});
  return {status:response.status,data:await response.json(),headers:response.headers};
}
let registered=false;
try {
  assert.equal((await call("profile","GET",undefined,token,"wrong")).status,401);
  const result=await call("profile","POST");assert.equal(result.status,200);registered=true;
  assert.equal(result.data.profile.elite,false);assert.equal(result.data.profile.visible,false);assert.equal(result.data.profile.shareSpeed,false);
  assert(!JSON.stringify(result.data).includes(token));assert(!("owner_hash" in result.data.profile));
  assert.equal((await call("profile","PATCH",{elite:true})).status,400);
  assert.equal((await call("profile","PATCH",{username:"MustNotReserve"})).status,403);
  assert.equal((await call("presence/start","POST",{session:randomUUID()})).status,403);
  assert.equal((await call("profile","GET",undefined,"wrong")).status,401);
  const map=await call("riders?west=-123&east=-121&south=36&north=38");assert.equal(map.status,200);assert(Array.isArray(map.data.riders));
  const cors=await fetch(base+"/profile",{method:"OPTIONS",headers:{origin:"capacitor://localhost","Access-Control-Request-Headers":"apikey,authorization,content-type"}});
  assert.equal(cors.status,204);assert.equal(cors.headers.get("Access-Control-Allow-Origin"),"capacitor://localhost");
  console.log("Live rider API passed: key rejection, installation ownership, private profile, membership enforcement, bounded map read and native CORS.");
}finally{if(registered){const deleted=await call("profile","DELETE");assert.equal(deleted.status,200);assert.equal(deleted.data.deleted,true);console.log("Temporary installation deleted; no rider locations were published.");}}
