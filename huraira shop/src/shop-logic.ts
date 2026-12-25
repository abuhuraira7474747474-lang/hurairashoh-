export const BD_DIVISIONS = [
  'Dhaka',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
] as const;

export type BdDivision = (typeof BD_DIVISIONS)[number];
export type PaymentMethod = 'cod' | 'bkash' | 'nagad' | 'rocket';
export type PaymentStatus = 'unpaid' | 'verified';
export type OrderStatusValue =
  | 'pending'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export const ORDER_STATUS_STEPS: OrderStatusValue[] = [
  'pending',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
];

export const ORDER_STATUS_LABELS: Record<OrderStatusValue, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: 'Cash on Delivery',
  bkash: 'bKash',
  nagad: 'Nagad',
  rocket: 'Rocket',
};

export const BD_PHONE_REGEX = /^(\+?88)?01[3-9][0-9]{8}$/;
export const ORDER_CODE_REGEX = /^[A-Z0-9-]+$/;

export interface StoreSettingsData {
  storeName: string;
  country: string;
  city: string;
  address: string;
  phone: string;
  insideDhakaFee: number;
  outsideDhakaFee: number;
  bkashNumber: string;
  nagadNumber: string;
  rocketNumber: string;
  notice: string;
}

export const DEFAULT_STORE_SETTINGS: StoreSettingsData = {
  storeName: 'Huraira Shop',
  country: 'Bangladesh',
  city: 'Dhaka',
  address: 'House 14, Road 7, Dhanmondi, Dhaka 1205, Bangladesh',
  phone: '+880 1700-000000',
  insideDhakaFee: 80,
  outsideDhakaFee: 150,
  bkashNumber: '01700-000000',
  nagadNumber: '01700-000000',
  rocketNumber: '01700-000000-0',
  notice: 'Nationwide delivery across Bangladesh · Cash on Delivery, bKash, Nagad & Rocket',
};

export interface OrderItemData {
  productId: string;
  variantId: number;
  name: string;
  size: string;
  price: number;
  quantity: number;
  image: string;
}

export interface OrderRecord {
  orderCode: string;
  customerUid: string;
  customerName: string;
  phone: string;
  division: BdDivision;
  district: string;
  address: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  trxId?: string;
  note?: string;
  status: OrderStatusValue;
  items: OrderItemData[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  country: 'Bangladesh';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OrderStatusRecord {
  orderCode: string;
  status: OrderStatusValue;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  division: BdDivision;
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export function formatBdt(amount: number): string {
  const rounded = Math.round(amount);
  return `৳${rounded.toLocaleString('en-US')}`;
}

export function normalizeBdPhone(raw: string): string {
  return raw.replace(/[\s\-()]/g, '');
}

export function isValidBdPhone(raw: string): boolean {
  const normalized = normalizeBdPhone(raw);
  return BD_PHONE_REGEX.test(normalized);
}

export function calculateDeliveryFee(
  division: BdDivision,
  settings: Pick<StoreSettingsData, 'insideDhakaFee' | 'outsideDhakaFee'> = DEFAULT_STORE_SETTINGS,
): number {
  return division === 'Dhaka' ? settings.insideDhakaFee : settings.outsideDhakaFee;
}

export function generateOrderCode(nowMs = Date.now(), rand = Math.random()): string {
  const year = new Date(nowMs).getFullYear();
  const num = Math.floor(1000 + rand * 9000);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const suffix =
    chars[Math.floor(rand * chars.length)] +
    chars[(Math.floor(nowMs) + num) % chars.length];
  return `HS-${year}-${num}${suffix}`;
}

export interface CheckoutInput {
  customerName: string;
  phone: string;
  division: string;
  district: string;
  address: string;
  paymentMethod: string;
  trxId?: string;
  note?: string;
}

export function validateCheckoutInput(input: CheckoutInput): string | null {
  const name = input.customerName.trim();
  if (name.length < 2 || name.length > 100) {
    return 'Please enter your full name (2–100 characters).';
  }
  if (!isValidBdPhone(input.phone)) {
    return 'Please enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX).';
  }
  if (!BD_DIVISIONS.includes(input.division as BdDivision)) {
    return 'Please select a valid Bangladesh division.';
  }
  const district = input.district.trim();
  if (district.length < 2 || district.length > 60) {
    return 'Please enter your district or area (e.g. Dhanmondi).';
  }
  const address = input.address.trim();
  if (address.length < 5 || address.length > 300) {
    return 'Please enter your full delivery address (min 5 characters).';
  }
  if (!['cod', 'bkash', 'nagad', 'rocket'].includes(input.paymentMethod)) {
    return 'Please choose a payment method.';
  }
  if (input.paymentMethod !== 'cod') {
    const trx = (input.trxId || '').trim();
    if (trx.length < 4 || trx.length > 60) {
      return `Please enter your ${PAYMENT_METHOD_LABELS[input.paymentMethod as PaymentMethod]} Transaction ID.`;
    }
  }
  return null;
}

export interface OwnerKpis {
  totalOrders: number;
  pendingOrders: number;
  confirmedOrPacking: number;
  deliveredOrders: number;
  cancelledOrders: number;
  revenueBdt: number;
  paymentBreakdown: Record<PaymentMethod, number>;
  divisionBreakdown: Record<string, number>;
}

export function computeOwnerKpis(orders: OrderRecord[]): OwnerKpis {
  const paymentBreakdown: Record<PaymentMethod, number> = {
    cod: 0,
    bkash: 0,
    nagad: 0,
    rocket: 0,
  };
  const divisionBreakdown: Record<string, number> = {};

  let pendingOrders = 0;
  let confirmedOrPacking = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let revenueBdt = 0;

  for (const o of orders) {
    paymentBreakdown[o.paymentMethod] = (paymentBreakdown[o.paymentMethod] || 0) + 1;
    divisionBreakdown[o.division] = (divisionBreakdown[o.division] || 0) + 1;

    if (o.status === 'pending') pendingOrders++;
    else if (o.status === 'confirmed' || o.status === 'packed' || o.status === 'shipped') {
      confirmedOrPacking++;
    } else if (o.status === 'delivered') {
      deliveredOrders++;
    } else if (o.status === 'cancelled') {
      cancelledOrders++;
    }

    if (o.status !== 'cancelled') {
      revenueBdt += o.total;
    }
  }

  return {
    totalOrders: orders.length,
    pendingOrders,
    confirmedOrPacking,
    deliveredOrders,
    cancelledOrders,
    revenueBdt,
    paymentBreakdown,
    divisionBreakdown,
  };
}

export function isValidOrderCode(raw: string): boolean {
  const code = raw.trim().toUpperCase();
  return code.length >= 6 && code.length <= 32 && ORDER_CODE_REGEX.test(code);
}
