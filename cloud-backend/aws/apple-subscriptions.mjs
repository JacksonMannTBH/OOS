import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SignedDataVerifier, AppStoreServerAPIClient, Environment, VerificationException } from '@apple/app-store-server-library';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { database } from './db.mjs';

export const ELITE_PRODUCT = 'live.outofsight.elite.monthly';
export const ELITE_PRODUCTS = new Set([ELITE_PRODUCT, ...[15,20,25,30,35,40,45,50].map(amount => `${ELITE_PRODUCT}.support${amount}`)]);
const bundleId = 'live.outofsight.app', appAppleId = 6821150916;
const secretClient = new SecretsManagerClient({});
const verifiers = new Map(), clients = new Map();
const allowedEnvironments = [Environment.SANDBOX, Environment.PRODUCTION];
const problem = (code, status = 400) => Object.assign(new Error(code), { status });

export function verifier(environment) {
  if (!allowedEnvironments.includes(environment)) throw problem('invalid_environment');
  if (!verifiers.has(environment)) {
    const base = process.env.LAMBDA_TASK_ROOT ?? new URL('.', import.meta.url).pathname;
    const roots = ['AppleRootCA-G2.cer','AppleRootCA-G3.cer'].map(file => readFileSync(base+'/apple-roots/'+file));
    verifiers.set(environment,new SignedDataVerifier(roots,true,environment,bundleId,appAppleId));
  }
  return verifiers.get(environment);
}
async function api(environment) {
  if (!clients.has(environment)) {
    if (!process.env.APPLE_IAP_SECRET) throw problem('subscriptions_unavailable',503);
    const result = await secretClient.send(new GetSecretValueCommand({SecretId:process.env.APPLE_IAP_SECRET}));
    const {privateKey,keyId,issuerId} = JSON.parse(result.SecretString);
    clients.set(environment,new AppStoreServerAPIClient(privateKey,keyId,issuerId,bundleId,environment));
  }
  return clients.get(environment);
}
function transaction(t, environment) {
  if (t.environment !== environment || t.bundleId !== bundleId || !ELITE_PRODUCTS.has(t.productId) ||
      t.type !== 'Auto-Renewable Subscription' || !/^\d+$/.test(t.originalTransactionId ?? '') ||
      !/^\d+$/.test(t.transactionId ?? '') || !Number.isFinite(t.signedDate)) throw problem('invalid_purchase');
  return t;
}
export function subscriptionState(t, renewal, status, signedAt = t.signedDate) {
  transaction(t,t.environment);
  if (![1,2,3,4,5].includes(status) || !Number.isFinite(signedAt)) throw problem('invalid_subscription_status');
  if (renewal && (renewal.environment !== t.environment || renewal.originalTransactionId !== t.originalTransactionId || renewal.productId !== t.productId)) throw problem('invalid_renewal');
  // A refunded transaction never grants access, even if an older status says active.
  if (t.revocationDate || t.isUpgraded) status = 5;
  const expiry = status === 4 ? renewal?.gracePeriodExpiresDate : status === 1 ? t.expiresDate : null;
  if ((status === 1 || status === 4) && !Number.isFinite(expiry)) throw problem('invalid_subscription_expiry');
  return {environment:t.environment,originalTransactionId:t.originalTransactionId,transactionId:t.transactionId,
    productId:t.productId,status,expiresAt:expiry ?? null,signedAt,
    ...typeof t.appAccountToken === 'string' && /^[a-f0-9-]{36}$/i.test(t.appAccountToken) ? {appAccountToken:t.appAccountToken} : {}};
}
async function apply(state, owner = null) {
  const {rows} = await database().query('select public.oos_apple_apply($1,$2) as value',[state,owner]);
  return rows[0].value;
}
// Routing on this untrusted hint is safe only because the selected verifier
// subsequently checks Apple's signature, bundle and exact environment.
function environmentHint(jws) {
  try {
    const value = JSON.parse(Buffer.from(jws.split('.')[1],'base64url').toString());
    if (allowedEnvironments.includes(value.environment)) return value.environment;
  } catch { /* Invalid signed proof is rejected below. */ }
  throw problem('invalid_purchase');
}
export function createAppleHandlers(deps = {}) {
  const verify = deps.verifier ?? verifier, getAPI = deps.api ?? api, save = deps.apply ?? apply;
  return {
    async activate(body, token) {
      if (!/^[a-f0-9]{64}$/.test(token)) throw problem('invalid_installation',401);
      if (typeof body?.signedTransaction !== 'string' || body.signedTransaction.length > 32000) throw problem('invalid_purchase');
      const environment = environmentHint(body.signedTransaction), v = verify(environment);
      const proof = transaction(await v.verifyAndDecodeTransaction(body.signedTransaction),environment);
      // Always ask Apple for current state: a replayed receipt cannot restore a refund.
      const result = await (await getAPI(environment)).getAllSubscriptionStatuses(proof.originalTransactionId);
      const candidates = (result.data ?? []).flatMap(group => group.lastTransactions ?? [])
        .filter(item => item.originalTransactionId === proof.originalTransactionId);
      if (candidates.length !== 1) throw problem('subscription_not_found');
      const item = candidates[0];
      const current = transaction(await v.verifyAndDecodeTransaction(item.signedTransactionInfo),environment);
      if (current.originalTransactionId !== proof.originalTransactionId) throw problem('invalid_purchase');
      const renewal = item.signedRenewalInfo ? await v.verifyAndDecodeRenewalInfo(item.signedRenewalInfo) : null;
      return save(subscriptionState(current,renewal,item.status,Math.max(current.signedDate,renewal?.signedDate ?? 0)),
        createHash('sha256').update(token).digest('hex'));
    },
    async notification(body, environment) {
      if (typeof body?.signedPayload !== 'string' || body.signedPayload.length > 60000) throw problem('invalid_notification');
      const v = verify(environment), message = await v.verifyAndDecodeNotification(body.signedPayload);
      if (message.notificationType === 'TEST') return {ok:true};
      if (!message.data?.signedTransactionInfo) return {ok:true};
      const t = await v.verifyAndDecodeTransaction(message.data.signedTransactionInfo);
      if (!ELITE_PRODUCTS.has(t.productId)) return {ok:true};
      transaction(t,environment);
      const renewal = message.data.signedRenewalInfo ? await v.verifyAndDecodeRenewalInfo(message.data.signedRenewalInfo) : null;
      await save(subscriptionState(t,renewal,message.data.status,message.signedDate));
      return {ok:true};
    }
  };
}
export const appleHandlers = createAppleHandlers();

export async function appleResponse(event, kind) {
  const headers = {'content-type':'application/json','cache-control':'no-store'};
  const reply = (statusCode,body) => ({statusCode,headers,body:JSON.stringify(body)});
  if (event.requestContext.http.method !== 'POST') return reply(405,{error:'method_not_allowed'});
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '','base64').toString() : event.body ?? '';
  if (Buffer.byteLength(raw)>65536) return reply(413,{error:'invalid_request'});
  let body;
  try { body = JSON.parse(raw); } catch { return reply(400,{error:'invalid_request'}); }
  try {
    const value = kind === 'activate'
      ? await appleHandlers.activate(body,event.headers?.authorization?.replace(/^Bearer /,'') ?? '')
      : await appleHandlers.notification(body,kind);
    return reply(200,value);
  } catch (error) {
    // Never log transactions, signed payloads, capabilities or purchase identifiers.
    // Apple's VerificationException.status is its own enum, not an HTTP code.
    const status = error instanceof VerificationException ? 400
      : Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 503;
    return reply(status,{error:status === 503 ? 'subscriptions_unavailable' : 'purchase_verification_failed'});
  }
}
