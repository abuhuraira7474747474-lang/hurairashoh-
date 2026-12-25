import { type CatalogJSON, SHOP_HOST, type Variant } from './catalog';

export interface BagEntry {
  id: number;
  quantity: number;
}

export interface ValidatedCatalogItem {
  id: string;
  name: string;
  price: number;
  image: string;
  url: string;
  variants: Variant[];
}

export function validateCatalog(raw: unknown): CatalogJSON {
  if (!raw || typeof raw !== 'object') {
    throw new Error('The product list is unavailable.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    throw new Error('The product list is unavailable.');
  }
  for (const item of obj.items) {
    if (!item || typeof item !== 'object') {
      throw new Error('The product list is unavailable.');
    }
    const it = item as Record<string, unknown>;
    if (typeof it.id !== 'string' || typeof it.name !== 'string') {
      throw new Error('The product list is unavailable.');
    }
    if (typeof it.price !== 'number' || !Number.isFinite(it.price) || it.price < 0) {
      throw new Error('The product list is unavailable.');
    }
    if (!Array.isArray(it.variants)) {
      throw new Error('The product list is unavailable.');
    }
    for (const v of it.variants) {
      if (!v || typeof v !== 'object') {
        throw new Error('The product list is unavailable.');
      }
      const vr = v as Record<string, unknown>;
      if (
        !Number.isSafeInteger(vr.id) ||
        typeof vr.a !== 'boolean' ||
        !Array.isArray(vr.o) ||
        !vr.o.every((opt) => typeof opt === 'string')
      ) {
        throw new Error('The product list is unavailable.');
      }
    }
  }
  return raw as CatalogJSON;
}

export function parseBagEntries(raw: unknown): BagEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: BagEntry[] = [];
  for (const entry of raw) {
    if (out.length >= 50) break;
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (
      typeof e.id === 'number' &&
      Number.isSafeInteger(e.id) &&
      typeof e.quantity === 'number' &&
      Number.isSafeInteger(e.quantity) &&
      e.quantity >= 1 &&
      e.quantity <= 20
    ) {
      out.push({ id: e.id, quantity: e.quantity });
    }
  }
  return out;
}

export function findVariantInCatalog(
  catalog: CatalogJSON,
  variantId: number,
): { item: CatalogJSON['items'][number]; variant: Variant } | null {
  for (const item of catalog.items) {
    const variant = item.variants.find((v) => v.id === variantId);
    if (variant) return { item, variant };
  }
  return null;
}

export function addItemsToBag(
  current: BagEntry[],
  toAdd: Array<{ id: number; quantity?: number }>,
  catalog: CatalogJSON,
): BagEntry[] {
  const next = current.map((e) => ({ ...e }));
  for (const req of toAdd) {
    const found = findVariantInCatalog(catalog, req.id);
    if (!found || !found.variant.a) {
      throw new Error('Please choose an available size.');
    }
    const qty = req.quantity ?? 1;
    const existing = next.find((e) => e.id === req.id);
    if (existing) {
      existing.quantity = Math.min(20, existing.quantity + qty);
    } else if (next.length < 50) {
      next.push({ id: req.id, quantity: Math.min(20, Math.max(1, qty)) });
    }
  }
  return next;
}

export function removeItemFromBag(current: BagEntry[], variantId: number): BagEntry[] {
  return current.filter((e) => e.id !== variantId);
}

export function countBagItems(entries: BagEntry[]): number {
  return entries.reduce((sum, e) => sum + e.quantity, 0);
}

export function formatMoney(amount: number): string {
  return `৳${Math.round(amount).toLocaleString('en-US')}`;
}

export function assertShopUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname !== SHOP_HOST) {
    throw new Error('Unexpected product URL hostname.');
  }
  return parsed.href;
}

export function buildShortlistText(entries: BagEntry[], catalog: CatalogJSON): string {
  const parts: string[] = [
    'HURAIRA SHOP (BANGLADESH) — ORDER SHORTLIST',
    'Location: Dhaka, Bangladesh · Delivery: Inside Dhaka ৳80 / Outside Dhaka ৳150',
    '',
  ];
  for (const entry of entries) {
    const found = findVariantInCatalog(catalog, entry.id);
    if (!found) continue;
    const size = found.variant.o.join(' / ');
    parts.push(`${found.item.name} · Size ${size} · Qty ${entry.quantity} · ${formatMoney(found.item.price * entry.quantity)}\n${found.item.url}`);
  }
  return parts.join('\n\n');
}
