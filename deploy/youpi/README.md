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
