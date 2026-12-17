# YouPI-PG controlled test setup

Experimental, self-hosted and not officially certified. No live customer mode is provided. The direct UPI checkout has been replaced. With testing off the payment page displays the order and disables Continue. Only an authenticated test administrator can start a session. A real VPA can receive real money even in this mode. Use isolated devices and accounts. Never collect a UPI PIN, bank OTP or screenshot.

## Installation

Use Node 24.24.0 and npm 10.9.4. From the storefront root on a clean machine run the following. Skip cloning and copying existing environment files on this workstation.

```powershell
npm.cmd ci
git clone https://github.com/youpi-pg/YouPI-PG.git .youpi
git -C .youpi checkout 405327c27d78ae9d0dccdb1e2d2426cefc359477
Copy-Item .env.example .env
Set-Location .youpi
Copy-Item .env.example .env
npm.cmd ci
npm.cmd run db:setup
npm.cmd run dev
```

This workstation has an isolated runtime. From .youpi use the following in place of npm run dev if system npm is still version 6.

```powershell
$env:Path = "$PWD\runtime\node_modules\node-win-x64\bin;$env:Path"
node package/bin/npm-cli.js run dev
```

Keep that terminal running. Use a second terminal at the storefront root for node app.js. Restart after changing environment variables. Stop any previous storefront instance first. The earlier preview on port 8187 is unrelated.

## Configure a dedicated merchant

1. Keep the gateway on loopback during development. In .youpi/.env use USE_SQLITE_FALLBACK=true and SQLITE_DB_PATH=./data/youpi_pg.sqlite. Keep gateway encryption, JWT, observer and admin secrets private and stable. Follow [.youpi/docs/DEPLOYMENT.md](.youpi/docs/DEPLOYMENT.md) before exposing any service. Disable developer tools, rotate bootstrap credentials and restrict administration to trusted operators.
2. In Merchant Admin at http://localhost:6001 configure the merchant and one active receiving account. Rotate the merchant key. Set a separate high-entropy webhook secret of at least 32 characters. Register the storefront's public HTTPS URL ending in /youpi/webhook. For local delivery use a restricted HTTPS tunnel exposing only that path. YouPI restricts outbound destinations. Avoid sending credentials or bank alerts through public debugging services.
3. Copy the exact gateway account UPI ID and payee name to UPI_ID and UPI_MERCHANT_NAME in the storefront .env. Set YOUPI_MERCHANT_ID, YOUPI_MERCHANT_KEY and YOUPI_WEBHOOK_SECRET there. Set YOUPI_API_URL, YOUPI_CHECKOUT_URL and YOUPI_ADMIN_URL to the origins in .env.example, without trailing slashes. The portal origin must match the returned checkout URL. Set strong unique ADMIN_USERNAME and ADMIN_PASSWORD. Set YOUPI_TEST_ENABLED=true only in a private test environment. Keep it false otherwise.
4. New orders use MANUAL_UPI. No bank SMS reader, notification permission, Android APK, mailbox or observer is required. The YouPI portal still handles customer authentication and session activation.
5. Open a product, select any required size and use the address or cart checkout. Choose UPI and Continue. Authenticate as test admin. Open the portal link manually if a popup is blocked. Complete YouPI customer binding there. The original tab polls every five seconds and displays the active QR and generic UPI app link. Installed compatible apps determine availability. QR expiry hides the controls but cannot revoke an already copied URI. Enter the 12-digit UTR once in the storefront or the original YouPI tab. Use the portal if device binding prevents submission from the storefront. Keep the original tab open. Avoid starting another order after a timeout.

## Verification and operations

The backend uses POST /api/v1/payments and GET /api/v1/checkout/:id/state. It validates the order, currency, amount, session, portal and payee. The QR uses the active gateway URI with the order ID in tn. A bank may omit this note. The API state and browser never settle orders.

The storefront submits references to POST /api/v1/checkout/:id/manual-utr. The gateway must acknowledge the same payment, order and reference as pending. Hosted checkout submissions use a signed MANUAL_REVIEW webhook. The receiver verifies X-Gateway-Signature using HMAC-SHA256 over the original JSON bytes and persists delivery IDs. Configure delivery to /youpi/webhook. A missing or non-12-digit reference leaves approval blocked. Investigate delivery failures without asking for a second payment.

Open /admin/payments and select Under review. Independently match the receiving account, order, unique bank UTR and exact amount against the official bank statement. Enter the UTR and INR amount with two decimals and confirm the bank credit. Leave ambiguous claims pending. Only this authenticated action marks a manual order paid. Even a signed RECONCILED event cannot approve it. The legacy statement webhook path applies only to older UPI orders. Admin approval updates the storefront only. Times are UTC. Production and Render block payment initiation even when the test flag is set.

## Tests

From the root after both installs run the following.

```powershell
node --test test/youpi.test.js
Set-Location .youpi
node --test packages/core/src/__tests__/statement-reconciliation.test.js packages/core/src/__tests__/webhook-engine.test.js apps/payment-api/src/__tests__/phase1-observed-success.test.js apps/payment-api/src/__tests__/sms-gmail-verification-levels.test.js
```

On this workstation substitute .\.youpi\runtime\node_modules\node-win-x64\bin\node.exe from the root or .\runtime\node_modules\node-win-x64\bin\node.exe from .youpi. Tests use temporary data, direct slot activation, a synthetic ₹1 session and signed fixtures. They do not transfer funds. Before any release, obtain bank approval, exercise a controlled small credit, confirm actual portal activation and mobile handoff, check signed UTR delivery, compare the official statement, verify a single confirmation and repeat with cancellation, timeout, delayed alerts, duplicate delivery, mismatched amount and interrupted connectivity. Review security and compliance before designing customer access.

## Render

The default render.yaml keeps payments disabled on ephemeral storage. The optional render.persistent.yaml requests a paid Starter instance with a 1 GB disk mounted at /var/data. Copy any existing orders.json to the disk before switching. Use one process and one instance. Atomic JSON replacement is intended only for small tests. Back up orders and gateway data, test restores and use transactional storage before scaling. Catalog edits and uploaded images remain on the existing filesystem and need separate persistence on Render.

Deploy the pinned gateway separately using its own repository and deployment guide. The upstream free demo blueprint is unsuitable for durable payments. Persist SQLite and service state on a separate paid disk, with one writer, or use an upstream-supported durable database. Configure public HTTPS API and checkout origins, restricted HTTPS admin access, trusted origins, webhook connectivity and a public HTTPS webhook. Configure matching storefront environment variables in Render. Keep gateway secrets out of Git. Budget for compute, disks, backups and gateway hosting. No deployment was performed.

## Files

Created lib/require-admin.js, lib/youpi.js, routes/youpi.js, public/js/youpi.js, views/payments.ejs, test/youpi.test.js and YOUPI.md.

Modified app.js, lib/order-store.js, routes/admin.js, views/admin.ejs, views/checkout.ejs, render.yaml, .env.example and .gitignore. Local-only setup includes the storefront .env test flag, .youpi with its own .env, SQLite database, dependencies, runtime and logs, plus a sparse .youpi-src checkout from download recovery. Never publish these local directories.
