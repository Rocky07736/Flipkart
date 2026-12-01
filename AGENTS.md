# Project guide

## Stack and structure

- This is a CommonJS Node.js application using Express 5 and EJS. Start it with `npm start` (`node app.js`) or `npm run dev` (`nodemon app.js`).
- `app.js` configures middleware, static assets, EJS views, page routes, and the server. `routes/payment.js` owns Razorpay order creation and payment-signature verification. `routes/admin.js` protects and implements catalog management. `lib/product-store.js` reads and writes the product catalog.
- `views/` contains the home, product details, address, payment, admin, and legacy QR checkout (`pqr.ejs`) pages. Shared EJS partials are in `views/includes/`.
- `public/css/` has page stylesheets (`style.css`, `p_details.css`, `address.css`, `admin.css`). The home category navigation behavior and sale timer are in `public/js/script.js`; product details and admin behavior are currently inline in their EJS templates.
- `public/photoes/` is the existing image directory (spelling is intentional and used in URLs). `itemData/p_details.json` is the live catalog. `itemData/item.json` supplies home banners; its older `product_list` data is not the live product listing. The home and related-product cards are built from `p_details.json` via `product-store.toListingProduct()`.
- `render.yaml` configures Render deployment. Keep credentials in environment variables; `.env` is local and ignored. `.env.example` documents `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `RAZORPAY_KEY_ID`, and `RAZORPAY_KEY_SECRET`. Never put secret values in source or documentation.

## Existing UI conventions

- The restored storefront brand is Flipkart. Its original interface uses Arial, blue `#2874f0`, pale blue-gray backgrounds (`#f3f6fb` / `#f1f3f6`), dark text (`#17202f` / `#212121`), green sale accents, and yellow purchase actions (`#ffd500` / `#FEC200`). See `DESIGN_CHANGELOG.md` and `design-experiment/ORIGINAL_DESIGN.md` for the full baseline reference.
- Keep the storefront responsive. The home page has a dark radial service masthead, sticky search, synchronized category icon/name rows, swipeable banners, deal timer, and image-led product cards in a two-column mobile / four-column desktop grid. Product detail has a swipeable image gallery, size choices, offer pricing, horizontally scrolling similar items, accordions, and fixed bottom purchase actions.
- Address and payment use narrow white checkout surfaces on pale backgrounds; payment uses a product/order summary and fixed bottom action. Admin uses a pale blue header and white catalog panels with blue focus/link and yellow save states, collapsing to one column on smaller screens.
- Preserve established page-specific stylesheets and class naming patterns. Reuse existing Font Awesome CDN usage and the current page layout conventions unless the task calls for a broader redesign. Keep accessible labels/alt text for controls and images.

## Data and behavior conventions

- Product records use numeric `id`, `image1`–`image3`, numeric `price` and `originalPrice`, `discount`, and `description`, with optional `title`, `brand`, `category`, `sku`, `stock`, and `delivery`. When adding product features, account for older records that lack optional fields and `title`.
- Local product images are filenames under `/photoes/`; externally hosted product images may be HTTP(S) URLs. Use the same URL resolution convention already used by the templates.
- Admin writes the JSON catalog and uploaded images to disk. Payment order amounts are derived server-side from catalog price and requested quantity; preserve that trust boundary and verify Razorpay signatures server-side.
- The address form currently passes `productId` to payment; do not assume its other fields are persisted. The cart is currently a browser-local-storage item count on product detail, not a server-side cart or checkout source.

## Change history context

- Recent commits introduced the protected product admin, refreshed storefront/product/checkout styling, added sticky home category navigation, and prepared Render deployment/product checkout updates. Preserve those current flows when extending the app.
- `pqr.ejs` and the `product_list` section of `item.json` are legacy/static content; do not mistake them for the active product/checkout data flow.
