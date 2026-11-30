# Temporary design experiment

This folder preserves the full pre-experiment EJS view, CSS, and browser JavaScript files. The snapshots are byte-for-byte copies taken before the redesign.

## Original design

The original storefront used a Flipkart-inspired blue and green commerce UI, Arial typography, pale blue-gray backgrounds, white surfaces, and yellow purchase buttons. The home page used a service shortcut header, delivery/rewards controls, sticky search, synchronized icon and text category strips, offer banners, a sale timer, and responsive product cards. Product details used a swipe gallery, selectable sizes, green sale pricing, similar-product rail, expandable details, and a fixed bottom action bar. Address/payment used narrow mobile checkout layouts with blue navigation and yellow actions. Admin used a pale blue dashboard, white editor/catalog panels, blue focus states, and yellow save action.

## Snapshot contents

- `original/views/` — all EJS pages and includes, including the legacy QR page.
- `original/public/css/` — all four original stylesheets.
- `original/public/js/` — original home page behavior.

## Restore the original design

Copy the contents of `original/views/` back to `views/`, `original/public/css/` back to `public/css/`, and `original/public/js/` back to `public/js/`. Then remove the experiment stylesheet links and `public/css/experiment.css`. The active routes, server code, product data, and API logic were not changed for this experiment.

## Experiment history

### Experiment 1: warm editorial design

The first temporary redesign used ink navy, ivory, vivid tangerine, and mint; larger typography; rounded surfaces; image-led product cards; and more spacious responsive checkout/admin layouts. Its view wiring remains active where listed below. Experiment 2 replaces the shared stylesheet; the byte-for-byte snapshot above remains the exact rollback point for the original site design.

### Experiment 2: monochrome premium design (current)

The current redesign replaces the warm palette with a high-contrast black-and-white system: black utility mastheads, white search and content surfaces, charcoal secondary text, grayscale promotional imagery, sharper borders, compact uppercase labels, and square or circular controls. It changes the home page into a black masthead and category rail above an image-first product grid; turns product detail into a desktop editorial split layout with persistent purchase controls; gives address entry a two-column form; and organizes checkout into a product summary, order details, and fixed payment action. Admin and legacy QR checkout use the same monochrome styling. Responsive page sections reflow on mobile, with address fields kept in paired rows where space permits.

Modified active files:

- `views/includes/head.ejs` — shared home stylesheet link.
- `views/home.ejs` — home body class and closing brand/footer section.
- `views/p_details.ejs` — product page body class and experiment stylesheet link.
- `views/address.ejs` — address body class and experiment stylesheet link.
- `views/payment.ejs` — payment body class and experiment stylesheet link.
- `views/admin.ejs` — admin body class and experiment stylesheet link.
- `views/pqr.ejs` — legacy checkout body class and experiment stylesheet link.
- `public/css/experiment.css` — shared responsive design system and page-specific layouts.

Added preservation files:

- `design-experiment/README.md` — this original-design summary, rollback procedure, and change log.
- `design-experiment/original/views/` — byte-for-byte copies of the 8 original EJS view files, including both includes.
- `design-experiment/original/public/css/` — byte-for-byte copies of the original 4 stylesheets.
- `design-experiment/original/public/js/script.js` — byte-for-byte copy of the original storefront script.

Current experiment 2 changes:

- `public/css/experiment.css` — replaced the warm editorial styles with the black-and-white design system and reworked responsive page layouts. The EJS structures, browser behaviors, routes, and business logic remain as they were in experiment 1.
- `design-experiment/README.md` — recorded the monochrome redesign and this iteration's file change.

No routes, APIs, product records, payment behavior, or admin behavior were changed.

## Fynora branding update

The active site's visible brand text and Razorpay checkout merchant name now read Fynora. The original snapshot retains the previous brand for exact restoration. The existing `flipkartCartItemsV2` browser storage key remains unchanged so shoppers keep their saved cart quantities across this branding update. Package/deployment identifiers are unchanged because they are project infrastructure, not visible website branding.

Changed files for the branding update:

- `views/home.ejs` — service label, accessible name, and footer brand.
- `views/includes/head.ejs` — browser page title.
- `views/payment.ejs` — donation label and Razorpay merchant name.
- `views/pqr.ejs` — legacy checkout title and text logo.
- `routes/admin.js` — browser sign-in realm name.
- `public/css/experiment.css` — text-logo styling.
- `AGENTS.md` — current brand and active visual-system guidance.
