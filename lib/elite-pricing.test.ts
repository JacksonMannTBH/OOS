import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { elitePrices, ELITE_PREVIEW_PRICES, ELITE_BASE_PRODUCT } from "./elite-pricing";

test("live slider uses only App Store products and localized prices", () => {
  const products = [{ productId: ELITE_BASE_PRODUCT + ".support50", price: 50, displayPrice: "50,00 €" },
    { productId: ELITE_BASE_PRODUCT, price: 9.99, displayPrice: "9,99 €" }];
  const plan = { development: false, productAvailable: true, displayPrice: "$9.99", products };
  assert.deepEqual(elitePrices(plan), [products[1], products[0]]);
  assert.equal(products[0]?.price, 50);
  assert.deepEqual(elitePrices({ ...plan, products: [] }), []);
  assert.deepEqual(elitePrices({ ...plan, products: undefined }).map(p => p.productId), [ELITE_BASE_PRODUCT]);
});
test("preview ranges from 9.99 to 50 and native/server/database allow precisely those products", () => {
  assert.deepEqual(ELITE_PREVIEW_PRICES.map(p => p.price), [9.99,15,20,25,30,35,40,45,50]);
  const sql = readFileSync("cloud-backend/aws/migrations/004-elite-support-prices.sql", "utf8");
  assert.deepEqual([...sql.matchAll(/'(live\.outofsight\.elite\.monthly[^']*)'/g)].map(m => m[1]), ELITE_PREVIEW_PRICES.map(p => p.productId));
  for (const file of ["mobile/ios/App/App/ProSubscriptionPlugin.swift", "cloud-backend/aws/apple-subscriptions.mjs"]) {
    const code = readFileSync(file, "utf8");
    assert.match(code, /15,\s*20,\s*25,\s*30,\s*35,\s*40,\s*45,\s*50/);
  }
});
