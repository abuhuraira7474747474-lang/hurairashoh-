import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { PRODUCTS, type ProductItem } from './catalog';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_STORE_SETTINGS,
  type BdDivision,
  type OrderItemData,
  type OrderRecord,
  type OrderStatusRecord,
  type OrderStatusValue,
  type PaymentMethod,
  type PaymentStatus,
  type StoreSettingsData,
} from './shop-logic';

export interface FirestoreProductRecord {
  id: string;
  name: string;
  vendor: string;
  priceBdt: number;
  inStock: boolean;
  image: string;
  optionLegend: string;
  sizes: string[];
  url?: string;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function loadStoreSettings(): Promise<StoreSettingsData> {
  const path = 'settings/store';
  try {
    const snap = await getDoc(doc(db, 'settings', 'store'));
    if (!snap.exists()) return { ...DEFAULT_STORE_SETTINGS };
    const d = snap.data();
    return {
      storeName: typeof d.storeName === 'string' ? d.storeName : DEFAULT_STORE_SETTINGS.storeName,
      country: typeof d.country === 'string' ? d.country : DEFAULT_STORE_SETTINGS.country,
      city: typeof d.city === 'string' ? d.city : DEFAULT_STORE_SETTINGS.city,
      address: typeof d.address === 'string' ? d.address : DEFAULT_STORE_SETTINGS.address,
      phone: typeof d.phone === 'string' ? d.phone : DEFAULT_STORE_SETTINGS.phone,
      insideDhakaFee:
        typeof d.insideDhakaFee === 'number'
          ? d.insideDhakaFee
          : DEFAULT_STORE_SETTINGS.insideDhakaFee,
      outsideDhakaFee:
        typeof d.outsideDhakaFee === 'number'
          ? d.outsideDhakaFee
          : DEFAULT_STORE_SETTINGS.outsideDhakaFee,
      bkashNumber: typeof d.bkashNumber === 'string' ? d.bkashNumber : '',
      nagadNumber: typeof d.nagadNumber === 'string' ? d.nagadNumber : '',
      rocketNumber: typeof d.rocketNumber === 'string' ? d.rocketNumber : '',
      notice: typeof d.notice === 'string' ? d.notice : DEFAULT_STORE_SETTINGS.notice,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveStoreSettings(settings: StoreSettingsData): Promise<void> {
  const path = 'settings/store';
  try {
    await setDoc(doc(db, 'settings', 'store'), {
      storeName: settings.storeName.trim().slice(0, 80),
      country: settings.country.trim().slice(0, 40) || 'Bangladesh',
      city: settings.city.trim().slice(0, 60) || 'Dhaka',
      address: settings.address.trim().slice(0, 240),
      phone: settings.phone.trim().slice(0, 24),
      insideDhakaFee: Math.max(0, Math.min(5000, Number(settings.insideDhakaFee) || 0)),
      outsideDhakaFee: Math.max(0, Math.min(5000, Number(settings.outsideDhakaFee) || 0)),
      bkashNumber: settings.bkashNumber.trim().slice(0, 24),
      nagadNumber: settings.nagadNumber.trim().slice(0, 24),
      rocketNumber: settings.rocketNumber.trim().slice(0, 24),
      notice: settings.notice.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface PlaceOrderPayload {
  orderCode: string;
  customerName: string;
  phone: string;
  division: BdDivision;
  district: string;
  address: string;
  paymentMethod: PaymentMethod;
  trxId?: string;
  note?: string;
  items: OrderItemData[];
  subtotal: number;
  deliveryFee: number;
  total: number;
}

export async function placeOrder(payload: PlaceOrderPayload): Promise<void> {
  const orderPath = `orders/${payload.orderCode}`;
  const uid = auth.currentUser?.emailVerified ? auth.currentUser.uid : 'guest';
  const itemCount = Math.min(
    400,
    Math.max(
      1,
      payload.items.reduce((sum, it) => sum + Math.round(it.quantity), 0),
    ),
  );

  const sanitizedItems = payload.items.slice(0, 20).map((it) => ({
    productId: it.productId.slice(0, 100),
    variantId: Math.round(it.variantId),
    name: it.name.slice(0, 120),
    size: it.size.slice(0, 30),
    price: Math.max(0, Math.round(it.price)),
    quantity: Math.min(20, Math.max(1, Math.round(it.quantity))),
    image: (it.image || '').slice(0, 500),
  }));

  const orderData: Record<string, unknown> = {
    orderCode: payload.orderCode,
    customerUid: uid,
    customerName: payload.customerName.trim().slice(0, 100),
    phone: payload.phone.replace(/[\s\-()]/g, '').slice(0, 20),
    division: payload.division,
    district: payload.district.trim().slice(0, 60),
    address: payload.address.trim().slice(0, 300),
    paymentMethod: payload.paymentMethod,
    paymentStatus: 'unpaid',
    status: 'pending',
    items: sanitizedItems,
    subtotal: payload.subtotal,
    deliveryFee: payload.deliveryFee,
    total: payload.total,
    country: 'Bangladesh',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (payload.trxId && payload.trxId.trim()) {
    orderData.trxId = payload.trxId.trim().slice(0, 60);
  }
  if (payload.note && payload.note.trim()) {
    orderData.note = payload.note.trim().slice(0, 300);
  }

  const statusData = {
    orderCode: payload.orderCode,
    status: 'pending',
    paymentMethod: payload.paymentMethod,
    paymentStatus: 'unpaid',
    division: payload.division,
    itemCount,
    subtotal: payload.subtotal,
    deliveryFee: payload.deliveryFee,
    total: payload.total,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', payload.orderCode), orderData);
    batch.set(doc(db, 'orderStatus', payload.orderCode), statusData);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, orderPath);
  }
}

export async function trackOrderByCode(rawCode: string): Promise<OrderStatusRecord | null> {
  const code = rawCode.trim().toUpperCase();
  const path = `orderStatus/${code}`;
  try {
    const snap = await getDoc(doc(db, 'orderStatus', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      orderCode: String(d.orderCode),
      status: d.status as OrderStatusValue,
      paymentMethod: d.paymentMethod as PaymentMethod,
      paymentStatus: d.paymentStatus as PaymentStatus,
      division: d.division as BdDivision,
      itemCount: Number(d.itemCount) || 0,
      subtotal: Number(d.subtotal) || 0,
      deliveryFee: Number(d.deliveryFee) || 0,
      total: Number(d.total) || 0,
      createdAtMs: toMs(d.createdAt),
      updatedAtMs: toMs(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

function mapOrderDoc(d: Record<string, unknown>): OrderRecord {
  return {
    orderCode: String(d.orderCode || ''),
    customerUid: String(d.customerUid || 'guest'),
    customerName: String(d.customerName || ''),
    phone: String(d.phone || ''),
    division: (d.division as BdDivision) || 'Dhaka',
    district: String(d.district || ''),
    address: String(d.address || ''),
    paymentMethod: (d.paymentMethod as PaymentMethod) || 'cod',
    paymentStatus: (d.paymentStatus as PaymentStatus) || 'unpaid',
    trxId: typeof d.trxId === 'string' ? d.trxId : undefined,
    note: typeof d.note === 'string' ? d.note : undefined,
    status: (d.status as OrderStatusValue) || 'pending',
    items: Array.isArray(d.items) ? (d.items as OrderItemData[]) : [],
    subtotal: Number(d.subtotal) || 0,
    deliveryFee: Number(d.deliveryFee) || 0,
    total: Number(d.total) || 0,
    country: 'Bangladesh',
    createdAtMs: toMs(d.createdAt),
    updatedAtMs: toMs(d.updatedAt),
  };
}

export async function listMyOrders(): Promise<OrderRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'orders';
  try {
    const q = query(collection(db, path), where('customerUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapOrderDoc(docSnap.data()))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllOrders(): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapOrderDoc(docSnap.data()))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateOrderStatus(
  orderCode: string,
  status: OrderStatusValue,
  paymentStatus: PaymentStatus,
  note?: string,
): Promise<void> {
  const path = `orders/${orderCode}`;
  try {
    const batch = writeBatch(db);
    const orderPatch: Record<string, unknown> = {
      status,
      paymentStatus,
      updatedAt: serverTimestamp(),
    };
    if (note !== undefined) {
      orderPatch.note = note.trim().slice(0, 300);
    }
    batch.update(doc(db, 'orders', orderCode), orderPatch);
    batch.update(doc(db, 'orderStatus', orderCode), {
      status,
      paymentStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteOrderByCode(orderCode: string): Promise<void> {
  const path = `orders/${orderCode}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'orders', orderCode));
    batch.delete(doc(db, 'orderStatus', orderCode));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listProductsFromDb(): Promise<FirestoreProductRecord[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.id || docSnap.id),
        name: String(d.name || ''),
        vendor: String(d.vendor || 'Huraira Shop'),
        priceBdt: Number(d.priceBdt) || 0,
        inStock: d.inStock !== false,
        image: String(d.image || ''),
        optionLegend: String(d.optionLegend || 'Size'),
        sizes: Array.isArray(d.sizes) ? d.sizes.map(String) : ['S', 'M', 'L', 'XL'],
        url: typeof d.url === 'string' ? d.url : undefined,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function seedCatalogProducts(): Promise<void> {
  const path = 'products';
  try {
    const batch = writeBatch(db);
    for (const p of PRODUCTS) {
      batch.set(doc(db, path, p.id), {
        id: p.id,
        name: p.name,
        vendor: p.vendor,
        priceBdt: p.price,
        inStock: true,
        image: p.image,
        optionLegend: p.optionLegend,
        sizes: p.sizes,
        url: p.url,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveProductToDb(product: FirestoreProductRecord): Promise<void> {
  const path = `products/${product.id}`;
  try {
    await setDoc(doc(db, 'products', product.id), {
      id: product.id,
      name: product.name.trim().slice(0, 120),
      vendor: product.vendor.trim().slice(0, 80),
      priceBdt: Math.max(0, Math.min(1000000, Math.round(product.priceBdt))),
      inStock: Boolean(product.inStock),
      image: product.image.trim().slice(0, 500),
      optionLegend: product.optionLegend.trim().slice(0, 40) || 'Size',
      sizes: product.sizes.slice(0, 15).map((s) => s.trim()).filter(Boolean),
      ...(product.url ? { url: product.url.trim().slice(0, 500) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteProductFromDb(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'products', productId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function applyProductOverrides(
  baseProducts: ProductItem[],
  overrides: FirestoreProductRecord[],
): void {
  const map = new Map(overrides.map((o) => [o.id, o]));
  for (const p of baseProducts) {
    const ov = map.get(p.id);
    if (!ov) continue;
    p.name = ov.name;
    p.vendor = ov.vendor;
    p.price = ov.priceBdt;
    for (const v of p.variants) {
      v.a = ov.inStock;
    }
  }
}
