import { readFileSync } from 'node:fs';
import { database } from './db.mjs';
export async function migrate(event = {}) {
  const client = await database().connect();
  try {
    await client.query('begin');
    await client.query("set local lock_timeout='5s'");
    await client.query("select pg_advisory_xact_lock(hashtext('oos_mobile_services_schema'))");
    await client.query('create table if not exists public.oos_feature_migrations(version integer primary key)');
    if (!(await client.query('select 1 from public.oos_feature_migrations where version=1')).rowCount) {
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/features.sql','utf8'));
      await client.query('insert into public.oos_feature_migrations values (1)');
    }
    if (!(await client.query('select 1 from public.oos_feature_migrations where version=2')).rowCount) {
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/migrations/002-rider-trip-stats.sql','utf8'));
      await client.query('insert into public.oos_feature_migrations values (2)');
    }
    if (!(await client.query('select 1 from public.oos_feature_migrations where version=3')).rowCount) {
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/migrations/003-elite-subscriptions.sql','utf8'));
      await client.query('insert into public.oos_feature_migrations values (3)');
    }
    if (!(await client.query('select 1 from public.oos_feature_migrations where version=4')).rowCount) {
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/migrations/004-elite-support-prices.sql','utf8'));
      await client.query('insert into public.oos_feature_migrations values (4)');
    }
    if (!(await client.query('select 1 from public.oos_feature_migrations where version=5')).rowCount) {
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/migrations/005-rider-profile-icons.sql','utf8'));
      await client.query('insert into public.oos_feature_migrations values (5)');
    }
    if (!(await client.query('select 1 from public.oos_feature_migrations where version=6')).rowCount) {
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/migrations/006-dog-rider-icon.sql','utf8'));
      await client.query('insert into public.oos_feature_migrations values (6)');
    }
    if (event.profiles) {
      if (!Array.isArray(event.profiles) || event.profiles.length>1000) throw Error('Invalid import batch');
      for (const p of event.profiles) {
        await client.query(`insert into public.oos_rider_profiles(id,owner_hash,username,icon,visible,share_speed,elite_until,created_at)
          values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict(owner_hash) do nothing`,
          [p.id,p.owner_hash,p.username,p.icon,p.visible,p.share_speed,p.elite_until,p.created_at]);
      }
    }
    await client.query('set local role oos_api');
    if (event.verifyOnly === true) {
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/rider-trip-stats.test.sql','utf8'));
      await client.query(readFileSync(process.env.LAMBDA_TASK_ROOT+'/apple-subscriptions.test.sql','utf8'));
      await client.query('rollback');
      return {version:6, verified:true, rolledBack:true};
    }
    const {rows}=await client.query(`select (select count(*)::int from public.oos_rider_profiles) as profiles,
       jsonb_array_length(public.oos_police_read('WA')) as reports,
       jsonb_array_length(public.oos_rider_read('{"west":-123,"south":46,"east":-121,"north":48}') -> 'riders') as riders,
       (select count(*)::int from map_revisions) as state_maps`);
    await client.query('commit');
    return {version:6,...rows[0]};
  } catch (error) { await client.query('rollback'); throw error; }
  finally { client.release(); }
}
