# Design restoration and change log

**Current state:** The website is restored to the original pre-experiment implementation from commit `8d9ef92` (`Prepare checkout and product updates for Render`). The original EJS views, CSS, and browser script are restored from `design-experiment/original/`. The experiment overlay has been removed. This document records the baseline, experiments, and restoration.

## 1. Original website design and structure

### Application structure

- CommonJS Express 5 application, started by `node app.js`; EJS templates are under `views/`.
- `app.js` serves the home page, product details, address, payment summary, and success response. Shared templates are `views/includes/head.ejs` and `views/includes/related.ejs`.
- `routes/admin.js` provides Basic Auth protected product CRUD. `routes/payment.js` creates Razorpay orders using catalog prices and verifies payment signatures.
- `lib/product-store.js` reads/writes `itemData/p_details.json`. `itemData/item.json` supplies home banner data; its old `product_list` is not the active product listing.
- Styles are split between `public/css/style.css`, `p_details.css`, `address.css`, and `admin.css`. `public/js/script.js` runs the home countdown and keeps the category icon/name strips in sync. Product and admin page interactions remain inline in their EJS files.

### Original visual system

- Brand: Flipkart. Home masthead shows a lowercase `f` mark and Flipkart wordmark. The legacy QR checkout references `/photoes/Logo.webp` and labels the image Flipkart. The repository has no favicon link or favicon file in the original implementation.
- Font: Arial / sans-serif.
- Commerce blue: `#2874f0`; blue link: `#245fc1`.
- Page backgrounds: `#f3f6fb`, `#f1f3f6`, and older product background `#f0f0f0`.
- Main text: `#17202f` and `#212121`; secondary grays include `#667085`, `#878787`, and `#98a2b3`.
- Sale/confirmation greens: `#388e3c`, `#138a54`, `#16804c`; home category active green: `#00a86b`.
- Purchase yellow: `#ffd500` (hover `#f2c900`) for address/admin and `#FEC200` for the product buy action/checkout continue button. Older QR checkout uses orange `#fb641b`.
- Surfaces use white cards, pale gray borders, rounded corners, and light shadows. Font Awesome provides the interface icons.

### Original page layouts and components

- **Home:** Dark radial header (`#403154`, `#101116`, `#08090b`) with four service shortcuts; yellow Flipkart shortcut; dark delivery/reward controls; large white search inside a sticky dark strip. A compact category icon row and a separate sticky category-name row synchronize their horizontal scroll position; selected category underline is green. A swipeable wide banner rail precedes the white Deals Of The Day/countdown panel. Trending product cards show image, heart, title, description, discount, old/current prices, and delivery. Grid is two columns on mobile and four on wider screens.
- **Product details:** Pale background, compact header with back/search/cart, swipeable product gallery with dots and floating favorite/share/rating controls, selectable size chips, brand/title/offer prices, horizontally scrolling similar products, expandable highlights/details/reviews, and fixed white bottom bar with Add to cart and yellow Buy now.
- **Address:** Centered white form, about 400px wide, on `#f3f6fb`; sticky blue 56px header; paired pincode/location and state/city fields; Home/Work selectors; full-width yellow Save Address action.
- **Order summary/payment:** White checkout surface max-width 640px on `#f1f3f6`; product image/details and quantity selector; email, donation, fee, and price sections; fixed white bottom bar with total and yellow Continue button. Continue opens Razorpay checkout; UPI is emphasized in the Razorpay display configuration.
- **Admin:** Pale blue `#d5edfc` masthead, blue marks/links/focus accents, white editor and inventory cards, two-column desktop workspace, two-column fields and three image-upload cards, yellow save button. Layout stacks below 900px and image upload cards stack below 560px.
- **Legacy QR checkout:** Blue header, QR/payment instructions and price cards in desktop columns, orange I Have Paid button, and single-column mobile layout. The original `pqr.ejs` view is preserved, though it is not mounted as a route in `app.js`.

### Original content and assets

- The original product catalog is `itemData/p_details.json` (IDs 1, 3, 4, 5, and 6 in the baseline). Its titles/descriptions, price/original price, discount labels, and image references were not modified during the experiments.
- Home banner references are in `itemData/item.json`: `banner.webp`, `Buds.jpeg`, `laptop.jpg`, and `Laptop.jpeg`. The product image references and remote product URLs are kept exactly in the original JSON data. No image binaries or product data files changed during the experiments.
- The exact baseline files are preserved under `design-experiment/original/`.

## 2. Temporary Black & White redesign

The temporary redesign changed the warm first experiment into a premium monochrome system: near-black mastheads/actions, white content areas, charcoal text, gray borders, square/circular controls, uppercase labels, and grayscale banners/product imagery. It also changed page composition: dark masthead/category rails and image-first product grid on home; editorial split product layout with fixed purchase actions; wider paired address form; two-column desktop order summary; monochrome admin and legacy QR surfaces. Mobile layouts reflowed into narrow/stacked sections.

The first temporary iteration had briefly used ivory, navy, orange, and mint, with rounded product cards and warm checkout/admin surfaces. The Black & White redesign replaced that temporary stylesheet. Both experiments were visual-only apart from brand labels and a footer addition. No product records, image URLs, price data, or payment/business rules were intentionally changed.

## 3. Restored elements

- Restored every EJS view and include to its byte-identical baseline version.
- Restored the original four page stylesheets and `public/js/script.js`; removed `public/css/experiment.css` and its links (the links disappear with restored views).
- Restored Flipkart text/`f` marks, original title, original legacy checkout logo markup, and the `Flipkart Admin` browser-auth realm.
- Restored original banners/cards/product detail/address/order summary/admin/QR page styling, responsive breakpoints, spacing, colors, and icons from the backup.
- Product JSON, product image URLs, asset files, routes/APIs, and payment logic already matched the baseline and were left intact.
- No favicon existed in the baseline, so none was added.

## 4. File-by-file change record

### Temporary experiment files/changes (now restored or retained as documentation)

- `views/includes/head.ejs` - temporary stylesheet link and Fynora browser title; restored from baseline.
- `views/home.ejs` - temporary body class, Fynora brand, extra footer; restored from baseline.
- `views/p_details.ejs` - temporary body class/style link; restored from baseline. Its original cart storage key is preserved.
- `views/address.ejs` - temporary body class/style link; restored from baseline.
- `views/payment.ejs` - temporary body class/style link, Fynora Foundation text, and Razorpay merchant label; restored from baseline.
- `views/admin.ejs` - temporary body class/style link; restored from baseline.
- `views/pqr.ejs` - temporary style link, Fynora checkout branding/text mark; restored from baseline.
- `routes/admin.js` - temporary Basic Auth realm label `Fynora Admin`; restored to `Flipkart Admin` from the original Git baseline.
- `public/css/experiment.css` - temporary warm and then monochrome shared redesign; deleted after restoring the original page stylesheets.
- `design-experiment/original/views/` - exact copies of all 8 baseline views/includes, retained for future recovery.
- `design-experiment/original/public/css/` - exact copies of all 4 baseline stylesheets, retained.
- `design-experiment/original/public/js/script.js` - exact baseline home script, retained.
- `AGENTS.md` - project guidance was added and updated during the experiments; it now describes the restored original design.
- `design-experiment/README.md` - experiment notes; now points to the baseline reference and is retained as history.
- `design-experiment/ORIGINAL_DESIGN.md` - detailed baseline design reference, retained.
- `DESIGN_CHANGELOG.md` - this full baseline, experiment, restoration, and file-change record.

### Files restored from the original snapshot

- `views/address.ejs`
- `views/admin.ejs`
- `views/home.ejs`
- `views/includes/head.ejs`
- `views/includes/related.ejs`
- `views/p_details.ejs`
- `views/payment.ejs`
- `views/pqr.ejs`
- `public/css/address.css`
- `public/css/admin.css`
- `public/css/p_details.css`
- `public/css/style.css`
- `public/js/script.js`

## 5. Functionality and project limits

The restoration uses the original functionality without adding new flows. Existing behavior includes product listing/details, the gallery/size/favorite UI, a browser-local-storage cart quantity counter, address-to-payment navigation, server-priced Razorpay order creation and signature verification, and Basic Auth protected JSON catalog management.

The baseline project does not contain consumer registration/login, a database-backed cart/order store, a standalone cart page, working product search, or category-based product filtering. The home search field and category links are presentation controls (categories switch their active state); the address form passes product ID but does not persist the other address fields. These capabilities were not present in the original implementation and were not introduced or removed by this restoration.

## 6. Verification against baseline

- All 13 restored view/CSS/JS files match the preserved snapshot by Git blob hash and match commit `8d9ef92` exactly.
- `views/`, `public/css/`, `public/js/`, `routes/admin.js`, `itemData/`, and `public/photoes/` have no differences from baseline commit `8d9ef92`.
- EJS rendering passed for `home.ejs`, `p_details.ejs`, `address.ejs`, `payment.ejs`, `admin.ejs`, and the legacy `pqr.ejs` view.
- Local HTTP smoke checks passed: `/`, `/product/1`, `/address?productId=1`, `/address/payment?productId=1`, and `/success` returned 200; `/admin/` returned the expected 401 Basic Auth challenge.
- The four original CSS endpoints returned 200, and `/css/experiment.css` returned 404 after removal. No Fynora branding or experiment stylesheet link remains in active website files.
- Responsive desktop/mobile CSS was restored byte-for-byte from the original implementation; no new styles were introduced.
