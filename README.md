<div align="center">

<img src="xpos/public/images/xpos-logo-light.svg" alt="X POS" width="96" height="96">

# X POS

**A modern, offline-capable Point of Sale for Frappe & ERPNext**

License: MIT · Frappe v16 · ERPNext v16

</div>

> [!IMPORTANT]
> **Contributors: choose the right branch.** `develop` is where **XPOS v3** is being prepared (Pearl redesign, browser/PWA architecture changes, breaking changes). It is not a stable release. Fixes for the existing ERPNext v16 release go to `version-16-hotfix`, which is not published yet. Until it is, open an issue first. See [CONTRIBUTING.md](CONTRIBUTING.md#choosing-a-branch) before opening a pull request.

---

X POS is a feature-rich, offline-first Point of Sale application built on Frappe and ERPNext. It delivers a fast, keyboard-driven, and fully offline-capable POS experience for retail, hospitality, and service businesses, deployable as a web app or installable PWA.

> **v3 is browser/PWA only.** The unfinished Electron desktop app is not part of v3. See [docs/v3-browser-only.md](docs/v3-browser-only.md) for what changed, the browser limits, and how to retire a desktop install without losing unsynced sales.

## Highlights

| Feature | Description |
|---|---|
| **Offline-First** | Keep selling without internet on an open shift. Queued sales sync when reconnected, without duplicates. |
| **PWA Ready** | Install from the browser on any device. Works offline with service-worker caching. |
| **Keyboard-Driven** | Command palette (Ctrl+K), cart, payment and dialog shortcuts, and full keyboard navigation. |
| **Several Carts at Once** | Cart tabs, held orders, open tabs and send-to-cashier settlement. |
| **Flexible Payments** | Split, mixed-currency cash, credit sales, gift cards and loyalty points in one transaction. |
| **Back Office at the Till** | Purchase orders and invoices, stock receiving, in-transit transfers, expenses and bank drops. |
| **Built-in Reports** | 22 sales, stock, shift and gift-card reports with filters, charts, saved views, export and print. |
| **Customizable Layout** | Cashiers pin items and arrange the screen; managers lock what they may change per POS Profile. |
| **Dark Mode & RTL** | System theme detection, manual toggle, full Right-to-Left layout and 78 translations. |
| **Android App** | XPOS Mobile sells against the same site with the same prices, promotions and permissions. |

---

## Features

A full guide for each area is in [docs/features](docs/features/00-overview.md).

### Point of Sale

- **Real-time cart** – Add items, adjust quantities, apply line-level discounts and notes
- **Cart tabs** – Keep several customers' carts open on one till and switch between them ([guide](docs/features/34-cart-tabs.md))
- **Held orders** – Park a sale as a draft and resume it later ([guide](docs/features/07-draft-orders.md))
- **Open tabs** – Keep a customer's order open across shift changes, for bars and restaurants ([guide](docs/features/27-open-tabs.md))
- **Cashier settlement** – Terminals send orders to a central cashier screen for payment ([guide](docs/features/26-cashier-settlement.md))
- **Sales orders & quotations** – Quotation → sales order with deposit → invoices against the order ([guide](docs/features/30-sales-orders-quotations.md))
- **Returns** – Against the original invoice, with return-validity days, quantity tracking and optional returns without invoice
- **Repeat sales** – Duplicate a previous invoice (Ctrl+G)
- **Order history** – Search, filter, reprint and return from past invoices
- **Product bundles & variants** – Sell kits with component stock tracking, and pick item variants
- **Scale barcodes** – Parse weight/price barcodes from weighing scales ([guide](docs/features/22-scale-barcodes.md))
- **Sales persons** – Assign allowed sales persons per POS Profile

### Offline & Sync

- **Continuous offline operation** – Keep selling on an open shift with no internet ([limits](docs/features/16-offline-mode.md#limitations-in-offline-mode))
- **Auto background sync** – Pending invoices and purchases queue and retry on reconnection
- **Duplicate-safe submission** – Each sale carries a stable identity, so a lost response is replayed, never posted twice ([details](docs/features/invoice-recovery.md))
- **Master data caching** – Items, customers, prices, offers and tax templates cached in IndexedDB, with incremental catalog updates
- **Offline payment modes** – Choose which payment methods may be taken while offline
- **Multi-tab safety** – Browser tabs coordinate so a cart is owned by one tab at a time
- **Sync status** – Pending transactions, storage health and connection state shown on screen

### Customer Management

- **Quick search & inline creation** – Find by name, mobile or email, or add customers without leaving the POS
- **Loyalty programs** – Earn and redeem points, with multi-program support ([guide](docs/features/12-loyalty-program.md))
- **Customer credit** – Credit sales, credit limits, and auto-detected advances and credit notes at checkout
- **Outstanding settlement** – View and pay against a customer's open invoices
- **Referral program** – Referral codes that reward both referrer and new customer ([guide](docs/features/21-referral-program.md))
- **Address management** – Multiple billing and shipping addresses per customer

### Pricing & Promotions

- **Price lists** – Per-transaction selling price list, with optional forced customer price list
- **Pricing rules & promotional schemes** – Volume, customer, time-based, brand and group rules
- **POS Offers** – Item price, free product ("buy X get Y"), grand-total and bonus loyalty-point offers ([guide](docs/features/11-promotions-offers.md))
- **Coupon codes** – Promotional and customer-bound coupon codes (discounts, not stored value)
- **Gift cards** – Sell stored-value cards anyone can spend in parts, with a liability ledger reconciled to the GL ([guide](docs/features/29-gift-cards.md))
- **Discount controls** – Item and order discounts with a maximum percentage and permission checks enforced on the server
- **Delivery charges** – Configurable delivery fees with per-profile rates ([guide](docs/features/20-delivery-charges.md))
- **Taxes** – Tax-inclusive pricing, per-item tax templates and multiple tax accounts ([guide](docs/features/13-tax-handling.md))

### Payments

- **Split payments** – Cash, card, mobile wallet and custom modes in one transaction, with quick-amount buttons and numpad
- **Mixed-currency cash tender** – Take notes in another currency (e.g. USD against PKR) and give change ([setup](docs/features/28-mixed-currency-setup.md))
- **Credit mode** – Credit sales and later credit payments
- **Write-off change** – Write off small change differences
- **Loyalty & gift card redemption** – Pay with points or gift card balance

### Shift & Cash Management

- **Opening shift** – Opening balance per payment method with cash denomination breakdown
- **Closing shift** – Reconcile every payment mode with a tax summary; optional blind closing that hides expected amounts
- **Cash expenses** – Record till expenses against allowed GL accounts
- **Bank drops** – Move cash from the till to bank or safe accounts mid-shift, with limits and remarks
- **Cash movement history** – Review and cancel movements, each backed by a Journal Entry

### Inventory & Purchasing

- **Real-time stock** – Actual quantities per warehouse, with optional blocking beyond available stock
- **Batch & serial tracking** – Pick batches and serial numbers on sale or return, or auto-set batches
- **Barcode scanning** – Hardware scanners, or the device camera
- **Purchase orders & invoices** – Create, search and invoice purchases with multi-line taxes, from the POS ([guide](docs/features/17-purchasing.md))
- **Stock receiving** – Goods receipts with PO matching, partial receipts and draft/submit rights
- **In-transit transfers** – Receive branch transfers and return shortages to the source warehouse
- **Price updates** – Optionally update buying and selling prices from purchases
- **Inline item & supplier creation** – Create items and suppliers while purchasing

### Reports

- **22 built-in reports** – Sales by item, cashier and payment mode; stock levels, value, movement, dead and slow/fast-moving stock; branch summaries; shift reconciliation; purchase orders; gift card liability ([guide](docs/features/31-reports.md))
- **Report viewer** – Filters, charts, column picker, saved views, drill-down, export and print
- **Scoped access** – Reports respect company and warehouse restrictions and blind-closing rules

### Receipts & Printing

- **Print formats** – Pick from ERPNext print formats, with thermal receipt and A4/thermal PO formats included
- **Print format rules** – Choose the format by payment type or other conditions
- **Receipt header & footer** – Set per company
- **Reprint & draft printing** – Reprint the last or any invoice, and print drafts, under permission
- **Label designer** – Drag-and-drop barcode label templates in millimetres, printed as HTML or TSPL for thermal label printers ([guide](docs/features/30-barcode-label-designer.md))
- **Barcode printing** – Print item barcode and QR labels from saved templates

### Fiscal Integration

- **FBR (Pakistan)** – Fiscalize invoices through the FBR cloud API or the local IMS service, with sandbox/production modes and safe retries

### User Interface

- **Command palette** (Ctrl+K) – Navigate pages, run actions, search items and calculate from one bar
- **Keyboard shortcuts** – Shortcuts for carts, payment and dialogs, with an in-app reference ([list](docs/features/25-keyboard-shortcuts.md))
- **Customizable layout** – Pinned items, favorite categories, grid/list, density, cart placement and visible buttons, saved per user
- **Layout policies** – Per POS Profile limits and locks on what cashiers may customize
- **Dark mode** – System theme detection and manual light/dark/system toggle
- **RTL & translations** – Full Right-to-Left interface and 78 language files
- **Touch-optimized & responsive** – Large touch targets, and layouts for phones, tablets and desktops
- **Price checker kiosk** – Full-screen scan-to-see-price page at `/price-checker` ([guide](docs/features/36-price-checker.md))
- **About dialog** – Version, git info, system details and environment information

### Deployment Options

| Mode | Description |
|---|---|
| **Web** | Standard browser-based deployment via Frappe site |
| **PWA** | Installable progressive web app with offline service worker |
| **Android** | XPOS Mobile app, see [Mobile (Android)](#mobile-android) |

### Security & Access Control

- **POS Roles** – Group POS permissions into roles and assign them from the in-app Role Permissions screen
- **20+ POS permissions** – Close shift, reprint, discounts, price changes, returns, gift cards, expenses, bank drops, stock receiving, reports and more
- **Server-side enforcement** – Discount, zero-price, return and closing rules are checked on the server, not only in the browser
- **POS Profile assignment** – Granular per-location access control
- **Warehouse and company scope** – Users see only the stock and reports they are allowed
- **Frappe authentication** – Dedicated POS login using Frappe users, with password reset

---

## Requirements

| Dependency | Version |
|---|---|
| Python | >= 3.14 |
| Frappe Framework | v16 |
| ERPNext | v16 |
| Node.js | >= 24 (for builds) |

---

## Installation

### Frappe Cloud

X POS is available on Frappe Cloud. Add it as a marketplace app to your site.

### Self-Hosted

```bash
cd $PATH_TO_YOUR_BENCH
bench get-app xpos --branch version-16
bench --site your-site.com install-app xpos
```

Releases are published from the `version-16` branch. The default `develop` branch is preparing XPOS v3 and is not intended for production sites.

Then open your site and launch **X POS** from the app launcher.

---

## Mobile (Android)

XPOS Mobile is an Android app (Vue + Capacitor) that sells against the same ERPNext 16 site, with the same look, prices, promotions and permissions as the web POS.

- Sign in with your ERPNext user, pick a POS Profile, unlock with a 6-digit PIN.
- Search a large catalog, choose customers, take cash, card, transfer and gift-card payments, in three layouts (Catalog, Scan, Fashion).
- Needs ERPNext 16, an `https://` server and Android 7+. Charging needs a connection; returns, shift closing and printing are done in the web POS.
- The Price Checker kiosk is a web screen at `/price-checker`, not part of the app.

Start with [docs/features/35-xpos-mobile-overview.md](docs/features/35-xpos-mobile-overview.md) (what it needs and what it cannot do yet). For builds and publishing see [mobile/docs/release.md](mobile/docs/release.md). See [mobile/README.md](mobile/README.md) for `yarn dev` (browser development with hot reload against a real dev site), Android Studio/Gradle builds, live reload on an emulator or phone, signing and troubleshooting, and [docs/features/33-mobile-selling.md](docs/features/33-mobile-selling.md) for the cashier guide.

---

## Configuration

1. Create or update a **POS Profile** in ERPNext and assign it to the relevant users.
2. Set the default warehouse, payment methods, and print format on the POS Profile.
3. Configure user permissions via the **XPOS Settings** page for granular access control.
4. Open **X POS** from the app launcher to start selling.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vue 3, TypeScript, Pinia, Tailwind CSS, Radix Vue |
| Build | Vite, vite-plugin-pwa |
| Backend | Frappe Framework (Python) |
| Offline storage | IndexedDB (Dexie) and a service worker |
| Linting | Ruff, ESLint, Prettier |
| Testing | Vitest |
| CI/CD | GitHub Actions, Semantic Release |

---

## Contributing

We welcome contributions from the community! Whether it's bug reports, feature requests, documentation improvements, or code contributions every bit helps.

Please read our [Contributing Guide](CONTRIBUTING.md) before submitting a pull request. It explains which branch to use:

| Work | Branch from and target |
|---|---|
| Fixes for the existing ERPNext v16 release | `version-16-hotfix` (not published yet; open an issue first) |
| XPOS v3 features and breaking changes | `develop` |
| Security vulnerabilities | Private report, see [SECURITY.md](SECURITY.md) |

### Quick Start for Contributors

```bash
cd $PATH_TO_YOUR_BENCH
bench get-app https://github.com/kodlyft/xpos.git --branch develop
bench --site your-site.com install-app xpos
cd apps/xpos
pre-commit install
```

This sets up `develop` for XPOS v3 work. For v16 maintenance fixes, follow the branch steps in [CONTRIBUTING.md](CONTRIBUTING.md#getting-started).

### Translations

```
bench generate-pot-file --app <app> - extracted each app's own translatable strings into locale/main.pot.
bench migrate-csv-to-po --app <app> --locale ar - merged the CSV translations into locale/ar.po.
bench compile-po-to-mo --app <app> --locale ar --force
bench update-csv-from-po <app> --locale ar
```

### Code Quality

This project uses `pre-commit` for code formatting and linting:

- **ruff** – Python linting, import sorting, and formatting
- **eslint** – JavaScript / TypeScript linting
- **prettier** – Code formatting for JS, Vue, and SCSS

All commits must follow Conventional Commits format:

```
feat: add barcode printing support
fix: correct tax calculation for returns
docs: update installation instructions
```

### Community

- Report a Bug: See the issue tracker in the source repository
- Request a Feature: See the issue tracker in the source repository
- [Security Policy](SECURITY.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)

---

## License

MIT @ [LICENSE](LICENSE)

---
