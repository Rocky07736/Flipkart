# Original website design reference

This is the design reference for the site as it was immediately before the temporary redesign experiments. The exact original EJS, CSS, and browser-script files are preserved in `design-experiment/original/`; use those snapshots for pixel-level restoration. This document records the layout and visual system to guide future work that needs to match the old site.

## Shared visual language

- Typeface: Arial / sans-serif across the storefront, checkout, and admin.
- Main commerce blue: `#2874f0`; blue link: `#245fc1`.
- Main body backgrounds: `#f3f6fb` and `#f1f3f6`; some older product styling used `#f0f0f0`.
- Main text: `#17202f` / `#212121`; secondary text: `#667085`, `#878787`, and related gray shades.
- Sale and confirmation green: `#388e3c`, `#138a54`, and `#16804c`; the older home category highlight used `#00a86b`.
- Purchase yellow: `#ffd500` (hover `#f2c900`) on address/admin, with `#FEC200` on product purchase and `#ffc928` on the SuperCoins icon.
- Older QR checkout retained a blue `#2874f0` header and orange `#fb641b` order button.
- Surfaces were mostly white cards with pale gray borders, restrained shadows, and medium rounded corners. Font Awesome supplied icons.

## Home page

- The final pre-experiment masthead was a dark radial gradient (`#403154` through `#101116` to `#08090b`) with four service shortcut tiles. The Flipkart tile was yellow, secondary tiles were white, and delivery/rewards controls were dark.
- A large white search field sat in a sticky near-black tool strip. Under it, a compact dark icon row and a separate dark-to-green category-name rail stayed horizontally synchronized. The active category used a green underline.
- Featured banners were wide, swipeable images with a roughly 2:1 aspect ratio and rounded corners. A white Deals Of The Day panel paired a countdown with a green Sale is Live state.
- Trending products appeared in white cards with large edge-to-edge product imagery, heart badges, product name/description, green discount, struck-through old price, current price, and delivery text.
- Product cards used a two-column grid on mobile and four columns at desktop widths. The banner, search, and category rails had specific compact mobile sizing.

## Product details

- The page used a pale gray/blue background, white content surfaces, and a compact sticky header with back, search, and cart controls.
- Product imagery appeared in a large swipeable gallery with pagination dots and floating favorite/share/rating controls. Size choices were outlined chips; the selected size and links used commerce blue.
- Product brand/title and offer pricing followed the gallery. Discount/savings used green, old price was muted and struck through, and similar items appeared in a horizontal card rail.
- Product highlights, details, and reviews were expandable accordion rows. A fixed white bottom bar held Add to cart and a bright yellow Buy now button.
- At wider widths, the content was constrained to a centered page and gallery; on phones the gallery and content stacked with the purchase bar remaining fixed.

## Address entry

- A narrow, centered white form surface (about 400px wide) sat on `#f3f6fb`. Its 56px sticky blue header contained back navigation, title, search, and cart icons.
- Inputs used subtle gray borders with blue focus rings. Pincode/location and state/city controls appeared in paired rows. Home/Work choices used blue selected styling; the full-width Save Address action was yellow.

## Order summary and payment

- The active Razorpay order summary was a centered white checkout surface (max-width about 640px) on `#f1f3f6`, with a white 72px title bar.
- A compact product summary included the product image, hot-deal label, title, description, price comparison, delivery, and quantity control. Separate white sections held email, donation choices, fee note, and price details.
- Prices used black/gray text with green savings. A fixed white bottom bar showed the total and a yellow `#FEC200` Continue action. Razorpay checkout was opened from this action; UPI was emphasized in its payment-method configuration and the merchant name used the site brand.
- The older, still-present `pqr.ejs` QR page used a blue header, two card columns on desktop, QR instructions/price details, and an orange I Have Paid button; it stacked on phones.

## Admin

- The catalog admin used an `#f3f6fb` background, pale blue `#d5edfc` masthead, blue `#2874f0` marks/links/focus states, and white editor/catalog panels.
- The desktop layout placed a wider product editor beside the inventory list. Product fields used a two-column grid, images used three side-by-side upload cards, and save used yellow. At 900px the editor/catalog stacked; at 560px image upload cards stacked too.

## Exact restoration source

Restore the files under `design-experiment/original/views/`, `design-experiment/original/public/css/`, and `design-experiment/original/public/js/` to the matching active directories. Then remove the experiment stylesheet links and `public/css/experiment.css`. The baseline contains the old brand text and visual treatments by design.
