-- All amounts grant the same Elite access. Keep the original product valid.
-- Only exact product IDs are accepted; no prefix/wildcard matching.
alter table public.oos_apple_subscriptions
  drop constraint oos_apple_subscriptions_product_id_check,
  add constraint oos_apple_subscriptions_product_id_check check (product_id in (
    'live.outofsight.elite.monthly',
    'live.outofsight.elite.monthly.support15',
    'live.outofsight.elite.monthly.support20',
    'live.outofsight.elite.monthly.support25',
    'live.outofsight.elite.monthly.support30',
    'live.outofsight.elite.monthly.support35',
    'live.outofsight.elite.monthly.support40',
    'live.outofsight.elite.monthly.support45',
    'live.outofsight.elite.monthly.support50'
  ));
