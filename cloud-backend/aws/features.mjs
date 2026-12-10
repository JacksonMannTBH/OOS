import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createRidersHandler } from '../src/riders-handler.ts';
import { createPoliceHandler } from '../src/police-handler.ts';
import { database } from './db.mjs';
import { readFileSync } from 'node:fs';
import { appleResponse } from './apple-subscriptions.mjs';
import { testingResponse } from './elite-testing.mjs';
import { withScheduledRiders } from './scheduled-riders.ts';
const jwks = createRemoteJWKSet(new URL('https://firebaseappcheck.googleapis.com/v1/jwks'));
const project = process.env.FIREBASE_PROJECT_NUMBER;
const allowed = new Set(process.env.NATIVE_APP_IDS?.split(','));
async function verified(token) {
  if (!token) return false;
  try {
    const {payload} = await jwtVerify(token,jwks,{algorithms:['RS256'],typ:'JWT',issuer:'https://firebaseappcheck.googleapis.com/'+project,audience:'projects/'+project,requiredClaims:['exp','iat','sub']});
    return allowed.has(payload.sub);
  } catch { return false; }
}
// Identifiers are selected exclusively by the shared handlers. All payloads are bound parameters.
async function rpc(name,args) {
  if (!/^oos_(police|rider)_[a-z_]+$/.test(name)) throw Error('Invalid operation');
  const keys=Object.keys(args);
  if (!keys.every(k=>/^p_[a-z_]+$/.test(k))) throw Error('Invalid argument');
  const params=keys.map((key,i)=>key+' => $'+(i+1)).join(',');
  const {rows}=await database().query('select public.'+name+'('+params+') as value',Object.values(args));
  return rows[0].value;
}
const headers = {'content-type':'application/json','cache-control':'no-store'};
const riderRpc = withScheduledRiders(rpc);
const json=(statusCode,value)=>({statusCode,headers,body:JSON.stringify(value)});
let salt;
export async function http(event) {
  const method=event.requestContext.http.method;
  // Apple authenticates these exact webhook routes with signed V2 payloads.
  if (event.rawPath === '/api/rider-service/apple-notifications/sandbox') return appleResponse(event,'Sandbox');
  if (event.rawPath === '/api/rider-service/apple-notifications/production') return appleResponse(event,'Production');
  if (!(await verified(event.headers?.['x-firebase-appcheck']))) return json(401,{error:'invalid_app'});
  const path=event.rawPath;
  if (path === '/api/rider-service/testing-membership') return testingResponse(event, database());
  if (path === '/api/rider-service/subscription') return appleResponse(event,'activate');
  if (path==='/api/map-aircraft' && method==='GET') {
    const {rows}=await database().query(`select m.snapshot->>'source' as source, m.snapshot->>'fetched_at' as fetched, m.snapshot->>'source_ok' as ok,
        coalesce((select jsonb_agg(a) from jsonb_array_elements(m.snapshot->'aircraft') a
          where a->>'airborne'='true' and a->>'lat' is not null and a->>'lon' is not null),'[]'::jsonb) as aircraft from map_revisions m`);
    const fetched=Math.max(0,...rows.map(row=>Number(row.fetched)||0));
    const aircraft=rows.filter(row=>Number(row.fetched)>Date.now()-90000).flatMap(row=>row.aircraft);
    return json(200,{aircraft,fetched_at:fetched,source:rows[0]?.source??'unconfigured',source_ok:rows.some(row=>row.ok==='true'&&Number(row.fetched)>Date.now()-90000),live_seen_count:aircraft.length});
  }
  const raw=event.isBase64Encoded?Buffer.from(event.body??'','base64'):event.body;
  if (raw && Buffer.byteLength(raw)>2048) return json(413,{error:'invalid_request'});
  const url='https://native.invalid'+path.replace(/^\/api\/rider-service\//,'/oos-riders/')+'?'+(event.rawQueryString??'');
  const h=new Headers(event.headers);
  h.set('x-forwarded-for',event.requestContext.http.sourceIp??'unknown');
  const request=new Request(url,{method,headers:h,body:raw||undefined});
  // Pass proof only for the request whose App Check token was verified above.
  const authorized = candidate => candidate===request;
  let response;
  if (path==='/api/police') response=await createPoliceHandler(()=>undefined,rpc,undefined,authorized)(request);
  else if (path.startsWith('/api/rider-service/')) {
    salt ??= (await database().query('select salt from public.oos_rider_registration_config limit 1')).rows[0].salt;
    response=await createRidersHandler(name=>name==='RIDER_REGISTRATION_SALT'?salt:undefined,riderRpc,async()=>{},Date.now,authorized)(request);
  } else return json(404,{error:'not_found'});
  return {statusCode:response.status,headers:Object.fromEntries(response.headers),body:await response.text()};
}
export async function cleanup() {
  await database().query('select public.oos_rider_cleanup()');
  await database().query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/expiry.sql','utf8'));
}
