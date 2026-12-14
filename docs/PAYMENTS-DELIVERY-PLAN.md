# Payments, delivery, collection and business accounts: the plan

Decided 2026-12-13, after the client meeting: **PayFast is the only payment provider** (Yoco and a separate Payflex integration are dropped; Payflex and MoreTyme are still offered as methods inside PayFast). **The Courier Guy** delivers. Shoppers can also **collect from a store they choose**. **Business customers buy on account** and pay later.

Research done 2026-12-13 from PayFast's developer docs and official PHP SDK, and from The Courier Guy's own WooCommerce plugin. Anything marked *unverified* must be checked in a sandbox before we rely on it.

---

## 1. PayFast

### How it works (verified from PayFast's docs)
- **Hosted checkout, not Onsite.** We post a signed form to `https://www.payfast.co.za/eng/process` (sandbox: `https://sandbox.payfast.co.za/eng/process`), and the shopper pays on PayFast's page. PayFast still labels Onsite (the modal on our page) as beta, so we don't use it. Card data never touches our servers, so PCI scope stays at SAQ A.
- **Form fields we send:** `merchant_id`, `merchant_key`, `return_url`, `cancel_url`, `notify_url`, `name_first`, `name_last`, `email_address`, `m_payment_id` (our order id), `amount` (rands, two decimals), `item_name` (the order number), and optionally `payment_method` to send the shopper straight to one method.
- **Checkout signature:** MD5 of the non-blank fields **in PayFast's documented field order, not alphabetical**, URL-encoded with uppercase escapes and spaces as `+`, with `&passphrase=…` appended. The API uses a different, alphabetical signature. Mixing the two up is PayFast's most common integration failure.
- **The notification (ITN)** is posted to `notify_url` before the shopper returns. If we don't answer `200`, PayFast retries immediately, again after 10 minutes, and then at growing intervals. Fields include `m_payment_id`, `pf_payment_id`, `payment_status` (`COMPLETE` / `CANCELLED`), `amount_gross`, `amount_fee`, `amount_net`, `merchant_id` and `signature`. The sandbox sends each ITN only once.
- **PayFast's four checks:** the signature, a valid PayFast source, the amount matching `amount_gross`, and a server-to-server POST of the same data to `/eng/query/validate`, which answers `VALID`.
- **Source addresses** from the docs: `197.97.145.144/28`, `41.74.179.192/27`, `102.216.36.0/28`, `102.216.36.128/28` and, for the sandbox, `144.126.193.139`. Ports 80, 8080, 8081 and 443.
- **Refunds** go through the API: `POST https://api.payfast.co.za/refunds/{pf_payment_id}` with headers `merchant-id`, `version: v1`, `timestamp` and `signature` (alphabetical MD5 with the passphrase). Full and partial refunds are both supported. **Refunds don't work in the sandbox**, so we test them live with small amounts (PayFast's minimum is R5, and fees on test payments aren't refunded).
- **Payment method codes:** `ef` EFT, `cc` credit card, `dc` debit card, `mp` Scan to Pay, `mc` Mobicred, `sc` SCode, `ss` SnapScan, `zp` Zapper, `mt` MoreTyme, `rc` store card, `mu` Mukuru, `ap` Apple Pay, `sp` Samsung Pay, `cp` Capitec Pay, `ab` Absa Pay, `gp` Google Pay, `nd` Nedbank Direct EFT, `pf` Payflex. Which ones the shopper sees depends on what the client enables on their merchant account.

### How we build it securely
PayFast's signature is MD5, which is weak on its own. **We never treat a valid signature as proof of payment.** An order becomes paid only when every check below passes, in this order. Any failure stops processing and is logged.

1. **Read the raw body once** and verify the signature over the fields exactly as posted, with a constant-time comparison. Don't re-sort or re-encode them.
2. **Source IP:** take it from a header only our infrastructure sets (`x-real-ip` on Vercel; `cf-connecting-ip` behind the dev tunnel) and check it against PayFast's published ranges. The sandbox address is accepted only in sandbox mode. The official SDK checks the `Referer` header, which anyone can forge, so we don't copy it. An unknown address is refused and logged with the address. If PayFast's published list turns out to be incomplete, PayFast keeps retrying while we add the range.
3. **`merchant_id`** must equal ours.
4. **Amount:** parse `amount_gross` as an exact decimal into integer cents (never a float) and compare it with the order total in the database.
5. **Server confirmation:** POST the same parameter string to `/eng/query/validate` over HTTPS with certificate checks. Only the response `VALID` counts.
6. **Record exactly once:** the existing service-only `order_record_payment` (unique on provider + `pf_payment_id`) marks the order paid and writes the sale movements. `COMPLETE` means paid. Everything else is recorded as not paid.
7. **Answer 200** once a verified notification is recorded. Answer 400 to a refused one and 503 when our side failed (for example the database was unreachable). PayFast retries both, which is harmless for junk and recovers a real payment refused by mistake.

Also:
- **Every ITN is kept**, including rejected ones, in an append-only `payment_notifications` table (no personal data beyond what's needed), so finance and auditors can trace each payment.
- **Secrets:** the passphrase and the validation call stay server-side. `merchant_id` and `merchant_key` appear in the form by design. Without the passphrase they can't sign anything.
- **The return URL is UX only.** The order page shows "confirming your payment" until the ITN lands, then updates through Realtime.
- **The app** keeps its current flow: a signed 30-minute link opens our pay page in the in-app browser, and that page posts the signed form to PayFast.
- **Refunds and shortfalls:** a staff-only admin action (role check, MFA, audit entry) refunds a whole order or one short line through the API, and records the refund against the order.
- **The mock gateway** stays for local tests only and is still refused in production.

### What we can do now vs. what needs the client
| We can do now | Needs the client |
|---|---|
| Build and test the whole flow in the PayFast sandbox (anyone can register one with an email address) | A **live PayFast merchant account** in the company's name, with PayFast's business verification |
| Signature, ITN, validation, idempotency, audit table, admin refunds UI | Choosing **which payment methods** to enable, and agreeing the fees with PayFast |
| Tests against recorded sandbox ITNs | Setting the **live passphrase** and sending us the live credentials through a secure channel (never email or chat) |
| | A **refund policy**, and who on their staff may issue refunds |
| | One live end-to-end test payment and refund before launch |

A public HTTPS address must receive ITNs during development. **Decision needed:** a Vercel preview deployment (recommended) or a tunnel to the dev machine.

---

## 2. The Courier Guy

### How it works
- The Courier Guy runs on **ShipLogic**. Their own WooCommerce plugin (v5.5.6) calls `https://api.portal.thecourierguy.co.za/v2/` with a **bearer API key**. Older accounts use AWS SigV4 keys (region `af-south-1`).
- **Endpoints used by the plugin:** `POST rates` and `POST rates/opt-in` (quotes and add-ons such as insurance), `POST shipments` (book), `GET shipments?tracking_reference=` (track), `GET shipments/label?id=` (waybill PDF), and `GET pickup-points?order_closest=true&search=` (lockers).
- **Rate request shape:** `collection_address` and `delivery_address` (`company`, `street_address`, `local_area`, `city`, `zone`, `country`, `code`), `parcels[]` (`submitted_length_cm`, `submitted_width_cm`, `submitted_height_cm`, `submitted_weight_kg`, `submitted_description`, `item_count`), `declared_value` (for insurance), `account_id` and `opt_in_rates`.
- **Webhooks exist** (ShipLogic's docs have a webhooks section and per-account subscriptions). *Unverified:* the payload and whether they're signed. ShipLogic's docs site blocks automated reading, so we confirm both in the sandbox.
- *Unverified:* self-serve sandbox registration (one third-party guide says `tcg-sandbox.shiplogic.com/register`). Another says rates come back excluding VAT. Both need checking.

### How we build it securely
- **Rates only from the server.** At checkout the server asks for a rate using the store's collection address, the shopper's address and parcels built from variant weights and sizes (`weight_grams` and `dimensions_mm` already exist on variants). The server saves the quote with an expiry and links it to the order. The browser never sends a delivery price.
- **Delivery pricing** (client decision): charge the live Courier Guy rate (plus any markup), or charge from a price table the client sets (flat, by zone, free above a threshold) and keep the courier rate as our cost. Either way the rule lives in one place on the server.
- **Booking** happens after payment. Staff press "Book courier" in the admin, or it happens automatically when an order is packed. We store the tracking reference and the waybill PDF (private storage, staff-only).
- **Tracking:** we treat a webhook only as a nudge. We **re-fetch the status from the API** instead of trusting the webhook body, so a forged webhook can't change an order. A scheduled poll catches anything a webhook missed. Each status change is appended to `order_events` and reaches web and app through Realtime.
- **The API key** stays server-side. All courier calls go through one module, with timeouts and retries, and the rest of the code never calls ShipLogic directly.

### What needs the client
- A **Courier Guy business account** (account number, terms, and production API keys sent to us securely).
- **Collection address(es)** and collection days and times for each dispatching store.
- **Weights and sizes** for products (columns in the Excel product import), and their standard box sizes.
- The **delivery pricing** rule, a free-delivery threshold, and an **insurance** policy (declared value).
- Whether to offer **Courier Guy lockers** as a cheaper option. The API supports them; it's a later add-on.

---

## 3. Collect from a store

Stock is already held per location (`locations`), and orders already have `fulfilment: 'collect'`. Still to build:
- **Store details:** a public list of collection stores (name, address, hours, phone), managed in the admin. A store can be switched off for collection.
- **At checkout** the shopper picks a store, and the order records `collect_location_id`. Stock is checked and held **at the location that will fulfil the order** (client decision, below).
- **Ready for collection:** when staff mark the order ready, the shopper gets a notification plus a **collection code** (a QR code and a short code, shown in their order on web and app). The code is random and single-use, and only its hash is stored.
- **Handover:** staff scan the code or type it in the admin and check the collector's name. The order is marked completed and audited with the staff member's name. Unclaimed orders follow the client's hold-period policy (refund and restock).

**Needs the client:** which stores offer collection, with their addresses and hours. Whether each store fulfils from its own shelf stock or from central stock sent to the store. (Own stock means in-store sales must reach the platform quickly, or we oversell.) How long they hold an order, and what ID they want at collection.

---

## 4. Business customers on account (proposal)

What the client described is standard trade credit: approved business customers order now, receive goods, and pay against a monthly statement, often in instalments. Proposal:

**One store and one app, with business features switched on for approved business accounts.** No separate app.
- **Business account:** a company record with members and roles: *buyer* (places orders), *approver* (approves orders above a set amount), *account admin* (manages members and addresses). Staff approve each account after the client's own credit vetting, which stays offline.
- **Pay on account** appears at checkout only for members of an approved account, alongside PayFast. A PO number and cost centre can be captured on the order.
- **Credit is checked like stock:** at order creation the database atomically checks that the order total fits within *credit limit − outstanding balance*, so two buyers can't overspend the limit at once. Orders over the approval threshold wait for an approver.
- **Ledger:** an append-only account ledger. Invoices are debits, and payments and credit notes are credits. Business members see their balance, available credit, invoices and statements on web and app.
- **Paying off the balance:** (a) online through PayFast, where the shopper chooses an amount and a verified ITN credits the ledger, or (b) EFT that finance reconciles **from the bank statement, never from an emailed proof of payment**. Goods on account are released because the client vetted the customer, not because of a proof of payment, so the fake-proof scam doesn't apply.
- **Extra protection, because a hijacked business login could order on credit:** goods ship only to the company's **registered addresses** (only an account admin can add one, and the company is notified), authenticator-app MFA is required for business members (unlike ordinary shoppers), the approval threshold applies, and every on-account order is audited.
- **Later:** price lists for specific customers, quick order by SKU or CSV upload, and repeat orders.

**No Sage (decided 2026-12-14):** the platform keeps the business-account ledger itself. We'll need the opening balances for each business customer when we switch it on.

**Needs the client:** how many business customers there are, their payment terms (30, 60 days), whether customer-specific prices exist, whether POs and approvals are required, and their opening balances.

---

## Build order
1. **PayFast** in the sandbox: signed checkout, ITN with all checks, notification log, order page states, the app's pay page. Then admin refunds (tested live later).
2. **Collect from a store:** store list, picking a store at checkout, collection code and handover.
3. **The Courier Guy:** server-side rates in checkout, booking and waybills in the admin, tracking. Needs a sandbox account, then the client's account.
4. **Business accounts:** after the client answers the questions in section 4.

## Sources
- [PayFast developer docs](https://developers.payfast.co.za/docs) (custom integration, ITN, sandbox, ports and IPs)
- [PayFast official PHP SDK](https://github.com/Payfast/payfast-php-sdk) (signature order, API headers, refunds)
- [PayFast whitelisting notice](https://support.payfast.help/portal/en/kb/articles/whitelisting-ip-addresses-2-7-2025)
- [The Courier Guy WooCommerce plugin, ShipLogicApi.php](https://plugins.svn.wordpress.org/the-courier-guy/trunk/Core/ShipLogicApi.php)
- [The Courier Guy API docs (ShipLogic)](https://www.shiplogic.com/tcg/api-docs) and [Locker API PDF](https://thecourierguy.co.za/wp-content/uploads/2025/08/The-Courier-Guy-Locker-API-docs.pdf)
- [OrderEazi ShipLogic guide](https://support.ordereazi.com/central/apps/couriers/shiplogic) (rates per service level)
