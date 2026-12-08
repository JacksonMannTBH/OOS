import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const here=path.dirname(fileURLToPath(import.meta.url));
const out=path.resolve(process.argv[2]??'.local/aws-services');
fs.mkdirSync(out,{recursive:true});
const migrations=path.resolve(here,'../supabase/migrations');
const files=fs.readdirSync(migrations).filter(n=>/police|elite_installation/.test(n)).sort();
let expiry;
const sql=files.map(name=>{
  let text=fs.readFileSync(path.join(migrations,name),'utf8');
  // AWS schedules cleanup with EventBridge. Viewport snapshots reconcile removals.
  text=text.replace(/select cron\.schedule\('oos-police-expiry',[\s\S]*?\$job\$([\s\S]*?)\$job\$\);/gi,(_,body)=>{expiry=body;return '';})
    .replace(/^select cron\.schedule\('oos-riders-cleanup'.*$/gm,'')
    .replace(/create policy oos_riders_receive[\s\S]*?;/,'')
    .replace(/perform realtime\.send\(.*?\);/g,'null;')
    .replace(/,\s*anon,\s*authenticated/gi,'').replace(/\bservice_role\b/g,'oos_api');
  return text;
}).join('\n');
if(!expiry||/\b(cron\.|realtime\.send|service_role)\b/.test(sql)) throw Error('Unmapped database dependency');
fs.writeFileSync(path.join(out,'features.sql'),sql+`
create table public.oos_rider_registration_config(salt text not null);
insert into public.oos_rider_registration_config values (gen_random_uuid()::text || gen_random_uuid()::text);
revoke all on public.oos_rider_registration_config from public;
grant select on public.oos_rider_registration_config to oos_api;`);
fs.writeFileSync(path.join(out,'expiry.sql'),expiry);
fs.cpSync(path.join(here,'migrations'),path.join(out,'migrations'),{recursive:true});
fs.cpSync(path.join(here,'apple-roots'),path.join(out,'apple-roots'),{recursive:true});
fs.copyFileSync(path.join(here,'rider-trip-stats.test.sql'),path.join(out,'rider-trip-stats.test.sql'));
fs.copyFileSync(path.join(here,'apple-subscriptions.test.sql'),path.join(out,'apple-subscriptions.test.sql'));
for(const name of ['features','schema']) await build({entryPoints:[path.join(here,name+'.mjs')],outfile:path.join(out,name+'.cjs'),bundle:true,platform:'node',target:'node22',format:'cjs',external:['pg-native'],logLevel:'warning'});
execFileSync('zip',['-qr','services.zip','features.cjs','schema.cjs','features.sql','expiry.sql','migrations','apple-roots','rider-trip-stats.test.sql','apple-subscriptions.test.sql'],{cwd:out});
