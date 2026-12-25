# Huraira Shop — Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Default Deny**: All unmatched paths deny read and write access (`allow read, write: if false;`).
2. **Owner/Admin Identity**: Only a verified Google user whose email equals `abuhuraira7474747474@gmail.com` (`request.auth.token.email_verified == true`) OR whose UID exists in `/admins/{uid}` is recognized as `isAdmin()`.
3. **PII Isolation**: Customer PII (`customerName`, `phone`, `address`, `trxId`, `note`) lives strictly in `/orders/{orderId}`. Reading or listing `/orders` is restricted to `isAdmin()` or the verified signed-in customer whose `customerUid == request.auth.uid`.
4. **Public Tracking Without Scraping**: `/orderStatus/{orderId}` contains zero PII (`orderCode`, `status`, `paymentMethod`, `paymentStatus`, `division`, `itemCount`, `subtotal`, `deliveryFee`, `total`, `createdAt`, `updatedAt`). It permits `get` by exact Order ID only (`allow list: if isAdmin()`).
5. **Atomic Order Placement**: Creating `/orders/{orderId}` requires `existsAfter(/databases/$(database)/documents/orderStatus/$(orderId))` with matching `orderCode`, `status == 'pending'`, `paymentStatus == 'unpaid'`, and `total` so the customer order and public tracking record stay in sync.
6. **Temporal & Immutable Integrity**: `createdAt` and `updatedAt` must equal `request.time`. `orderCode`, `customerUid`, and `createdAt` are immutable on update.
7. **Terminal State Lock**: Non-admin users can never transition orders out of `delivered` or `cancelled`, and in fact only admins can update or delete orders.
8. **Strict Key & Type Validation**: Every `create` and `update` uses a dedicated `isValid*` helper enforcing `hasAll`, `hasOnly`, string `.size()`, numeric bounds, array bounds (`1..20` items), and valid Bangladesh phone regex (`^(\+?88)?01[3-9][0-9]{8}$`).

## 2. The "Dirty Dozen" Payloads (Must All Return `PERMISSION_DENIED`)
1. **Ghost Field Injection on Order Create**: Valid order payload + `{ "isAdmin": true }` → denied by `hasOnly`.
2. **Pre-confirmed Order Status Spoof**: Creating order with `{ "status": "delivered", "paymentStatus": "verified" }` → denied by initial state gate.
3. **Invalid Bangladesh Phone Number**: Creating order with `{ "phone": "12345" }` → denied by phone regex.
4. **Poisoned Document ID**: Creating `/orders/invalid$id!with*spaces` or 200-char ID → denied by `isValidId`.
5. **Forged Client Timestamp**: Creating order with `{ "createdAt": "2020-01-01T00:00:00Z" }` → denied by `incoming().createdAt == request.time`.
6. **Negative Price / Zero Total**: Creating order with `{ "subtotal": -500, "total": -420 }` → denied by numeric bounds.
7. **Oversized Items Array**: Creating order with 25 items → denied by `items.size() <= 20`.
8. **Blanket Order List Scraping**: Unauthenticated or customer querying `collection('orders')` without matching `customerUid` → denied by `allow list`.
9. **Public Tracking List Scraping**: Guest calling `getDocs(collection('orderStatus'))` → denied by `allow list: if isAdmin()`.
10. **Customer Self-Upgrade to Admin**: Writing `/admins/{myUid}` as a regular user → denied by `allow write: if false`.
11. **Unverified Admin Email Spoof**: User with `email == 'abuhuraira7474747474@gmail.com'` and `email_verified == false` → denied by `request.auth.token.email_verified == true`.
12. **Unauthorized Product Price Tampering**: Non-admin updating `/products/tshirt` with `{ "priceBdt": 1 }` → denied by `isAdmin()`.
