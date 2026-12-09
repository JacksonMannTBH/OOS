import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createAppleHandlers, subscriptionState, verifier, appleResponse, ELITE_PRODUCT, ELITE_PRODUCTS } from './apple-subscriptions.mjs';
const now=1800000000000;
const transaction={environment:'Sandbox',bundleId:'live.outofsight.app',productId:ELITE_PRODUCT,type:'Auto-Renewable Subscription',
  originalTransactionId:'10000001',transactionId:'10000002',signedDate:now,expiresDate:now+3600000};
const renewal={environment:'Sandbox',originalTransactionId:'10000001',productId:ELITE_PRODUCT,signedDate:now,gracePeriodExpiresDate:now+600000};
const hint='test.'+Buffer.from(JSON.stringify({environment:'Sandbox'})).toString('base64url')+'.test';
function fixture({proof=transaction,current=transaction,status=1,renew=renewal,apiError=false}={}) {
  const saved=[];let checks=0;
  const handlers=createAppleHandlers({
    verifier:env=>{assert.equal(env,'Sandbox');return {
      verifyAndDecodeTransaction:async jws=>jws===hint?proof:current,
      verifyAndDecodeRenewalInfo:async()=>renew,
      verifyAndDecodeNotification:async()=>({notificationType:'DID_RENEW',signedDate:now+1,data:{status,signedTransactionInfo:'current',signedRenewalInfo:'renew'}})
    };},
    api:async()=>({getAllSubscriptionStatuses:async id=>{checks++;assert.equal(id,proof.originalTransactionId);if(apiError)throw Error('Apple unavailable');return {data:[{lastTransactions:[{originalTransactionId:proof.originalTransactionId,status,signedTransactionInfo:'current',signedRenewalInfo:'renew'}]}]};}}),
    apply:async(...args)=>{saved.push(args);return {profile:{elite:args[0].status===1}};}
  });
  return {handlers,saved,checks:()=>checks};
}
test('valid proof is checked against current Apple status and bound to installation capability',async()=>{
  const f=fixture();await f.handlers.activate({signedTransaction:hint,owner:'attacker',elite:true},'a'.repeat(64));
  assert.equal(f.checks(),1);assert.equal(f.saved.length,1);
  assert.equal(f.saved[0][1],createHash('sha256').update('a'.repeat(64)).digest('hex'));
});
test('replayed active receipt uses latest revoked status',async()=>{
  const f=fixture({current:{...transaction,revocationDate:now},status:5});
  await f.handlers.activate({signedTransaction:hint},'a'.repeat(64));
  assert.equal(f.saved[0][0].status,5);assert.equal(f.saved[0][0].expiresAt,null);
});
test('Apple outage never grants membership from the submitted receipt alone',async()=>{
  const f=fixture({apiError:true});await assert.rejects(f.handlers.activate({signedTransaction:hint},'a'.repeat(64)));assert.equal(f.saved.length,0);
});
test('invalid capability, wrong product, environment and subscription identity cannot activate',async()=>{
  const f=fixture();await assert.rejects(f.handlers.activate({signedTransaction:hint},'profile-id'));assert.equal(f.saved.length,0);
  for(const changes of [{productId:'live.outofsight.pro.monthly'},{environment:'Production'},{bundleId:'someone.else'},{type:'Consumable'}]) {
    const bad=fixture({proof:{...transaction,...changes}});await assert.rejects(bad.handlers.activate({signedTransaction:hint},'a'.repeat(64)));assert.equal(bad.saved.length,0);
  }
  const mismatch=fixture({current:{...transaction,originalTransactionId:'123'}});
  await assert.rejects(mismatch.handlers.activate({signedTransaction:hint},'a'.repeat(64)));assert.equal(mismatch.saved.length,0);
});
test('billing grace, retry, expiry and refunds have bounded access',()=>{
  assert.equal(subscriptionState(transaction,renewal,4).expiresAt,renewal.gracePeriodExpiresDate);
  for(const status of [2,3,5])assert.equal(subscriptionState(transaction,renewal,status).expiresAt,null);
  assert.equal(subscriptionState({...transaction,revocationDate:now},renewal,1).status,5);
  assert.throws(()=>subscriptionState(transaction,null,4));
  assert.throws(()=>subscriptionState(transaction,{...renewal,originalTransactionId:'999'},1));
});
test('signed notification ordering uses Apple notification time and no caller-selected owner',async()=>{
  const f=fixture();await f.handlers.notification({signedPayload:'notification'},'Sandbox');
  assert.equal(f.saved[0][0].signedAt,now+1);assert.equal(f.saved[0].length,1);
});
test('real Apple verifier rejects unsigned or forged transaction and notification payloads',async()=>{
  for(const environment of ['Sandbox','Production']) {
    await assert.rejects(verifier(environment).verifyAndDecodeTransaction(hint));
    await assert.rejects(verifier(environment).verifyAndDecodeNotification(hint));
  }
  assert.throws(()=>verifier('Xcode'));
});
test('invalid Apple signatures return an HTTP 400 rather than a verification enum',async()=>{
  for(const environment of ['Sandbox','Production']) {
    const response=await appleResponse({requestContext:{http:{method:'POST'}},body:JSON.stringify({signedPayload:'invalid'})},environment);
    assert.equal(response.statusCode,400);
    assert.equal(response.headers['cache-control'],'no-store');
    assert.deepEqual(JSON.parse(response.body),{error:'purchase_verification_failed'});
  }
});

test('every support amount activates and renews with the same verified Elite entitlement',async()=>{
  for(const productId of ELITE_PRODUCTS) {
    const current={...transaction,productId};
    const renew={...renewal,productId};
    const f=fixture({current,renew});
    await f.handlers.activate({signedTransaction:hint},'a'.repeat(64));
    assert.equal(f.saved[0][0].productId,productId);
    assert.equal(f.saved[0][0].expiresAt,transaction.expiresDate);
    await f.handlers.notification({signedPayload:'notification'},'Sandbox');
    assert.equal(f.saved[1][0].productId,productId);
    assert.equal(subscriptionState(current,renew,4).expiresAt,renewal.gracePeriodExpiresDate);
    assert.equal(subscriptionState({...current,revocationDate:now},renew,1).status,5);
  }
});
test('unconfigured support amounts and mismatched renewal products cannot grant access',async()=>{
  for(const productId of [ELITE_PRODUCT+'.support1',ELITE_PRODUCT+'.support51',ELITE_PRODUCT+'.support500',ELITE_PRODUCT+'.support50.fake']) {
    const f=fixture({proof:{...transaction,productId}});
    await assert.rejects(f.handlers.activate({signedTransaction:hint},'a'.repeat(64)));
    assert.equal(f.saved.length,0);
  }
  assert.throws(()=>subscriptionState(transaction,{...renewal,productId:ELITE_PRODUCT+'.support50'},1),/invalid_renewal/);
});
