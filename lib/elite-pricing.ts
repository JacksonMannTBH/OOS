export type ElitePrice = { productId: string; displayPrice: string; price: number };

export const ELITE_BASE_PRODUCT = "live.outofsight.elite.monthly";
// These IDs must also be allowed by StoreKit, the verifier and migration 004.
// Preview prices are never used to determine a real Apple charge.
export const ELITE_PREVIEW_PRICES: ElitePrice[] = [9.99, 15, 20, 25, 30, 35, 40, 45, 50].map(price => ({
  productId: price === 9.99 ? ELITE_BASE_PRODUCT : `${ELITE_BASE_PRODUCT}.support${price}`,
  displayPrice: `$${price.toFixed(2)}`,
  price,
}));

export function elitePrices(plan: {
  development: boolean; products?: ElitePrice[]; productAvailable: boolean; displayPrice: string | null;
}): ElitePrice[] {
  if (plan.development) return ELITE_PREVIEW_PRICES;
  if (plan.products) return [...plan.products].sort((a, b) => a.price - b.price);
  // Older native builds only support the original subscription.
  return plan.productAvailable && plan.displayPrice
    ? [{ productId: ELITE_BASE_PRODUCT, displayPrice: plan.displayPrice, price: 9.99 }]
    : [];
}
