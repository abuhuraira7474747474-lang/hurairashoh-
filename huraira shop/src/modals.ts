import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { ASSET_BASE, PRODUCT_MAP, PRODUCTS } from './catalog';
import {
  auth,
  db,
  getFriendlyFirestoreError,
  OWNER_EMAIL,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  BD_DIVISIONS,
  computeOwnerKpis,
  DEFAULT_STORE_SETTINGS,
  formatBdt,
  isValidOrderCode,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STEPS,
  type OrderRecord,
  type OrderStatusValue,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type PaymentStatus,
  type StoreSettingsData,
} from './shop-logic';
import {
  applyProductOverrides,
  deleteOrderByCode,
  deleteProductFromDb,
  type FirestoreProductRecord,
  listAllOrders,
  listMyOrders,
  listProductsFromDb,
  saveProductToDb,
  saveStoreSettings,
  seedCatalogProducts,
  trackOrderByCode,
  updateOrderStatus,
} from './store-service';

export interface StoreModalsAPI {
  openTrack(prefillCode?: string): void;
  openMyOrders(): void;
  openOwner(): void;
  getCurrentUser(): User | null;
}

export interface StoreModalsOptions {
  getSettings: () => StoreSettingsData;
  onSettingsUpdated: (settings: StoreSettingsData) => void;
  onProductsUpdated: (products: FirestoreProductRecord[]) => void;
}

type OwnerTab = 'overview' | 'orders' | 'products' | 'settings';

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

function formatDateTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString('en-BD', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function bindBackdropClose(dialog: HTMLDialogElement | null): void {
  if (!dialog) return;
  dialog.addEventListener('click', (e) => {
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!inside) dialog.close();
  });
}

function statusClass(status: OrderStatusValue): string {
  return `hs-status hs-status-${status}`;
}

export function initStoreModals(options: StoreModalsOptions): StoreModalsAPI {
  let currentUser: User | null = auth.currentUser;
  let isOwnerAuthorized = false;
  let ownerCheckDoneForUid: string | null = null;

  // Dialog references
  const trackDialog = document.getElementById('track-dialog') as HTMLDialogElement | null;
  const trackBody = document.getElementById('track-body');
  const myOrdersDialog = document.getElementById('my-orders-dialog') as HTMLDialogElement | null;
  const myOrdersBody = document.getElementById('my-orders-body');
  const ownerDialog = document.getElementById('owner-dialog') as HTMLDialogElement | null;
  const ownerBody = document.getElementById('owner-body');
  const printRoot = document.getElementById('print-invoice');

  document.getElementById('close-track')?.addEventListener('click', () => trackDialog?.close());
  document.getElementById('close-my-orders')?.addEventListener('click', () => myOrdersDialog?.close());
  document.getElementById('close-owner')?.addEventListener('click', () => ownerDialog?.close());

  bindBackdropClose(trackDialog);
  bindBackdropClose(myOrdersDialog);
  bindBackdropClose(ownerDialog);

  // Owner panel state
  let activeTab: OwnerTab = 'overview';
  let ownerOrders: OrderRecord[] = [];
  let ownerProducts: FirestoreProductRecord[] = [];
  let ownerLoaded = false;
  let ownerLoading = false;
  let ownerBanner: { kind: 'info' | 'error'; text: string } | null = null;
  let orderSearch = '';
  let orderStatusFilter: 'all' | OrderStatusValue = 'all';

  async function checkOwnerAccess(user: User | null): Promise<boolean> {
    if (!user || !user.emailVerified) {
      isOwnerAuthorized = false;
      ownerCheckDoneForUid = null;
      return false;
    }
    if (user.email === OWNER_EMAIL) {
      isOwnerAuthorized = true;
      ownerCheckDoneForUid = user.uid;
      return true;
    }
    if (ownerCheckDoneForUid === user.uid) {
      return isOwnerAuthorized;
    }
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      isOwnerAuthorized = adminSnap.exists();
      ownerCheckDoneForUid = user.uid;
      return isOwnerAuthorized;
    } catch {
      isOwnerAuthorized = false;
      ownerCheckDoneForUid = user.uid;
      return false;
    }
  }

  // ---------- Track Order Dialog ----------
  function renderTrackDialog(prefillCode = ''): void {
    if (!trackBody) return;
    trackBody.innerHTML = '';

    trackBody.appendChild(
      el('p', 'bag-note', 'Enter your Huraira Shop Order ID (e.g. HS-2026-1234AB) to check live status.'),
    );

    const form = document.createElement('form');
    form.className = 'hs-inline-search';
    const input = document.createElement('input');
    input.type = 'text';
    input.id = 'track-code-input';
    input.placeholder = 'HS-2026-XXXXAB';
    input.value = prefillCode;
    input.autocomplete = 'off';
    const btn = el('button', 'hs-btn hs-btn-primary hs-btn-sm', 'Track');
    btn.type = 'submit';
    form.appendChild(input);
    form.appendChild(btn);
    trackBody.appendChild(form);

    const resultBox = el('div', 'hs-track-result');
    trackBody.appendChild(resultBox);

    const runLookup = async (rawCode: string) => {
      resultBox.innerHTML = '';
      const code = rawCode.trim().toUpperCase();
      if (!isValidOrderCode(code)) {
        resultBox.appendChild(
          el('div', 'hs-form-error', 'Please enter a valid Order ID (letters, numbers, and hyphens).'),
        );
        return;
      }

      resultBox.appendChild(el('p', 'bag-note', 'Checking order status…'));
      btn.disabled = true;

      try {
        const found = await trackOrderByCode(code);
        resultBox.innerHTML = '';
        if (!found) {
          resultBox.appendChild(
            el('div', 'hs-empty-state', `No order found for ${code}. Double-check your Order ID.`),
          );
          return;
        }

        const header = el('div', 'hs-track-header');
        const idWrap = el('div');
        idWrap.appendChild(el('span', 'hs-label', 'Order ID'));
        idWrap.appendChild(el('strong', 'tabular-num hs-track-code', found.orderCode));
        header.appendChild(idWrap);
        header.appendChild(el('span', statusClass(found.status), ORDER_STATUS_LABELS[found.status]));
        resultBox.appendChild(header);

        if (found.status === 'cancelled') {
          resultBox.appendChild(
            el('div', 'hs-form-error', 'This order has been cancelled. Contact Huraira Shop support for assistance.'),
          );
        } else {
          const currentIdx = ORDER_STATUS_STEPS.indexOf(found.status);
          const stepsWrap = el('ol', 'hs-steps');
          ORDER_STATUS_STEPS.forEach((step, idx) => {
            const li = el('li', idx <= currentIdx ? 'hs-step is-done' : 'hs-step');
            li.appendChild(el('span', 'hs-step-num', String(idx + 1)));
            li.appendChild(el('span', 'hs-step-label', ORDER_STATUS_LABELS[step]));
            stepsWrap.appendChild(li);
          });
          resultBox.appendChild(stepsWrap);
        }

        const dl = el('dl', 'hs-dl');
        const add = (k: string, v: string) => {
          dl.appendChild(el('dt', undefined, k));
          dl.appendChild(el('dd', undefined, v));
        };
        add('Division', `${found.division}, Bangladesh`);
        add('Items', String(found.itemCount));
        add('Payment', `${PAYMENT_METHOD_LABELS[found.paymentMethod]} · ${found.paymentStatus === 'verified' ? 'Verified' : 'Unpaid'}`);
        add('Subtotal', formatBdt(found.subtotal));
        add('Delivery', formatBdt(found.deliveryFee));
        add('Total', formatBdt(found.total));
        add('Updated', formatDateTime(found.updatedAtMs));
        resultBox.appendChild(dl);
      } catch (err) {
        resultBox.innerHTML = '';
        resultBox.appendChild(el('div', 'hs-form-error', getFriendlyFirestoreError(err)));
      } finally {
        btn.disabled = false;
      }
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void runLookup(input.value);
    });

    if (prefillCode.trim()) {
      void runLookup(prefillCode);
    }
  }

  // ---------- My Orders Dialog ----------
  async function renderMyOrdersDialog(): Promise<void> {
    if (!myOrdersBody) return;
    myOrdersBody.innerHTML = '';

    if (!currentUser) {
      myOrdersBody.appendChild(
        el('p', 'bag-note', 'Sign in with Google to view orders placed while signed in to your account.'),
      );
      const signInBtn = el('button', 'hs-btn hs-btn-primary', 'Sign in with Google');
      signInBtn.type = 'button';
      signInBtn.addEventListener('click', async () => {
        try {
          await signInWithGoogle();
        } catch (err) {
          myOrdersBody.appendChild(el('div', 'hs-form-error', getFriendlyFirestoreError(err)));
        }
      });
      myOrdersBody.appendChild(signInBtn);
      myOrdersBody.appendChild(
        el('p', 'hs-field-hint', 'Placed a guest order? Use Track Order with your Order ID.'),
      );
      return;
    }

    const accountBar = el('div', 'hs-account-bar');
    accountBar.appendChild(el('span', 'hs-account-email', currentUser.email || 'Signed in'));
    const outBtn = el('button', 'hs-link-btn', 'Sign out');
    outBtn.type = 'button';
    outBtn.addEventListener('click', () => {
      void signOutUser();
    });
    accountBar.appendChild(outBtn);
    myOrdersBody.appendChild(accountBar);

    const listWrap = el('div', 'hs-orders-list');
    listWrap.appendChild(el('p', 'bag-note', 'Loading your orders…'));
    myOrdersBody.appendChild(listWrap);

    try {
      const orders = await listMyOrders();
      listWrap.innerHTML = '';
      if (orders.length === 0) {
        listWrap.appendChild(
          el('div', 'hs-empty-state', 'No orders linked to this account yet.'),
        );
        return;
      }

      for (const order of orders) {
        const card = el('div', 'hs-order-mini-card');
        const top = el('div', 'hs-order-mini-top');
        top.appendChild(el('strong', 'tabular-num', order.orderCode));
        top.appendChild(el('span', statusClass(order.status), ORDER_STATUS_LABELS[order.status]));
        card.appendChild(top);

        card.appendChild(
          el(
            'p',
            'hs-order-mini-meta',
            `${formatDateTime(order.createdAtMs)} · ${order.division}, BD · ${PAYMENT_METHOD_LABELS[order.paymentMethod]} · ${formatBdt(order.total)}`,
          ),
        );

        const trackBtn = el('button', 'hs-link-btn', 'View tracking status →');
        trackBtn.type = 'button';
        trackBtn.addEventListener('click', () => {
          myOrdersDialog?.close();
          openTrack(order.orderCode);
        });
        card.appendChild(trackBtn);
        listWrap.appendChild(card);
      }
    } catch (err) {
      listWrap.innerHTML = '';
      listWrap.appendChild(el('div', 'hs-form-error', getFriendlyFirestoreError(err)));
    }
  }

  // ---------- Printable Invoice ----------
  function printOrderInvoice(order: OrderRecord): void {
    if (!printRoot) return;
    const settings = options.getSettings();
    printRoot.innerHTML = '';

    const sheet = el('div', 'hs-invoice');
    const head = el('div', 'hs-invoice-head');
    const brand = el('div');
    brand.appendChild(el('h1', undefined, settings.storeName));
    brand.appendChild(el('p', undefined, `${settings.address}`));
    brand.appendChild(el('p', undefined, `Phone: ${settings.phone}`));
    head.appendChild(brand);

    const meta = el('div', 'hs-invoice-meta');
    meta.appendChild(el('h2', undefined, 'INVOICE'));
    meta.appendChild(el('p', 'tabular-num', `Order ID: ${order.orderCode}`));
    meta.appendChild(el('p', undefined, `Date: ${formatDateTime(order.createdAtMs)}`));
    meta.appendChild(el('p', undefined, `Status: ${ORDER_STATUS_LABELS[order.status]}`));
    head.appendChild(meta);
    sheet.appendChild(head);

    const ship = el('div', 'hs-invoice-ship');
    ship.appendChild(el('strong', undefined, 'Deliver To:'));
    ship.appendChild(el('p', undefined, order.customerName));
    ship.appendChild(el('p', undefined, order.phone));
    ship.appendChild(
      el('p', undefined, `${order.address}, ${order.district}, ${order.division}, Bangladesh`),
    );
    ship.appendChild(
      el(
        'p',
        undefined,
        `Payment: ${PAYMENT_METHOD_LABELS[order.paymentMethod]} (${order.paymentStatus})${order.trxId ? ` · TrxID: ${order.trxId}` : ''}`,
      ),
    );
    sheet.appendChild(ship);

    const table = document.createElement('table');
    table.className = 'hs-invoice-table';
    const thead = document.createElement('thead');
    const hrow = document.createElement('tr');
    ['Item', 'Size', 'Qty', 'Price', 'Amount'].forEach((h) => hrow.appendChild(el('th', undefined, h)));
    thead.appendChild(hrow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const it of order.items) {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', undefined, it.name));
      tr.appendChild(el('td', undefined, it.size));
      tr.appendChild(el('td', 'tabular-num', String(it.quantity)));
      tr.appendChild(el('td', 'tabular-num', formatBdt(it.price)));
      tr.appendChild(el('td', 'tabular-num', formatBdt(it.price * it.quantity)));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    sheet.appendChild(table);

    const totals = el('div', 'hs-invoice-totals');
    totals.appendChild(el('p', 'tabular-num', `Subtotal: ${formatBdt(order.subtotal)}`));
    totals.appendChild(el('p', 'tabular-num', `Delivery Fee: ${formatBdt(order.deliveryFee)}`));
    totals.appendChild(el('strong', 'tabular-num', `Total: ${formatBdt(order.total)}`));
    sheet.appendChild(totals);

    if (order.note) {
      sheet.appendChild(el('p', 'hs-invoice-note', `Note: ${order.note}`));
    }
    sheet.appendChild(el('p', 'hs-invoice-foot', 'Thank you for shopping with Huraira Shop · Bangladesh.'));

    printRoot.appendChild(sheet);
    document.body.classList.add('is-printing-invoice');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('is-printing-invoice');
    }, 500);
  }

  // ---------- Owner Data Loading ----------
  async function loadOwnerData(): Promise<void> {
    if (ownerLoading) return;
    ownerLoading = true;
    ownerBanner = null;
    renderOwnerDialog();
    try {
      const [orders, products] = await Promise.all([listAllOrders(), listProductsFromDb()]);
      ownerOrders = orders;
      ownerProducts = products;
      ownerLoaded = true;
      if (products.length > 0) {
        applyProductOverrides(PRODUCTS, products);
        options.onProductsUpdated(products);
      }
    } catch (err) {
      ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
    } finally {
      ownerLoading = false;
      renderOwnerDialog();
    }
  }

  // ---------- Owner Panel Tabs ----------
  function renderOwnerOverview(container: HTMLElement): void {
    const kpis = computeOwnerKpis(ownerOrders);

    const grid = el('div', 'hs-kpi-grid');
    const makeKpi = (label: string, value: string, sub?: string) => {
      const card = el('div', 'hs-kpi-card');
      card.appendChild(el('span', 'hs-kpi-label', label));
      card.appendChild(el('strong', 'hs-kpi-val tabular-num', value));
      if (sub) card.appendChild(el('span', 'hs-kpi-sub', sub));
      return card;
    };
    grid.appendChild(makeKpi('Total Orders', String(kpis.totalOrders), 'Across Bangladesh'));
    grid.appendChild(
      makeKpi('Pending Orders', String(kpis.pendingOrders), `${kpis.confirmedOrPacking} in progress`),
    );
    grid.appendChild(
      makeKpi('Delivered Orders', String(kpis.deliveredOrders), `${kpis.cancelledOrders} cancelled`),
    );
    grid.appendChild(makeKpi('Revenue', formatBdt(kpis.revenueBdt), 'Excludes cancelled'));
    container.appendChild(grid);

    const split = el('div', 'hs-owner-split');

    // Payment breakdown
    const payCard = el('div', 'hs-panel-card');
    payCard.appendChild(el('h3', 'hs-panel-title', 'Payment Methods'));
    const payList = el('ul', 'hs-stat-list');
    (['cod', 'bkash', 'nagad', 'rocket'] as PaymentMethod[]).forEach((pm) => {
      const li = el('li');
      li.appendChild(el('span', undefined, PAYMENT_METHOD_LABELS[pm]));
      li.appendChild(el('strong', 'tabular-num', String(kpis.paymentBreakdown[pm] || 0)));
      payList.appendChild(li);
    });
    payCard.appendChild(payList);
    split.appendChild(payCard);

    // Division breakdown
    const divCard = el('div', 'hs-panel-card');
    divCard.appendChild(el('h3', 'hs-panel-title', 'Orders by Division'));
    const divList = el('ul', 'hs-stat-list');
    const divEntries = Object.entries(kpis.divisionBreakdown).sort((a, b) => b[1] - a[1]);
    if (divEntries.length === 0) {
      divList.appendChild(el('li', 'hs-muted', 'No orders yet'));
    } else {
      for (const [div, count] of divEntries) {
        const li = el('li');
        li.appendChild(el('span', undefined, div));
        li.appendChild(el('strong', 'tabular-num', String(count)));
        divList.appendChild(li);
      }
    }
    divCard.appendChild(divList);
    split.appendChild(divCard);
    container.appendChild(split);

    // Recent orders
    const recentCard = el('div', 'hs-panel-card');
    recentCard.appendChild(el('h3', 'hs-panel-title', 'Recent Orders'));
    if (ownerOrders.length === 0) {
      recentCard.appendChild(el('p', 'bag-note', 'No customer orders placed yet.'));
    } else {
      const tableWrap = el('div', 'hs-table-wrap');
      const table = document.createElement('table');
      table.className = 'hs-table';
      const thead = document.createElement('thead');
      const htr = document.createElement('tr');
      ['Order ID', 'Customer', 'Division', 'Payment', 'Total', 'Status'].forEach((h) =>
        htr.appendChild(el('th', undefined, h)),
      );
      thead.appendChild(htr);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      ownerOrders.slice(0, 5).forEach((o) => {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', 'tabular-num', o.orderCode));
        tr.appendChild(el('td', undefined, o.customerName));
        tr.appendChild(el('td', undefined, o.division));
        tr.appendChild(el('td', undefined, PAYMENT_METHOD_LABELS[o.paymentMethod]));
        tr.appendChild(el('td', 'tabular-num', formatBdt(o.total)));
        const stTd = document.createElement('td');
        stTd.appendChild(el('span', statusClass(o.status), ORDER_STATUS_LABELS[o.status]));
        tr.appendChild(stTd);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      recentCard.appendChild(tableWrap);
    }
    container.appendChild(recentCard);
  }

  function renderOwnerOrders(container: HTMLElement): void {
    const toolbar = el('div', 'hs-toolbar');
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.placeholder = 'Search by Order ID, name, or phone…';
    searchInput.value = orderSearch;

    const filterSel = document.createElement('select');
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All statuses';
    filterSel.appendChild(allOpt);
    (['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'] as OrderStatusValue[]).forEach(
      (st) => {
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = ORDER_STATUS_LABELS[st];
        if (st === orderStatusFilter) opt.selected = true;
        filterSel.appendChild(opt);
      },
    );

    const refreshBtn = el('button', 'hs-btn hs-btn-outline hs-btn-sm', 'Refresh');
    refreshBtn.type = 'button';
    refreshBtn.addEventListener('click', () => {
      void loadOwnerData();
    });

    toolbar.appendChild(searchInput);
    toolbar.appendChild(filterSel);
    toolbar.appendChild(refreshBtn);
    container.appendChild(toolbar);

    const listEl = el('div', 'hs-owner-orders-list');
    container.appendChild(listEl);

    const renderList = () => {
      listEl.innerHTML = '';
      const q = orderSearch.trim().toLowerCase();
      const filtered = ownerOrders.filter((o) => {
        if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
        if (!q) return true;
        return (
          o.orderCode.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q) ||
          o.division.toLowerCase().includes(q)
        );
      });

      if (filtered.length === 0) {
        listEl.appendChild(el('div', 'hs-empty-state', 'No matching orders found.'));
        return;
      }

      for (const order of filtered) {
        const card = el('div', 'hs-order-card');
        const head = el('div', 'hs-order-card-head');
        const headLeft = el('div');
        headLeft.appendChild(el('strong', 'tabular-num hs-order-card-code', order.orderCode));
        headLeft.appendChild(
          el('span', 'hs-order-card-date', formatDateTime(order.createdAtMs)),
        );
        head.appendChild(headLeft);

        const headRight = el('div', 'hs-order-card-badges');
        headRight.appendChild(el('span', statusClass(order.status), ORDER_STATUS_LABELS[order.status]));
        headRight.appendChild(el('strong', 'tabular-num', formatBdt(order.total)));
        head.appendChild(headRight);
        card.appendChild(head);

        const infoGrid = el('div', 'hs-order-card-grid');
        const cust = el('div');
        cust.appendChild(el('span', 'hs-label', 'Customer & Shipping'));
        cust.appendChild(el('p', undefined, `${order.customerName} · ${order.phone}`));
        cust.appendChild(
          el('p', 'hs-muted', `${order.address}, ${order.district}, ${order.division}, Bangladesh`),
        );
        if (order.note) cust.appendChild(el('p', 'hs-muted', `Note: ${order.note}`));
        infoGrid.appendChild(cust);

        const pay = el('div');
        pay.appendChild(el('span', 'hs-label', 'Payment'));
        pay.appendChild(
          el(
            'p',
            undefined,
            `${PAYMENT_METHOD_LABELS[order.paymentMethod]} (${order.paymentStatus === 'verified' ? 'Verified' : 'Unpaid'})`,
          ),
        );
        if (order.trxId) pay.appendChild(el('p', 'hs-muted tabular-num', `TrxID: ${order.trxId}`));
        pay.appendChild(
          el(
            'p',
            'hs-muted tabular-num',
            `Subtotal ${formatBdt(order.subtotal)} + Delivery ${formatBdt(order.deliveryFee)}`,
          ),
        );
        infoGrid.appendChild(pay);
        card.appendChild(infoGrid);

        const itemsList = el('div', 'hs-order-items-mini');
        for (const it of order.items) {
          itemsList.appendChild(
            el(
              'span',
              'hs-order-item-line tabular-num',
              `${it.name} (Size ${it.size}) × ${it.quantity} — ${formatBdt(it.price * it.quantity)}`,
            ),
          );
        }
        card.appendChild(itemsList);

        // Controls row
        const ctrl = el('div', 'hs-order-controls');
        const stSel = document.createElement('select');
        stSel.setAttribute('aria-label', `Order status for ${order.orderCode}`);
        (['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'] as OrderStatusValue[]).forEach(
          (st) => {
            const opt = document.createElement('option');
            opt.value = st;
            opt.textContent = ORDER_STATUS_LABELS[st];
            if (st === order.status) opt.selected = true;
            stSel.appendChild(opt);
          },
        );

        const psSel = document.createElement('select');
        psSel.setAttribute('aria-label', `Payment status for ${order.orderCode}`);
        (['unpaid', 'verified'] as PaymentStatus[]).forEach((ps) => {
          const opt = document.createElement('option');
          opt.value = ps;
          opt.textContent = ps === 'verified' ? 'Payment Verified' : 'Unpaid';
          if (ps === order.paymentStatus) opt.selected = true;
          psSel.appendChild(opt);
        });

        const saveBtn = el('button', 'hs-btn hs-btn-primary hs-btn-sm', 'Update');
        saveBtn.type = 'button';
        saveBtn.addEventListener('click', async () => {
          saveBtn.disabled = true;
          saveBtn.textContent = 'Saving…';
          try {
            const nextSt = stSel.value as OrderStatusValue;
            const nextPs = psSel.value as PaymentStatus;
            await updateOrderStatus(order.orderCode, nextSt, nextPs);
            order.status = nextSt;
            order.paymentStatus = nextPs;
            order.updatedAtMs = Date.now();
            ownerBanner = { kind: 'info', text: `Order ${order.orderCode} updated.` };
            renderOwnerDialog();
          } catch (err) {
            ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
            renderOwnerDialog();
          }
        });

        const printBtn = el('button', 'hs-btn hs-btn-outline hs-btn-sm', 'Print Invoice');
        printBtn.type = 'button';
        printBtn.addEventListener('click', () => printOrderInvoice(order));

        let confirmDelete = false;
        const delBtn = el('button', 'hs-btn hs-btn-danger hs-btn-sm', 'Delete');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          if (!confirmDelete) {
            confirmDelete = true;
            delBtn.textContent = 'Confirm delete?';
            window.setTimeout(() => {
              confirmDelete = false;
              delBtn.textContent = 'Delete';
            }, 3500);
            return;
          }
          delBtn.disabled = true;
          try {
            await deleteOrderByCode(order.orderCode);
            ownerOrders = ownerOrders.filter((x) => x.orderCode !== order.orderCode);
            ownerBanner = { kind: 'info', text: `Order ${order.orderCode} deleted.` };
            renderOwnerDialog();
          } catch (err) {
            ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
            renderOwnerDialog();
          }
        });

        ctrl.appendChild(stSel);
        ctrl.appendChild(psSel);
        ctrl.appendChild(saveBtn);
        ctrl.appendChild(printBtn);
        ctrl.appendChild(delBtn);
        card.appendChild(ctrl);
        listEl.appendChild(card);
      }
    };

    searchInput.addEventListener('input', () => {
      orderSearch = searchInput.value;
      renderList();
    });
    filterSel.addEventListener('change', () => {
      orderStatusFilter = filterSel.value as 'all' | OrderStatusValue;
      renderList();
    });
    renderList();
  }

  function renderOwnerProducts(container: HTMLElement): void {
    const topBar = el('div', 'hs-toolbar');
    const syncBtn = el(
      'button',
      'hs-btn hs-btn-primary hs-btn-sm',
      'Sync 8 Runway Products to Database',
    );
    syncBtn.type = 'button';
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      syncBtn.textContent = 'Syncing…';
      try {
        await seedCatalogProducts();
        ownerProducts = await listProductsFromDb();
        applyProductOverrides(PRODUCTS, ownerProducts);
        options.onProductsUpdated(ownerProducts);
        ownerBanner = { kind: 'info', text: 'Synced 8 runway products to Firestore.' };
        renderOwnerDialog();
      } catch (err) {
        ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
        renderOwnerDialog();
      }
    });
    topBar.appendChild(syncBtn);
    topBar.appendChild(
      el(
        'span',
        'hs-field-hint',
        `${ownerProducts.length} product record(s) stored in database.`,
      ),
    );
    container.appendChild(topBar);

    const grid = el('div', 'hs-products-grid');
    const recordsToShow: FirestoreProductRecord[] =
      ownerProducts.length > 0
        ? ownerProducts
        : PRODUCTS.map((p) => ({
            id: p.id,
            name: p.name,
            vendor: p.vendor,
            priceBdt: p.price,
            inStock: true,
            image: p.image,
            optionLegend: p.optionLegend,
            sizes: p.sizes,
            url: p.url,
          }));

    for (const prod of recordsToShow) {
      const card = el('div', 'hs-product-card');
      const head = el('div', 'hs-product-card-head');
      const img = document.createElement('img');
      img.src = prod.image || `${ASSET_BASE}/source-tshirt.webp`;
      img.alt = prod.name;
      img.width = 56;
      img.height = 56;
      head.appendChild(img);

      const meta = el('div');
      meta.appendChild(el('strong', undefined, prod.name));
      meta.appendChild(el('span', 'hs-field-hint', `ID: ${prod.id}`));
      head.appendChild(meta);
      card.appendChild(head);

      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.value = prod.name;
      nameIn.placeholder = 'Product name';

      const vendorIn = document.createElement('input');
      vendorIn.type = 'text';
      vendorIn.value = prod.vendor;
      vendorIn.placeholder = 'Category / Vendor';

      const priceIn = document.createElement('input');
      priceIn.type = 'number';
      priceIn.min = '0';
      priceIn.step = '50';
      priceIn.value = String(prod.priceBdt);

      const stockLabel = el('label', 'hs-check-row');
      const stockIn = document.createElement('input');
      stockIn.type = 'checkbox';
      stockIn.checked = prod.inStock;
      stockLabel.appendChild(stockIn);
      stockLabel.appendChild(el('span', undefined, 'In stock'));

      const fName = el('label', 'hs-field');
      fName.appendChild(el('span', 'hs-label', 'Name'));
      fName.appendChild(nameIn);
      const fVendor = el('label', 'hs-field');
      fVendor.appendChild(el('span', 'hs-label', 'Label / Vendor'));
      fVendor.appendChild(vendorIn);
      const fPrice = el('label', 'hs-field');
      fPrice.appendChild(el('span', 'hs-label', 'Price (BDT ৳)'));
      fPrice.appendChild(priceIn);

      card.appendChild(fName);
      card.appendChild(fVendor);
      card.appendChild(fPrice);
      card.appendChild(stockLabel);

      const btnRow = el('div', 'hs-btn-row');
      const saveBtn = el('button', 'hs-btn hs-btn-primary hs-btn-sm', 'Save');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
        const updated: FirestoreProductRecord = {
          ...prod,
          name: nameIn.value.trim() || prod.name,
          vendor: vendorIn.value.trim() || prod.vendor,
          priceBdt: Math.max(0, Math.round(Number(priceIn.value) || 0)),
          inStock: stockIn.checked,
        };
        try {
          await saveProductToDb(updated);
          ownerProducts = await listProductsFromDb();
          applyProductOverrides(PRODUCTS, ownerProducts);
          options.onProductsUpdated(ownerProducts);
          ownerBanner = { kind: 'info', text: `Saved ${updated.name}.` };
          renderOwnerDialog();
        } catch (err) {
          ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
          renderOwnerDialog();
        }
      });
      btnRow.appendChild(saveBtn);

      if (ownerProducts.some((x) => x.id === prod.id) && !PRODUCT_MAP[prod.id]) {
        let confirmDel = false;
        const delBtn = el('button', 'hs-btn hs-btn-danger hs-btn-sm', 'Delete');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          if (!confirmDel) {
            confirmDel = true;
            delBtn.textContent = 'Confirm?';
            return;
          }
          try {
            await deleteProductFromDb(prod.id);
            ownerProducts = ownerProducts.filter((x) => x.id !== prod.id);
            ownerBanner = { kind: 'info', text: `Deleted ${prod.name}.` };
            renderOwnerDialog();
          } catch (err) {
            ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
            renderOwnerDialog();
          }
        });
        btnRow.appendChild(delBtn);
      }
      card.appendChild(btnRow);
      grid.appendChild(card);
    }
    container.appendChild(grid);

    // Add new custom product form
    const addBox = el('form', 'hs-panel-card hs-form');
    addBox.appendChild(el('h3', 'hs-panel-title', 'Add New Product to Database'));
    const r = el('div', 'hs-form-grid');
    const idIn = document.createElement('input');
    idIn.placeholder = 'e.g. dhaka-linen-shirt';
    const nIn = document.createElement('input');
    nIn.placeholder = 'Product name';
    const pIn = document.createElement('input');
    pIn.type = 'number';
    pIn.placeholder = 'Price in BDT (e.g. 2500)';
    const imgIn = document.createElement('input');
    imgIn.placeholder = 'https://... image URL';
    imgIn.value = `${ASSET_BASE}/source-tshirt.webp`;

    const mk = (l: string, i: HTMLInputElement) => {
      const f = el('label', 'hs-field');
      f.appendChild(el('span', 'hs-label', l));
      f.appendChild(i);
      return f;
    };
    r.appendChild(mk('Product ID (slug)', idIn));
    r.appendChild(mk('Name', nIn));
    r.appendChild(mk('Price (BDT ৳)', pIn));
    r.appendChild(mk('Image URL', imgIn));
    addBox.appendChild(r);

    const addBtn = el('button', 'hs-btn hs-btn-outline hs-btn-sm', 'Add Product');
    addBtn.type = 'submit';
    addBox.appendChild(addBtn);

    addBox.addEventListener('submit', async (e) => {
      e.preventDefault();
      const slug = idIn.value.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
      if (!slug || !nIn.value.trim()) {
        ownerBanner = { kind: 'error', text: 'Enter a product ID and name.' };
        renderOwnerDialog();
        return;
      }
      addBtn.disabled = true;
      try {
        await saveProductToDb({
          id: slug,
          name: nIn.value.trim(),
          vendor: 'Apparel',
          priceBdt: Math.max(0, Math.round(Number(pIn.value) || 0)),
          inStock: true,
          image: imgIn.value.trim() || `${ASSET_BASE}/source-tshirt.webp`,
          optionLegend: 'Size',
          sizes: ['S', 'M', 'L', 'XL'],
        });
        ownerProducts = await listProductsFromDb();
        ownerBanner = { kind: 'info', text: `Added ${nIn.value.trim()}.` };
        renderOwnerDialog();
      } catch (err) {
        ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
        renderOwnerDialog();
      } finally {
        addBtn.disabled = false;
      }
    });
    container.appendChild(addBox);
  }

  function renderOwnerSettings(container: HTMLElement): void {
    const cur = options.getSettings();
    const form = document.createElement('form');
    form.className = 'hs-panel-card hs-form';
    form.appendChild(el('h3', 'hs-panel-title', 'Store Information & Bangladesh Delivery'));

    const mk = (label: string, value: string, type = 'text') => {
      const f = el('label', 'hs-field');
      f.appendChild(el('span', 'hs-label', label));
      const inp = document.createElement('input');
      inp.type = type;
      inp.value = value;
      f.appendChild(inp);
      return { f, inp };
    };

    const g1 = el('div', 'hs-form-grid');
    const nameF = mk('Store Name', cur.storeName);
    const phoneF = mk('Contact Phone', cur.phone);
    g1.appendChild(nameF.f);
    g1.appendChild(phoneF.f);
    form.appendChild(g1);

    const g2 = el('div', 'hs-form-grid');
    const cityF = mk('City', cur.city);
    const countryF = mk('Country', cur.country || 'Bangladesh');
    g2.appendChild(cityF.f);
    g2.appendChild(countryF.f);
    form.appendChild(g2);

    const addrF = mk('Store Address (Dhaka, Bangladesh)', cur.address);
    form.appendChild(addrF.f);

    const g3 = el('div', 'hs-form-grid');
    const insideF = mk('Inside Dhaka Delivery Fee (৳)', String(cur.insideDhakaFee), 'number');
    const outsideF = mk('Outside Dhaka Delivery Fee (৳)', String(cur.outsideDhakaFee), 'number');
    g3.appendChild(insideF.f);
    g3.appendChild(outsideF.f);
    form.appendChild(g3);

    const g4 = el('div', 'hs-form-grid');
    const bkashF = mk('bKash Merchant / Personal Number', cur.bkashNumber);
    const nagadF = mk('Nagad Number', cur.nagadNumber);
    const rocketF = mk('Rocket Number', cur.rocketNumber);
    g4.appendChild(bkashF.f);
    g4.appendChild(nagadF.f);
    g4.appendChild(rocketF.f);
    form.appendChild(g4);

    const noticeF = mk('Footer Store Notice', cur.notice);
    form.appendChild(noticeF.f);

    const saveBtn = el('button', 'hs-btn hs-btn-primary', 'Save Store Settings');
    saveBtn.type = 'submit';
    form.appendChild(saveBtn);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      const next: StoreSettingsData = {
        storeName: nameF.inp.value.trim() || DEFAULT_STORE_SETTINGS.storeName,
        country: countryF.inp.value.trim() || 'Bangladesh',
        city: cityF.inp.value.trim() || 'Dhaka',
        address: addrF.inp.value.trim() || DEFAULT_STORE_SETTINGS.address,
        phone: phoneF.inp.value.trim() || DEFAULT_STORE_SETTINGS.phone,
        insideDhakaFee: Math.max(0, Math.round(Number(insideF.inp.value) || 0)),
        outsideDhakaFee: Math.max(0, Math.round(Number(outsideF.inp.value) || 0)),
        bkashNumber: bkashF.inp.value.trim(),
        nagadNumber: nagadF.inp.value.trim(),
        rocketNumber: rocketF.inp.value.trim(),
        notice: noticeF.inp.value.trim() || DEFAULT_STORE_SETTINGS.notice,
      };
      try {
        await saveStoreSettings(next);
        options.onSettingsUpdated(next);
        ownerBanner = { kind: 'info', text: 'Store settings saved and applied live.' };
        renderOwnerDialog();
      } catch (err) {
        ownerBanner = { kind: 'error', text: getFriendlyFirestoreError(err) };
        renderOwnerDialog();
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Store Settings';
      }
    });

    container.appendChild(form);
  }

  function renderOwnerDialog(): void {
    if (!ownerBody) return;
    ownerBody.innerHTML = '';

    if (!currentUser) {
      const gate = el('div', 'hs-auth-gate');
      gate.appendChild(el('h3', undefined, 'Owner Sign In Required'));
      gate.appendChild(
        el(
          'p',
          'bag-note',
          'Sign in with the authorized Huraira Shop owner Google account to manage customer orders, products, and store settings.',
        ),
      );
      const signInBtn = el('button', 'hs-btn hs-btn-primary', 'Sign in with Google');
      signInBtn.type = 'button';
      signInBtn.addEventListener('click', async () => {
        try {
          await signInWithGoogle();
        } catch (err) {
          gate.appendChild(el('div', 'hs-form-error', getFriendlyFirestoreError(err)));
        }
      });
      gate.appendChild(signInBtn);
      ownerBody.appendChild(gate);
      return;
    }

    if (!isOwnerAuthorized) {
      const gate = el('div', 'hs-auth-gate');
      gate.appendChild(el('h3', undefined, 'Access Restricted'));
      gate.appendChild(
        el(
          'p',
          'bag-note',
          `Signed in as ${currentUser.email || 'unknown account'}. This account does not have owner permissions for Huraira Shop.`,
        ),
      );
      const outBtn = el('button', 'hs-btn hs-btn-outline', 'Sign out & switch account');
      outBtn.type = 'button';
      outBtn.addEventListener('click', () => {
        void signOutUser();
      });
      gate.appendChild(outBtn);
      ownerBody.appendChild(gate);
      return;
    }

    // Header bar with account info
    const bar = el('div', 'hs-account-bar');
    bar.appendChild(el('span', 'hs-account-email', `Owner: ${currentUser.email || ''}`));
    const barActions = el('div', 'hs-btn-row');
    const reloadBtn = el('button', 'hs-link-btn', 'Reload data');
    reloadBtn.type = 'button';
    reloadBtn.addEventListener('click', () => void loadOwnerData());
    const signOutBtn = el('button', 'hs-link-btn', 'Sign out');
    signOutBtn.type = 'button';
    signOutBtn.addEventListener('click', () => void signOutUser());
    barActions.appendChild(reloadBtn);
    barActions.appendChild(signOutBtn);
    bar.appendChild(barActions);
    ownerBody.appendChild(bar);

    // Tabs
    const tabs = el('div', 'hs-tabs');
    const tabDefs: Array<{ id: OwnerTab; label: string }> = [
      { id: 'overview', label: 'Overview' },
      { id: 'orders', label: `Orders (${ownerOrders.length})` },
      { id: 'products', label: 'Products' },
      { id: 'settings', label: 'Settings' },
    ];
    for (const td of tabDefs) {
      const b = el('button', td.id === activeTab ? 'hs-tab is-active' : 'hs-tab', td.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        activeTab = td.id;
        ownerBanner = null;
        renderOwnerDialog();
      });
      tabs.appendChild(b);
    }
    ownerBody.appendChild(tabs);

    if (ownerBanner) {
      ownerBody.appendChild(
        el(
          'div',
          ownerBanner.kind === 'error' ? 'hs-form-error' : 'hs-form-info',
          ownerBanner.text,
        ),
      );
    }

    if (ownerLoading && !ownerLoaded) {
      ownerBody.appendChild(el('p', 'bag-note', 'Loading Huraira Shop data…'));
      return;
    }

    const panel = el('div', 'hs-owner-panel-content');
    if (activeTab === 'overview') renderOwnerOverview(panel);
    else if (activeTab === 'orders') renderOwnerOrders(panel);
    else if (activeTab === 'products') renderOwnerProducts(panel);
    else renderOwnerSettings(panel);
    ownerBody.appendChild(panel);
  }

  // ---------- Auth State Listener ----------
  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    await checkOwnerAccess(user);
    if (myOrdersDialog?.open) {
      void renderMyOrdersDialog();
    }
    if (ownerDialog?.open) {
      if (isOwnerAuthorized && !ownerLoaded && !ownerLoading) {
        void loadOwnerData();
      } else {
        renderOwnerDialog();
      }
    }
  });

  function openTrack(prefillCode = ''): void {
    renderTrackDialog(prefillCode);
    if (trackDialog && !trackDialog.open) {
      trackDialog.showModal();
    }
  }

  function openMyOrders(): void {
    if (myOrdersDialog && !myOrdersDialog.open) {
      myOrdersDialog.showModal();
    }
    void renderMyOrdersDialog();
  }

  function openOwner(): void {
    if (ownerDialog && !ownerDialog.open) {
      ownerDialog.showModal();
    }
    void checkOwnerAccess(currentUser).then((ok) => {
      if (ok && !ownerLoaded && !ownerLoading) {
        void loadOwnerData();
      } else {
        renderOwnerDialog();
      }
    });
  }

  // Quick check to keep TS happy if BD_DIVISIONS used elsewhere
  void BD_DIVISIONS;

  return {
    openTrack,
    openMyOrders,
    openOwner,
    getCurrentUser: () => currentUser,
  };
}
