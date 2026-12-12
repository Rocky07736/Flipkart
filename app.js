const express = require("express");
const app = express();

const path = require("path");
const crypto = require("crypto");
const QRCode = require("qrcode");

require("dotenv").config();

const adminRoutes = require("./routes/admin");
const productStore = require("./lib/product-store");
const { normalizeItems } = require("./lib/cart-checkout");
const orderStore = require("./lib/order-store");
const { getSizing } = require("./lib/product-sizing");

const port = process.env.PORT || 8080;

// Render terminates HTTPS at its proxy. Trust only the nearest proxy so
// req.secure and forwarded protocol information reflect the public request.
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    if (req.secure) res.set("Strict-Transport-Security", "max-age=31536000");
    next();
});

function preventCheckoutCaching(res) {
    res.set({
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
        Expires: "0"
    });
}

function publicHttpsUrl(value) {
    try {
        const url = new URL(String(value || ""));
        return url.protocol === "https:" && !url.username && !url.password ? url.toString() : "";
    } catch {
        return "";
    }
}

function getCheckoutLinks() {
    const email = String(process.env.SUPPORT_EMAIL || "").trim();
    const supportEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `mailto:${email}` : "";
    return {
        privacyUrl: publicHttpsUrl(process.env.PRIVACY_URL),
        termsUrl: publicHttpsUrl(process.env.TERMS_URL),
        refundUrl: publicHttpsUrl(process.env.REFUND_URL),
        supportUrl: publicHttpsUrl(process.env.SUPPORT_URL) || supportEmail
    };
}

function getStoredPendingOrder(orderId) {
    if (typeof orderId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
        throw new Error("Invalid order reference.");
    }
    const order = orderStore.readOrders().find(item => item.id === orderId);
    if (!order || order.status !== "pending_payment" || !Number.isSafeInteger(order.amount) || order.amount <= 0) {
        throw new Error("Pending order could not be found.");
    }
    return order;
}

function getUpiConfig() {
    const upiId = String(process.env.UPI_ID || "").trim();
    const merchantName = String(process.env.UPI_MERCHANT_NAME || "").trim();
    if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId) || !merchantName || merchantName.length > 80 || /[\u0000-\u001f\u007f]/.test(merchantName)) {
        throw new Error("UPI_ID and UPI_MERCHANT_NAME must be configured before accepting UPI payments.");
    }
    return { upiId, merchantName };
}

async function createOrderPayment(orderId, { upiId, merchantName }) {
    const order = getStoredPendingOrder(orderId);
    const createdAt = Date.parse(order.createdAt);
    const expiresAt = new Date((Number.isFinite(createdAt) ? createdAt : Date.now()) + 10 * 60 * 1000).toISOString();
    const params = new URLSearchParams({
        pa: upiId,
        pn: merchantName,
        am: (order.amount / 100).toFixed(2),
        cu: "INR",
        tr: order.id.replace(/-/g, ""), // Keep the unique order reference within UPI's 35-character limit.
        tn: "Order payment"
    });
    const upiPaymentUri = `upi://pay?${params.toString()}`;
    const qrDataUrl = await QRCode.toDataURL(upiPaymentUri, {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 148
    });
    return { upiPaymentUri, qrDataUrl, merchantName, upiId, expiresAt };
}

app.use("/admin", adminRoutes);


// ======================
// MIDDLEWARE
// ======================

app.use(express.json());

app.use(express.urlencoded({
    extended: true
}));



// STATIC FILES
app.use(express.static(
    path.join(__dirname, "public")
));



// VIEW ENGINE
app.set("view engine", "ejs");

app.set("views",
    path.join(__dirname, "views")
);




// ======================
// HOME PAGE
// ======================

app.get("/", (req, res) => {

    const pCategory =
        require("./itemData/item.json");

    const products = productStore.readProducts()
        .filter(product => product.listingType !== "minutes")
        .map(productStore.toListingProduct);

    res.render("home.ejs", {
        data: { ...pCategory, product_list: products },
        isMinutes: false
    });

});

app.get("/minutes", (req, res) => {
    const products = productStore.readProducts().filter(product => product.listingType === "minutes");
    const sectionsByCategory = new Map();
    products.forEach(sourceProduct => {
        const product = {
            ...productStore.toListingProduct(sourceProduct),
            Delivery: sourceProduct.delivery || "Delivery in minutes"
        };
        const title = sourceProduct.category || "Minutes essentials";
        if (!sectionsByCategory.has(title)) sectionsByCategory.set(title, []);
        sectionsByCategory.get(title).push(product);
    });
    const minutesProducts = [...sectionsByCategory.values()].flat();
    res.render("home.ejs", {
        isMinutes: true,
        data: {
            banner: [{ image: "minutes-banner.jpg" }],
            product_list: minutesProducts,
            sections: [...sectionsByCategory].map(([title, sectionProducts]) => ({ title, products: sectionProducts }))
        }
    });
});



// ======================
// PRODUCT DETAILS
// ======================
app.get("/product/:id", (req, res) => {

    const id =
        parseInt(req.params.id);

    const product =
        productStore.readProducts().find(
            item => item.id === id
        );

    if (!product) {

        return res.send(
            "Product not found"
        );

    }

    const isMinutesProduct = product.listingType === "minutes";
    const relatedProducts = productStore.readProducts()
        .filter(item => (item.listingType === "minutes") === isMinutesProduct)
        .map(productStore.toListingProduct);

    res.render("p_details", {
        product,
        relatedProducts,
        sizing: getSizing(product)
    });

});

// ======================
// BROWSER CART PAGE
// ======================
app.get("/cart", (req, res) => {
    // Cart lines are keyed by catalog id; return canonical records so the UI has
    // the original image URLs, description, price and optional variant fields.
    const products = productStore.readProducts();
    res.render("cart.ejs", { products });
});

app.post("/cart/checkout", async (req, res) => {
    try {
        const upiConfig = getUpiConfig();
        const submittedItems = JSON.parse(req.body.items || "[]");
        const checkout = normalizeItems(submittedItems, productStore.readProducts());
        const order = orderStore.create({ id: crypto.randomUUID(), items: checkout.items, amount: checkout.amount, status: "pending_payment", createdAt: new Date().toISOString() });
        const product = checkout.items.length === 1 ? productStore.readProducts().find(item => item.id === checkout.items[0].productId) : null;
        const payment = await createOrderPayment(order.id, upiConfig);
        preventCheckoutCaching(res);
        res.render("checkout.ejs", { checkout, order, product, products: productStore.readProducts(), isSecure: req.secure, checkoutLinks: getCheckoutLinks(), ...payment });
    } catch (error) {
        res.status(error.message.includes("must be configured") ? 503 : 400).send(error.message || "Your cart could not be checked out.");
    }
});


// ======================
// ADDRESS PAGE
// ======================
app.get("/address", (req, res) => {
    const id = Number.parseInt(req.query.productId, 10);
    const product = productStore.readProducts().find(item => item.id === id);
    if (!product) return res.status(404).send("Product not found");
    res.render("address.ejs", {
        product,
        variant: req.query.variant || "",
        quantity: Math.max(1, Math.min(999, Number.parseInt(req.query.quantity, 10) || 1)),
        addressInput: null,
        validationMessage: ""
    });

});



// ======================
// ORDER SUMMARY AND PAYMENT PAGE
// ======================
app.post("/address/summary", (req, res) => {
    const id = Number.parseInt(req.body.productId, 10);
    const products = productStore.readProducts();
    const product = products.find(item => item.id === id);
    if (!product) return res.status(404).send("Product not found");
    try {
        const checkout = normalizeItems([{ productId: id, quantity: Math.max(1, Number.parseInt(req.body.quantity, 10) || 1), variant: req.body.variant || "" }], products);
        const address = readDeliveryAddress(req.body);
        res.render("order-summary.ejs", { checkout, product, address });
    } catch (error) {
        res.status(400).render("address.ejs", {
            product,
            variant: req.body.variant || "",
            quantity: Math.max(1, Math.min(999, Number.parseInt(req.body.quantity, 10) || 1)),
            addressInput: req.body,
            validationMessage: error.message || "Please check your address details."
        });
    }
});

app.post("/address/payment", async (req, res) => {
    const id = Number.parseInt(req.body.productId, 10);
    const products = productStore.readProducts();
    const product = products.find(item => item.id === id);
    if (!product) return res.status(404).send("Product not found");
    try {
        const upiConfig = getUpiConfig();
        const checkout = normalizeItems([{ productId: id, quantity: Math.max(1, Number.parseInt(req.body.quantity, 10) || 1), variant: req.body.variant || "" }], products);
        const order = orderStore.create({ id: crypto.randomUUID(), items: checkout.items, amount: checkout.amount, status: "pending_payment", createdAt: new Date().toISOString() });
        const payment = await createOrderPayment(order.id, upiConfig);
        preventCheckoutCaching(res);
        res.render("checkout.ejs", { checkout, order, product, products, isSecure: req.secure, checkoutLinks: getCheckoutLinks(), ...payment });
    } catch (error) { res.status(error.message.includes("must be configured") ? 503 : 400).send(error.message); }
});

function readDeliveryAddress(input) {
    const fields = ["fullname", "mobile", "pincode", "state", "city", "house", "road"];
    const address = Object.fromEntries(fields.map(key => [key, String(input[key] || "").trim().slice(0, 120)]));
    address.addressType = input.addressType === "Work" ? "Work" : "Home";
    if (!address.fullname) throw new Error("Please enter your full name.");
    address.pincode = address.pincode.replace(/\s/g, "");
    if (!/^\d{6}$/.test(address.pincode)) throw new Error("Please enter a valid 6-digit pincode.");
    if (!address.house) throw new Error("Please enter your house or building details.");
    return address;
}



// ======================
// SUCCESS PAGE
// ======================

app.get("/success", (req, res) => {
    const order = orderStore.readOrders().find(item => item.id === req.query.orderId && item.status === "paid");
    if (!order) return res.status(404).send("Payment confirmation could not be found.");
    res.send(`Payment confirmed. Order ${order.id}`);
});

// ======================
// SERVER
// ======================

app.listen(port, () => {

    console.log(
        `Port listening on ${port}`
    );

});
