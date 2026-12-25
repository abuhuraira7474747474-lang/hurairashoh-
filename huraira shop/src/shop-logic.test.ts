import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDeliveryFee,
  computeOwnerKpis,
  DEFAULT_STORE_SETTINGS,
  formatBdt,
  generateOrderCode,
  isValidBdPhone,
  isValidOrderCode,
  validateCheckoutInput,
  type OrderRecord,
} from './shop-logic';

test('formatBdt formats BDT currency cleanly', () => {
  assert.equal(formatBdt(14900), '৳14,900');
  assert.equal(formatBdt(49230), '৳49,230');
  assert.equal(formatBdt(80), '৳80');
});

test('isValidBdPhone validates Bangladesh mobile formats accurately', () => {
  assert.equal(isValidBdPhone('01712345678'), true);
  assert.equal(isValidBdPhone('+880 1812-345678'), true);
  assert.equal(isValidBdPhone('8801912345678'), true);
  assert.equal(isValidBdPhone('01212345678'), false);
  assert.equal(isValidBdPhone('12345'), false);
});

test('calculateDeliveryFee applies Inside Dhaka vs Outside Dhaka rates', () => {
  assert.equal(calculateDeliveryFee('Dhaka', DEFAULT_STORE_SETTINGS), 80);
  assert.equal(calculateDeliveryFee('Chattogram', DEFAULT_STORE_SETTINGS), 150);
  assert.equal(calculateDeliveryFee('Sylhet', DEFAULT_STORE_SETTINGS), 150);
});

test('generateOrderCode outputs valid uppercase order code', () => {
  const code = generateOrderCode(1766600000000, 0.42);
  assert.equal(isValidOrderCode(code), true);
  assert.ok(code.startsWith('HS-'));
});

test('validateCheckoutInput rejects missing mobile banking trxId and accepts valid COD', () => {
  assert.equal(
    validateCheckoutInput({
      customerName: 'Rakib Hasan',
      phone: '01712345678',
      division: 'Dhaka',
      district: 'Dhanmondi',
      address: 'House 12, Road 4, Dhanmondi',
      paymentMethod: 'cod',
    }),
    null,
  );

  assert.ok(
    validateCheckoutInput({
      customerName: 'Rakib Hasan',
      phone: '01712345678',
      division: 'Dhaka',
      district: 'Dhanmondi',
      address: 'House 12, Road 4, Dhanmondi',
      paymentMethod: 'bkash',
      trxId: '',
    }),
  );
});

test('computeOwnerKpis aggregates revenue excluding cancelled orders', () => {
  const base = {
    customerUid: 'guest',
    customerName: 'Test',
    phone: '01712345678',
    district: 'Dhanmondi',
    address: 'Road 7',
    paymentStatus: 'unpaid' as const,
    items: [],
    subtotal: 14900,
    deliveryFee: 80,
    country: 'Bangladesh' as const,
    createdAtMs: 1,
    updatedAtMs: 1,
  };
  const orders: OrderRecord[] = [
    { ...base, orderCode: 'HS-2026-1001AB', division: 'Dhaka', paymentMethod: 'cod', status: 'pending', total: 14980 },
    { ...base, orderCode: 'HS-2026-1002CD', division: 'Sylhet', paymentMethod: 'bkash', status: 'delivered', total: 15050 },
    { ...base, orderCode: 'HS-2026-1003EF', division: 'Dhaka', paymentMethod: 'nagad', status: 'cancelled', total: 14980 },
  ];
  const kpis = computeOwnerKpis(orders);
  assert.equal(kpis.totalOrders, 3);
  assert.equal(kpis.pendingOrders, 1);
  assert.equal(kpis.deliveredOrders, 1);
  assert.equal(kpis.cancelledOrders, 1);
  assert.equal(kpis.revenueBdt, 30030);
  assert.equal(kpis.divisionBreakdown.Dhaka, 2);
  assert.equal(kpis.divisionBreakdown.Sylhet, 1);
});
