import { CATALOG_SOURCE, LOOKS, PRODUCTS, STORAGE_KEY, type CatalogJSON } from './catalog';
import {
  addItemsToBag,
  assertShopUrl,
  type BagEntry,
  buildShortlistText,
  countBagItems,
  findVariantInCatalog,
  formatMoney,
  parseBagEntries,
  removeItemFromBag,
  validateCatalog,
} from './bag-logic';
import { getFriendlyFirestoreError } from './firebase';
import {
  BD_DIVISIONS,
  type BdDivision,
  calculateDeliveryFee,
  DEFAULT_STORE_SETTINGS,
  formatBdt,
  generateOrderCode,
  normalizeBdPhone,
  type OrderItemData,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type StoreSettingsData,
  validateCheckoutInput,
} from './shop-logic';
import { placeOrder } from './store-service';

export interface BagAPI {
  add(items: Array<{ id: number; quantity: number }>): Promise<void>;
  count(): number;
  open(): void;
  openCheckout(): void;
  refresh(): void;
}

export interface BagControllerOptions {
  getSettings: () => StoreSettingsData;
  onTrackOrder?: (orderCode: string) => void;
}

type BagView = 'bag' | 'checkout' | 'confirmation';

interface ConfirmedSummary {
  orderCode: string;
  customerName: string;
  phone: string;
  division: BdDivision;
  district: string;
  address: string;
  paymentMethod: PaymentMethod;
  trxId?: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  itemCount: number;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function initBagController(options?: BagControllerOptions): BagAPI {
  const getSettings = options?.getSettings ?? (() => DEFAULT_STORE_SETTINGS);
  let catalog: CatalogJSON | null = null;
  let toastTimer: number | null = null;
  let currentView: BagView = 'bag';
  let confirmed: ConfirmedSummary | null = null;
  let isSubmitting = false;

  // Preserve checkout form draft across renders inside dialog session
  const draft = {
    customerName: '',
    phone: '',
    division: 'Dhaka' as BdDivision,
    district: '',
    address: '',
    paymentMethod: 'cod' as PaymentMethod,
    trxId: '',
    note: '',
  };

  const dialog = document.getElementById('bag-dialog') as HTMLDialogElement | null;
  const openBtn = document.getElementById('open-bag');
  const closeBtn = document.getElementById('close-bag');
  const titleEl = document.getElementById('bag-title');
  const bodyEl = document.getElementById('bag-body');
  const statusEl = document.getElementById('bag-status');

  function buildLiveCatalog(): CatalogJSON {
    return {
      source: CATALOG_SOURCE,
      looks: LOOKS.map((l) => ({
        name: l.name,
        description: l.description,
        image: l.modelSrc640,
        products: l.pieces.map((p) => p.productId),
      })),
      items: PRODUCTS.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        price: p.price,
        image: p.image,
        sizes: p.sizes,
        variants: p.variants,
        url: p.url,
      })),
    };
  }

  function loadCatalog(): CatalogJSON {
    if (catalog) return catalog;
    catalog = validateCatalog(buildLiveCatalog());
    return catalog;
  }

  function readEntries(): BagEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      return parseBagEntries(JSON.parse(raw));
    } catch {
      return [];
    }
  }

  function saveEntries(entries: BagEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, 50)));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  function showToast(message: string): void {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.add('is-on');
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      statusEl.classList.remove('is-on');
      toastTimer = null;
    }, 2600);
  }

  function updateCounters(entries: BagEntry[]): void {
    const totalCount = String(countBagItems(entries));
    document.querySelectorAll('[data-cart-count]').forEach((node) => {
      node.textContent = totalCount;
    });
  }

  function resolveBagDetails(entries: BagEntry[]): {
    items: OrderItemData[];
    subtotal: number;
  } {
    const cat = loadCatalog();
    const items: OrderItemData[] = [];
    let subtotal = 0;

    for (const entry of entries) {
      const found = findVariantInCatalog(cat, entry.id);
      if (!found) continue;
      const { item, variant } = found;
      subtotal += item.price * entry.quantity;
      items.push({
        productId: item.id,
        variantId: variant.id,
        name: item.name,
        size: variant.o.join(' / '),
        price: item.price,
        quantity: entry.quantity,
        image: item.image,
      });
    }
    return { items, subtotal };
  }

  function updateQuantity(variantId: number, delta: number): void {
    const entries = readEntries();
    const next: BagEntry[] = [];
    for (const e of entries) {
      if (e.id === variantId) {
        const q = e.quantity + delta;
        if (q >= 1) {
          next.push({ id: e.id, quantity: Math.min(20, q) });
        }
      } else {
        next.push(e);
      }
    }
    saveEntries(next);
    renderDialog();
  }

  function downloadShortlist(entries: BagEntry[]): void {
    if (entries.length === 0) return;
    const cat = loadCatalog();
    const text = buildShortlistText(entries, cat);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'huraira-shop-order-shortlist.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderBagView(container: HTMLElement, entries: BagEntry[]): void {
    const settings = getSettings();
    if (titleEl) titleEl.textContent = 'Your bag';

    const note = el(
      'p',
      'bag-note',
      `${settings.storeName} · ${settings.city}, ${settings.country}. Delivery: Inside Dhaka ${formatBdt(settings.insideDhakaFee)} / Outside Dhaka ${formatBdt(settings.outsideDhakaFee)}.`,
    );
    container.appendChild(note);

    const listEl = el('div', 'bag-items-list');
    container.appendChild(listEl);

    if (entries.length === 0) {
      listEl.appendChild(
        el(
          'p',
          'bag-empty',
          'Your bag is empty. Select a piece and size on the runway to place an order.',
        ),
      );
      return;
    }

    const cat = loadCatalog();
    let subtotal = 0;

    for (const entry of entries) {
      const found = findVariantInCatalog(cat, entry.id);
      if (!found) continue;
      const { item, variant } = found;
      subtotal += item.price * entry.quantity;

      const row = el('div', 'bag-row');

      const img = document.createElement('img');
      img.src = item.image;
      img.alt = item.name;
      img.width = 60;
      img.height = 80;
      img.decoding = 'async';

      const details = el('div', 'bag-row-details');
      details.appendChild(el('h3', undefined, item.name));
      details.appendChild(
        el('p', 'bag-row-meta', `Size ${variant.o.join(' / ')} · ${formatMoney(item.price)}`),
      );

      const qtyRow = el('div', 'bag-qty-row');
      const minusBtn = el('button', 'bag-qty-btn', '−');
      minusBtn.type = 'button';
      minusBtn.setAttribute('aria-label', `Decrease quantity of ${item.name}`);
      minusBtn.addEventListener('click', () => updateQuantity(entry.id, -1));

      const qtyVal = el('span', 'bag-qty-val', String(entry.quantity));

      const plusBtn = el('button', 'bag-qty-btn', '+');
      plusBtn.type = 'button';
      plusBtn.setAttribute('aria-label', `Increase quantity of ${item.name}`);
      plusBtn.disabled = entry.quantity >= 20;
      plusBtn.addEventListener('click', () => updateQuantity(entry.id, 1));

      const lineTotal = el('span', 'bag-line-total', formatMoney(item.price * entry.quantity));

      qtyRow.appendChild(minusBtn);
      qtyRow.appendChild(qtyVal);
      qtyRow.appendChild(plusBtn);
      qtyRow.appendChild(lineTotal);
      details.appendChild(qtyRow);

      const link = document.createElement('a');
      try {
        link.href = assertShopUrl(item.url);
      } catch {
        link.href = '#';
      }
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'View piece details ↗';
      details.appendChild(link);

      const removeBtn = el('button', 'bag-remove-btn', '×');
      removeBtn.type = 'button';
      removeBtn.setAttribute('aria-label', `Remove ${item.name}`);
      removeBtn.addEventListener('click', () => {
        const updated = removeItemFromBag(readEntries(), entry.id);
        saveEntries(updated);
        renderDialog();
      });

      row.appendChild(img);
      row.appendChild(details);
      row.appendChild(removeBtn);
      listEl.appendChild(row);
    }

    const totals = el('div', 'bag-summary');
    const subRow = el('div', 'bag-summary-row');
    subRow.appendChild(el('span', undefined, 'Subtotal'));
    subRow.appendChild(el('strong', 'tabular-num', formatBdt(subtotal)));
    totals.appendChild(subRow);
    totals.appendChild(
      el(
        'p',
        'bag-summary-hint',
        `Delivery fee calculated at checkout (${formatBdt(settings.insideDhakaFee)} Dhaka · ${formatBdt(settings.outsideDhakaFee)} outside Dhaka).`,
      ),
    );
    container.appendChild(totals);

    const actions = el('div', 'bag-actions');
    const checkoutBtn = el('button', 'hs-btn hs-btn-primary', 'Proceed to Checkout');
    checkoutBtn.type = 'button';
    checkoutBtn.id = 'bag-proceed-checkout';
    checkoutBtn.addEventListener('click', () => {
      currentView = 'checkout';
      renderDialog();
    });

    const exportBtn = el('button', 'hs-btn hs-btn-outline', 'Download shortlist');
    exportBtn.type = 'button';
    exportBtn.id = 'export-bag';
    exportBtn.addEventListener('click', () => downloadShortlist(entries));

    actions.appendChild(checkoutBtn);
    actions.appendChild(exportBtn);
    container.appendChild(actions);
  }

  function getMerchantNumber(method: PaymentMethod, settings: StoreSettingsData): string {
    if (method === 'bkash') return settings.bkashNumber || '01700-000000';
    if (method === 'nagad') return settings.nagadNumber || '01700-000000';
    if (method === 'rocket') return settings.rocketNumber || '01700-000000-0';
    return '';
  }

  function renderCheckoutView(container: HTMLElement, entries: BagEntry[]): void {
    const settings = getSettings();
    if (titleEl) titleEl.textContent = 'Bangladesh Checkout';

    const { items, subtotal } = resolveBagDetails(entries);
    if (items.length === 0) {
      currentView = 'bag';
      renderBagView(container, entries);
      return;
    }

    const backBtn = el('button', 'hs-link-btn', '← Back to bag');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      currentView = 'bag';
      renderDialog();
    });
    container.appendChild(backBtn);

    const form = document.createElement('form');
    form.className = 'hs-form';
    form.noValidate = true;

    const errorEl = el('div', 'hs-form-error');
    errorEl.setAttribute('role', 'alert');
    errorEl.hidden = true;

    const makeField = (
      labelText: string,
      input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
      hintText?: string,
    ): HTMLElement => {
      const wrap = el('label', 'hs-field');
      wrap.appendChild(el('span', 'hs-label', labelText));
      wrap.appendChild(input);
      if (hintText) {
        wrap.appendChild(el('span', 'hs-field-hint', hintText));
      }
      return wrap;
    };

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.id = 'chk-name';
    nameInput.placeholder = 'e.g. MD Tanvir Ahmed';
    nameInput.required = true;
    nameInput.autocomplete = 'name';
    nameInput.value = draft.customerName;
    nameInput.addEventListener('input', () => {
      draft.customerName = nameInput.value;
    });

    const phoneInput = document.createElement('input');
    phoneInput.type = 'tel';
    phoneInput.id = 'chk-phone';
    phoneInput.placeholder = '017XXXXXXXX';
    phoneInput.required = true;
    phoneInput.autocomplete = 'tel';
    phoneInput.value = draft.phone;
    phoneInput.addEventListener('input', () => {
      draft.phone = phoneInput.value;
    });

    const row1 = el('div', 'hs-form-grid');
    row1.appendChild(makeField('Full name', nameInput));
    row1.appendChild(makeField('Bangladesh mobile number', phoneInput, 'Accepts 013–019 or +8801...'));
    form.appendChild(row1);

    const divisionSelect = document.createElement('select');
    divisionSelect.id = 'chk-division';
    for (const div of BD_DIVISIONS) {
      const opt = document.createElement('option');
      opt.value = div;
      opt.textContent = div;
      if (div === draft.division) opt.selected = true;
      divisionSelect.appendChild(opt);
    }

    const districtInput = document.createElement('input');
    districtInput.type = 'text';
    districtInput.id = 'chk-district';
    districtInput.placeholder = 'e.g. Dhanmondi, Dhaka';
    districtInput.required = true;
    districtInput.value = draft.district;
    districtInput.addEventListener('input', () => {
      draft.district = districtInput.value;
    });

    const row2 = el('div', 'hs-form-grid');
    row2.appendChild(makeField('Division (Bangladesh)', divisionSelect));
    row2.appendChild(makeField('District / Area', districtInput));
    form.appendChild(row2);

    const addressInput = document.createElement('textarea');
    addressInput.id = 'chk-address';
    addressInput.rows = 2;
    addressInput.placeholder = 'House, road, block, sector or landmark';
    addressInput.required = true;
    addressInput.value = draft.address;
    addressInput.addEventListener('input', () => {
      draft.address = addressInput.value;
    });
    form.appendChild(makeField('Full delivery address', addressInput));

    // Payment method selector
    const payWrap = el('fieldset', 'hs-fieldset');
    payWrap.appendChild(el('legend', 'hs-label', 'Payment method'));
    const payGrid = el('div', 'hs-pay-grid');

    const payMethods: PaymentMethod[] = ['cod', 'bkash', 'nagad', 'rocket'];
    const trxBox = el('div', 'hs-trx-box');
    const trxGuide = el('p', 'hs-trx-guide');
    const trxInput = document.createElement('input');
    trxInput.type = 'text';
    trxInput.id = 'chk-trx';
    trxInput.placeholder = 'Enter Transaction ID (e.g. BL98XYZ123)';
    trxInput.value = draft.trxId;
    trxInput.addEventListener('input', () => {
      draft.trxId = trxInput.value;
    });
    trxBox.appendChild(trxGuide);
    trxBox.appendChild(makeField('Transaction ID', trxInput));

    const summaryFeeEl = el('span', 'tabular-num');
    const summaryTotalEl = el('strong', 'tabular-num');

    const syncDynamicCheckout = () => {
      const fee = calculateDeliveryFee(draft.division, settings);
      const total = subtotal + fee;
      summaryFeeEl.textContent = formatBdt(fee);
      summaryTotalEl.textContent = formatBdt(total);

      if (draft.paymentMethod === 'cod') {
        trxBox.hidden = true;
      } else {
        trxBox.hidden = false;
        const mNum = getMerchantNumber(draft.paymentMethod, settings);
        trxGuide.textContent = `Send ${formatBdt(total)} via ${PAYMENT_METHOD_LABELS[draft.paymentMethod]} (Send Money / Payment) to ${mNum}, then enter your Transaction ID below.`;
      }
    };

    divisionSelect.addEventListener('change', () => {
      draft.division = divisionSelect.value as BdDivision;
      syncDynamicCheckout();
    });

    for (const pm of payMethods) {
      const lbl = el('label', 'hs-pay-option');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'paymentMethod';
      radio.value = pm;
      radio.checked = draft.paymentMethod === pm;
      radio.addEventListener('change', () => {
        if (radio.checked) {
          draft.paymentMethod = pm;
          syncDynamicCheckout();
        }
      });
      lbl.appendChild(radio);
      lbl.appendChild(el('span', undefined, PAYMENT_METHOD_LABELS[pm]));
      payGrid.appendChild(lbl);
    }

    payWrap.appendChild(payGrid);
    form.appendChild(payWrap);
    form.appendChild(trxBox);

    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.id = 'chk-note';
    noteInput.placeholder = 'Optional delivery note (e.g. Call before arriving)';
    noteInput.value = draft.note;
    noteInput.addEventListener('input', () => {
      draft.note = noteInput.value;
    });
    form.appendChild(makeField('Order note (optional)', noteInput));

    // Summary block
    const summaryBox = el('div', 'bag-summary hs-checkout-summary');
    const rSub = el('div', 'bag-summary-row');
    rSub.appendChild(el('span', undefined, `Items (${countBagItems(entries)})`));
    rSub.appendChild(el('span', 'tabular-num', formatBdt(subtotal)));
    const rFee = el('div', 'bag-summary-row');
    rFee.appendChild(el('span', undefined, 'Delivery charge'));
    rFee.appendChild(summaryFeeEl);
    const rTot = el('div', 'bag-summary-row bag-summary-total');
    rTot.appendChild(el('span', undefined, 'Total payable'));
    rTot.appendChild(summaryTotalEl);

    summaryBox.appendChild(rSub);
    summaryBox.appendChild(rFee);
    summaryBox.appendChild(rTot);
    form.appendChild(summaryBox);
    form.appendChild(errorEl);

    const submitBtn = el('button', 'hs-btn hs-btn-primary', isSubmitting ? 'Placing order…' : 'Place Order');
    submitBtn.type = 'submit';
    submitBtn.id = 'chk-submit';
    submitBtn.disabled = isSubmitting;
    form.appendChild(submitBtn);

    syncDynamicCheckout();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isSubmitting) return;

      const validationErr = validateCheckoutInput({
        customerName: draft.customerName,
        phone: draft.phone,
        division: draft.division,
        district: draft.district,
        address: draft.address,
        paymentMethod: draft.paymentMethod,
        trxId: draft.trxId,
        note: draft.note,
      });

      if (validationErr) {
        errorEl.textContent = validationErr;
        errorEl.hidden = false;
        return;
      }

      errorEl.hidden = true;
      isSubmitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Placing order…';

      const fee = calculateDeliveryFee(draft.division, settings);
      const total = subtotal + fee;
      const orderCode = generateOrderCode();
      const normalizedPhone = normalizeBdPhone(draft.phone);

      try {
        await placeOrder({
          orderCode,
          customerName: draft.customerName,
          phone: normalizedPhone,
          division: draft.division,
          district: draft.district,
          address: draft.address,
          paymentMethod: draft.paymentMethod,
          trxId: draft.paymentMethod !== 'cod' ? draft.trxId : undefined,
          note: draft.note,
          items,
          subtotal,
          deliveryFee: fee,
          total,
        });

        confirmed = {
          orderCode,
          customerName: draft.customerName.trim(),
          phone: normalizedPhone,
          division: draft.division,
          district: draft.district.trim(),
          address: draft.address.trim(),
          paymentMethod: draft.paymentMethod,
          trxId: draft.paymentMethod !== 'cod' ? draft.trxId.trim() : undefined,
          subtotal,
          deliveryFee: fee,
          total,
          itemCount: countBagItems(entries),
        };

        saveEntries([]);
        updateCounters([]);
        draft.trxId = '';
        draft.note = '';
        currentView = 'confirmation';
        showToast(`Order ${orderCode} placed`);
        renderDialog();
      } catch (err) {
        errorEl.textContent = getFriendlyFirestoreError(err);
        errorEl.hidden = false;
      } finally {
        isSubmitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = 'Place Order';
      }
    });

    container.appendChild(form);
  }

  function renderConfirmationView(container: HTMLElement): void {
    if (titleEl) titleEl.textContent = 'Order Confirmed';
    if (!confirmed) {
      currentView = 'bag';
      renderBagView(container, readEntries());
      return;
    }

    const wrap = el('div', 'hs-confirm-box');
    wrap.appendChild(el('p', 'hs-confirm-kicker', 'Thank you for ordering from Huraira Shop'));
    wrap.appendChild(
      el('p', 'bag-note', 'Your order has been saved. Save your Order ID below to track delivery status anytime.'),
    );

    const codeCard = el('div', 'hs-order-code-card');
    const codeLabel = el('span', 'hs-label', 'Order ID');
    const codeVal = el('strong', 'hs-order-code tabular-num', confirmed.orderCode);
    const copyBtn = el('button', 'hs-btn hs-btn-outline hs-btn-sm', 'Copy ID');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      if (!confirmed) return;
      navigator.clipboard?.writeText(confirmed.orderCode).then(
        () => {
          copyBtn.textContent = 'Copied';
          window.setTimeout(() => {
            copyBtn.textContent = 'Copy ID';
          }, 1800);
        },
        () => showToast('Copy the Order ID shown above'),
      );
    });
    codeCard.appendChild(codeLabel);
    codeCard.appendChild(codeVal);
    codeCard.appendChild(copyBtn);
    wrap.appendChild(codeCard);

    const details = el('dl', 'hs-dl');
    const addRow = (k: string, v: string) => {
      details.appendChild(el('dt', undefined, k));
      details.appendChild(el('dd', undefined, v));
    };
    addRow('Status', 'Pending confirmation');
    addRow('Customer', confirmed.customerName);
    addRow('Mobile', confirmed.phone);
    addRow('Delivery', `${confirmed.address}, ${confirmed.district}, ${confirmed.division}, Bangladesh`);
    addRow(
      'Payment',
      confirmed.trxId
        ? `${PAYMENT_METHOD_LABELS[confirmed.paymentMethod]} (TrxID: ${confirmed.trxId})`
        : PAYMENT_METHOD_LABELS[confirmed.paymentMethod],
    );
    addRow('Items', String(confirmed.itemCount));
    addRow('Total', `${formatBdt(confirmed.total)} (incl. ${formatBdt(confirmed.deliveryFee)} delivery)`);
    wrap.appendChild(details);

    const actions = el('div', 'bag-actions');
    const trackBtn = el('button', 'hs-btn hs-btn-primary', 'Track this order');
    trackBtn.type = 'button';
    trackBtn.addEventListener('click', () => {
      const code = confirmed?.orderCode || '';
      dialog?.close();
      options?.onTrackOrder?.(code);
    });

    const continueBtn = el('button', 'hs-btn hs-btn-outline', 'Continue shopping');
    continueBtn.type = 'button';
    continueBtn.addEventListener('click', () => {
      currentView = 'bag';
      confirmed = null;
      dialog?.close();
    });

    actions.appendChild(trackBtn);
    actions.appendChild(continueBtn);
    wrap.appendChild(actions);

    container.appendChild(wrap);
  }

  function renderDialog(): void {
    const entries = readEntries();
    updateCounters(entries);
    if (!bodyEl) return;
    bodyEl.innerHTML = '';

    if (currentView === 'checkout') {
      renderCheckoutView(bodyEl, entries);
    } else if (currentView === 'confirmation') {
      renderConfirmationView(bodyEl);
    } else {
      renderBagView(bodyEl, entries);
    }
  }

  async function add(items: Array<{ id: number; quantity: number }>): Promise<void> {
    const cat = loadCatalog();
    const updated = addItemsToBag(readEntries(), items, cat);
    saveEntries(updated);
    updateCounters(updated);
    if (dialog?.open && currentView !== 'confirmation') {
      renderDialog();
    }
    showToast(items.length === 1 ? 'Piece added to your bag' : 'Full look added to your bag');
  }

  function open(): void {
    if (currentView === 'confirmation' && readEntries().length > 0) {
      currentView = 'bag';
    }
    renderDialog();
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  function openCheckout(): void {
    currentView = readEntries().length > 0 ? 'checkout' : 'bag';
    renderDialog();
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  openBtn?.addEventListener('click', open);
  closeBtn?.addEventListener('click', () => {
    dialog?.close();
    if (currentView === 'confirmation') {
      currentView = 'bag';
    }
  });

  dialog?.addEventListener('click', (e) => {
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!inside) {
      dialog.close();
      if (currentView === 'confirmation') {
        currentView = 'bag';
      }
    }
  });

  updateCounters(readEntries());

  return {
    add,
    count: () => countBagItems(readEntries()),
    open,
    openCheckout,
    refresh: () => {
      catalog = null;
      if (dialog?.open) renderDialog();
    },
  };
}
