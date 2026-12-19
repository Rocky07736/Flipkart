# YouPI-PG preview

Create a new Render Blueprint from the youpi-preview branch using render.yaml.
Review that only rocky-youpi-preview is listed on the free plan. Do not change
the existing store service or share its environment group.

The build fetches a pinned upstream revision. The API and portal bind to
loopback. The public /health probe checks both services. Sign in as preview
with PREVIEW_PASSWORD from the new service to read /api/v1/health and /youpi.js.
The proxy rejects writes and does not publish admin, observer or checkout routes.
No live payment, webhook or customer data belongs in this service. Its SQLite
database and generated keys are temporary. Do not set the store gateway URLs
to this preview.

For a local check use Node 24.22.1 or newer in the 24 series. From deploy/youpi
run bash build.sh followed by node smoke.mjs. Use a clean upstream checkout.

## Neon storage test

Set YOUPI_PREVIEW_DATABASE_URL only on the preview service using the restricted
preview login. Never use the storefront owner URL. The protected /storage route
checks a single synthetic cancellation saved at startup. It returns 503 until
configured. Repeated starts must report the same session ID and one event.
The test uses the upstream session mapper and state machine. Upstream API
repositories still use SQLite. No cancellation webhook is delivered.

For a fresh isolated database only, provision.mjs needs the owner DATABASE_URL,
DATABASE_URL_UNPOOLED and a new PREVIEW_SECRET_FILE outside Git. It creates the
schema and login once. Run npm ci --ignore-scripts and node postgres-check.mjs
for an in-memory schema test after fetching upstream. Never run provisioning
on every build.

## Manual UPI simulation

The PostgreSQL adapter runs a fixed synthetic manual review on startup.
The protected /simulation response contains the startup result. /ready/manual
returns 204 after the adapter verifies one review event. There is no bank
transfer or external webhook dispatch. The simulated reference is synthetic.
The local checkout-check.mjs harness uses temporary credentials on loopback
and the storefront client. It is not an exposed customer API.
For an existing preview database apply manual-review.sql once as its owner.
The local integration suite runs with node postgres-check.mjs after npm ci.

## Webhook check

Apply webhook.sql to existing preview schemas as owner. Render generates
PREVIEW_MERCHANT_KEY and PREVIEW_WEBHOOK_SECRET independently. The startup
simulation checks them with a loopback-only HTTP receiver. The receiver exits
after the test. A successful receipt does not authorize fulfillment.
The authenticated /simulation report includes webhook results. /ready/delivery
returns 204 when the test succeeds. No live account or remote callback is used.

## Storefront simulation

Open /checkout with the existing preview credentials. Continue submits one
signed test order for 100 paise. No customer payment or bank transfer occurs.
The preview renders the repository checkout template and verifies the private
webhook through the storefront library. A duplicate request reuses its session.
The public /ready/checkout probe checks rendering and startup delivery only.
The Blueprint uses the repository root to include views and lib. Build and
start commands still execute only the isolated preview service.
