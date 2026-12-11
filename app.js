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
    if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId) || !merchantName) {
        throw new Error("UPI_ID and UPI_MERCHANT_NAME must be configured before accepting UPI payments.");
    }
    return { upiId, merchantName };
}

async function createOrderPayment(orderId, { upiId, merchantName }) {
    const order = getStoredPendingOrder(orderId);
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
    return { upiPaymentUri, qrDataUrl };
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
        res.render("checkout.ejs", { checkout, order, product, products: productStore.readProducts(), ...payment });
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
    res.render("address.ejs", { product, variant: req.query.variant || "" });

});



// ======================
// PAYMENT PAGE
// ======================
app.get("/address/payment", async (req, res) => {
    const id = Number.parseInt(req.query.productId, 10);
    const products = productStore.readProducts();
    const product = products.find(item => item.id === id);
    if (!product) return res.status(404).send("Product not found");
    try {
        const upiConfig = getUpiConfig();
        const checkout = normalizeItems([{ productId: id, quantity: Math.max(1, Number.parseInt(req.query.quantity, 10) || 1), variant: req.query.variant || "" }], products);
        const order = orderStore.create({ id: crypto.randomUUID(), items: checkout.items, amount: checkout.amount, status: "pending_payment", createdAt: new Date().toISOString() });
        const payment = await createOrderPayment(order.id, upiConfig);
        res.render("checkout.ejs", { checkout, order, product, products, ...payment });
    } catch (error) { res.status(error.message.includes("must be configured") ? 503 : 400).send(error.message); }
});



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
