# Design experiment archive

**Status: original design restored on 2026-12-01.** This folder preserves the full pre-experiment EJS view, CSS, and browser JavaScript files. The snapshots match the original Git baseline and remain available for future restoration.

The detailed original-design and restoration record is in [`DESIGN_CHANGELOG.md`](../DESIGN_CHANGELOG.md).

## Original design

The original site's page layouts, color codes, typography, responsive behavior, and component details are recorded in [ORIGINAL_DESIGN.md](ORIGINAL_DESIGN.md). The exact source snapshots are in `original/` for restoration.

## Snapshot contents

- `original/views/` — all EJS pages and includes, including the legacy QR page.
- `original/public/css/` — all four original stylesheets.
- `original/public/js/` — original home page behavior.

## Restore the original design

This restoration is complete. To repeat it, copy the contents of `original/views/` back to `views/`, `original/public/css/` back to `public/css/`, and `original/public/js/` back to `public/js/`. Restore `routes/admin.js` from the baseline if needed, then remove `public/css/experiment.css`. Product data, assets, route behavior, API behavior, and payment business logic were not changed by the redesign.

## Experiment history

### Experiment 1: warm editorial design

The first temporary redesign used ink navy, ivory, vivid tangerine, and mint; larger typography; rounded surfaces; image-led product cards; and more spacious responsive checkout/admin layouts. It was superseded by experiment 2. Its page changes have now also been restored from the baseline snapshot.

### Experiment 2: monochrome premium design (historical; restored)

This redesign replaced the warm palette with a high-contrast black-and-white system: black utility mastheads, white content surfaces, grayscale imagery, sharper borders, and square/circular controls. It changed the home, product, address, checkout, admin, and legacy QR layouts. Its styles are no longer active.

Files changed during the temporary redesign and now restored:

- `views/includes/head.ejs` — shared home stylesheet link.
- `views/home.ejs` — home body class and closing brand/footer section.
- `views/p_details.ejs` — product page body class and experiment stylesheet link.
- `views/address.ejs` — address body class and experiment stylesheet link.
- `views/payment.ejs` — payment body class and experiment stylesheet link.
- `views/admin.ejs` — admin body class and experiment stylesheet link.
- `views/pqr.ejs` — legacy checkout body class and experiment stylesheet link.
- `public/css/experiment.css` — shared responsive design system and page-specific layouts.

Preservation and design reference files retained:

- `design-experiment/README.md` — this original-design summary, rollback procedure, and change log.
- `design-experiment/original/views/` — byte-for-byte copies of the 8 original EJS view files, including both includes.
- `design-experiment/original/public/css/` — byte-for-byte copies of the original 4 stylesheets.
- `design-experiment/original/public/js/script.js` — byte-for-byte copy of the original storefront script.

Experiment 2 changes (historical):

- `public/css/experiment.css` — replaced the warm editorial styles with the black-and-white design system and reworked responsive page layouts. The EJS structures, browser behaviors, routes, and business logic remain as they were in experiment 1.
- `design-experiment/README.md` — recorded the monochrome redesign and this iteration's file change.

No product records, assets, payment business logic, admin CRUD behavior, or API behavior were changed. The admin Basic Auth realm label was temporarily renamed and is restored.

## Temporary Fynora branding (restored)

The temporary site's visible brand text and Razorpay checkout merchant name read Fynora. The original snapshot restores the Flipkart branding. The existing `flipkartCartItemsV2` browser storage key was left unchanged throughout so saved cart quantities remain compatible. Package/deployment identifiers were also unchanged.

Changed files for the branding update:

- `views/home.ejs` — service label, accessible name, and footer brand.
- `views/includes/head.ejs` — browser page title.
- `views/payment.ejs` — donation label and Razorpay merchant name.
- `views/pqr.ejs` — legacy checkout title and text logo.
- `routes/admin.js` — browser sign-in realm name.
- `public/css/experiment.css` — text-logo styling.
- `AGENTS.md` — current brand and active visual-system guidance.
