import './runway.css';
import { initBagController } from './bag-controller';
import { PRODUCTS } from './catalog';
import { initStoreModals } from './modals';
import { patchRunwayProducts, renderRunwayMarkup } from './render-markup';
import { defineRunwayElement, setRunwayBag } from './runway-element';
import { DEFAULT_STORE_SETTINGS, formatBdt, type StoreSettingsData } from './shop-logic';
import { applyProductOverrides, listProductsFromDb, loadStoreSettings } from './store-service';

let currentSettings: StoreSettingsData = { ...DEFAULT_STORE_SETTINGS };

function updateFooterUI(settings: StoreSettingsData): void {
  const nameEl = document.querySelector('[data-store-name]');
  if (nameEl) nameEl.textContent = settings.storeName;

  const addrEl = document.querySelector('[data-store-address]');
  if (addrEl) addrEl.textContent = settings.address;

  const delEl = document.querySelector('[data-store-delivery]');
  if (delEl) {
    delEl.textContent = `Inside Dhaka ${formatBdt(settings.insideDhakaFee)} · Outside Dhaka ${formatBdt(settings.outsideDhakaFee)} · Cash on Delivery, bKash, Nagad & Rocket`;
  }

  const phoneEl = document.querySelector('[data-store-phone]');
  if (phoneEl) phoneEl.textContent = settings.phone;

  const brandMark = document.querySelector('.brand-mark');
  if (brandMark) brandMark.textContent = settings.storeName;
}

const section = document.querySelector('runway-section');
if (section) {
  section.innerHTML = renderRunwayMarkup();
}

let bagRef: ReturnType<typeof initBagController> | null = null;

const modals = initStoreModals({
  getSettings: () => currentSettings,
  onSettingsUpdated: (next) => {
    currentSettings = next;
    updateFooterUI(next);
    bagRef?.refresh();
  },
  onProductsUpdated: () => {
    patchRunwayProducts();
    bagRef?.refresh();
  },
});

const bag = initBagController({
  getSettings: () => currentSettings,
  onTrackOrder: (code) => modals.openTrack(code),
});
bagRef = bag;

setRunwayBag(bag);
defineRunwayElement();

// Wire header & footer triggers
document.getElementById('open-track')?.addEventListener('click', () => modals.openTrack());
document.getElementById('open-my-orders')?.addEventListener('click', () => modals.openMyOrders());
document.getElementById('open-owner')?.addEventListener('click', () => modals.openOwner());
document.querySelector('[data-footer-track]')?.addEventListener('click', () => modals.openTrack());
document.querySelector('[data-footer-orders]')?.addEventListener('click', () => modals.openMyOrders());
document.querySelector('[data-footer-owner]')?.addEventListener('click', () => modals.openOwner());

updateFooterUI(currentSettings);

// Load public store settings and live product overrides if seeded in Firestore
void (async () => {
  try {
    const loaded = await loadStoreSettings();
    currentSettings = loaded;
    updateFooterUI(loaded);
  } catch {
    // Keep default Bangladesh store settings cleanly
  }
  try {
    const dbProducts = await listProductsFromDb();
    if (dbProducts.length > 0) {
      applyProductOverrides(PRODUCTS, dbProducts);
      patchRunwayProducts();
      bagRef?.refresh();
    }
  } catch {
    // Keep bundled runway catalog cleanly
  }
})();
