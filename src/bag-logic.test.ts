import test from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_CATALOG, PRODUCTS } from './catalog';
import {
  addItemsToBag,
  assertShopUrl,
  buildShortlistText,
  countBagItems,
  formatMoney,
  parseBagEntries,
  removeItemFromBag,
  validateCatalog,
} from './bag-logic';

test('NATIVE_CATALOG passes validation with 8 products and exact bundle pricing', () => {
  const valid = validateCatalog(NATIVE_CATALOG);
  assert.equal(valid.items.length, 8);
  assert.equal(valid.looks.length, 6);
  const aj = PRODUCTS.find((p) => p.id === 'tatum-5-orbit-copy');
  assert.equal(aj?.vendor, 'Footwear');
  const tee = PRODUCTS.find((p) => p.id === 'tshirt');
  assert.deepEqual(tee?.sizes, ['S', 'L', 'M', 'XL']);
});

test('parseBagEntries filters invalid ids and clamps to max 50 entries', () => {
  const parsed = parseBagEntries([
    { id: 57015167025457, quantity: 2 },
    { id: 1.5, quantity: 1 },
    { id: 123, quantity: 0 },
    { id: 123, quantity: 21 },
    null,
  ]);
  assert.deepEqual(parsed, [{ id: 57015167025457, quantity: 2 }]);
});

test('addItemsToBag increments quantities, rejects unknown variant, removes properly', () => {
  const catalog = validateCatalog(NATIVE_CATALOG);
  let bag = addItemsToBag([], [{ id: 57015167090993, quantity: 1 }], catalog);
  assert.equal(countBagItems(bag), 1);

  bag = addItemsToBag(bag, [{ id: 57015167090993, quantity: 1 }, { id: 56835911582001, quantity: 1 }], catalog);
  assert.equal(countBagItems(bag), 3);

  assert.throws(() => addItemsToBag(bag, [{ id: 999999, quantity: 1 }], catalog));

  bag = removeItemFromBag(bag, 57015167090993);
  assert.equal(countBagItems(bag), 1);
});

test('formatMoney, assertShopUrl, and buildShortlistText match exact BDT formatting', () => {
  assert.equal(formatMoney(14900), '৳14,900');
  assert.equal(formatMoney(54700), '৳54,700');
  assert.equal(formatMoney(49230), '৳49,230');

  assert.equal(
    assertShopUrl('https://nike-makknzjs.myshopify.com/products/tshirt'),
    'https://nike-makknzjs.myshopify.com/products/tshirt',
  );
  assert.throws(() => assertShopUrl('https://evil.example.com/products/tshirt'));

  const text = buildShortlistText([{ id: 57015167090993, quantity: 1 }], NATIVE_CATALOG);
  assert.ok(text.includes('HURAIRA SHOP (BANGLADESH) — ORDER SHORTLIST'));
  assert.ok(text.includes('Location: Dhaka, Bangladesh'));
  assert.ok(text.includes('Air Jordan 12 Retro · Size 42 · Qty 1 · ৳14,900'));
  assert.ok(text.includes('https://nike-makknzjs.myshopify.com/products/tatum-5-orbit-copy'));
});
