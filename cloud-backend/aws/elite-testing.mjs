import { createHash, timingSafeEqual } from 'node:crypto';

// The explicit tester build carries a time-limited invitation. App Check is
// verified by the caller; the installation capability still identifies its owner.
export async function testingResponse(event, db, env = process.env, now = Date.now()) {
  const reply = (statusCode, value) => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(value) });
  if (event.requestContext?.http?.method !== 'POST') return reply(405, { error: 'invalid_method' });
  const expires = Date.parse(env.ELITE_TESTING_EXPIRES ?? '');
  const expected = env.ELITE_TESTING_INVITATION_SHA256 ?? '';
  if (!/^[a-f0-9]{64}$/.test(expected) || !Number.isFinite(expires) || expires <= now) return reply(403, { error: 'testing_closed' });
  const token = (event.headers?.authorization ?? '').replace(/^Bearer /, '');
  if (!/^[a-f0-9]{64}$/.test(token)) return reply(401, { error: 'invalid_installation' });
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body ?? '';
  if (Buffer.byteLength(raw) > 1024) return reply(413, { error: 'invalid_request' });
  let invitation;
  try { invitation = JSON.parse(raw).invitation; } catch { return reply(400, { error: 'invalid_request' }); }
  if (typeof invitation !== 'string' || !/^[a-f0-9]{64}$/.test(invitation) ||
      !timingSafeEqual(createHash('sha256').update(invitation).digest(), Buffer.from(expected, 'hex'))) return reply(403, { error: 'invalid_testing_invitation' });
  const owner = createHash('sha256').update(token).digest('hex');
  const client = await db.connect();
  try {
    await client.query('begin');
    const updated = await client.query(`update public.oos_rider_profiles
      set elite_until=greatest(elite_until,to_timestamp($2::double precision/1000))
      where owner_hash=$1 returning id`, [owner, expires]);
    if (!updated.rows.length) { await client.query('rollback'); return reply(401, { error: 'installation_missing' }); }
    const { rows } = await client.query('select public.oos_rider_private_profile($1::uuid) as profile', [updated.rows[0].id]);
    await client.query('commit');
    return reply(200, { profile: rows[0].profile, testing: true });
  } catch {
    await client.query('rollback');
    return reply(503, { error: 'testing_unavailable' });
  } finally { client.release(); }
}
