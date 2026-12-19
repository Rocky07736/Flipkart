const express = require("express");
const app = express();

const path = require("path");
const crypto = require("crypto");


require("dotenv").config();

const adminRoutes = require("./routes/admin");
const productStore = require("./lib/product-store");
const { normalizeItems } = require("./lib/cart-checkout");
const orderStore = require("./lib/payment-store");
const { getSizing } = require("./lib/product-sizing");

const port = process.env.PORT || 8080;

// Render terminates HTTPS at its proxy. Trust only the nearest proxy so
// req.secure and forwarded protocol information reflect the public request.
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((req, res, next) => {
    if (/^[a-f0-9]{40}$/.test(process.env.RENDER_GIT_COMMIT || "")) res.set("X-Store-Revision", process.env.RENDER_GIT_COMMIT.slice(0, 12));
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

const upi = require("./lib/upi");
const payments = require("./routes/youpi");
app.use((req,res,next) => {
    if (process.env.NODE_ENV === "production" && !req.secure && req.path !== "/")
        return res.status(403).send("HTTPS required");
    next();
});
app.use("/youpi", payments.router);
app.use("/admin", payments.limit(120), adminRoutes);
app.post(["/cart/checkout","/address/payment"],payments.limit(20),(req,res,next)=>{
    if (!upi.directEnabled()) return next();
    upi.requireLocalOwner(req,res,next);
});

async function renderCheckout(req,res,checkout,product) {
    if (!Number.isSafeInteger(checkout.amount) || checkout.amount <= 0) throw Error('Invalid total');
    const customer = await upi.live(req);
    const direct = upi.directEnabled() || customer;
    const key = req.body.checkoutKey;
    if ((direct || process.env.ORDER_DATABASE_URL || key) && (typeof key !== "string" || !/^[a-f0-9-]{36}$/.test(key)))
        return res.status(400).send("Reopen checkout to start a payment.");
    const reference = crypto.randomUUID().replaceAll("-","");
    let delivery;
    if (customer) {
        if (req.get("origin") !== "https://"+req.get("host")) return res.sendStatus(403);
        if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(key))
            return res.status(400).send("Reopen checkout to start a payment.");
        if (req.path === "/cart/checkout" && !req.body.fullname) {
            preventCheckoutCaching(res);
            return res.render("address.ejs",{cartItems:req.body.items,checkoutKey:key,
                addressInput:{},validationMessage:""});
        }
        try { delivery = readDeliveryAddress(req.body); }
        catch (error) { return res.status(400).send(error.message); }
    }
    const order = await orderStore.create({
        checkoutKey:key, reference,
        ...(customer && {customer:true,delivery}),
        ...(direct && {provider:"direct",paymentId:reference,payee:process.env.UPI_ID,
            payeeName:process.env.UPI_MERCHANT_NAME,mcc:process.env.UPI_MCC,expiresAt:new Date(Date.now()+600000).toISOString()}),
        id: crypto.randomUUID(), gateway:"youpi", method:"MANUAL_UPI", items:checkout.items, amount:checkout.amount,
        status:"pending_payment", createdAt:new Date().toISOString()
    });
    preventCheckoutCaching(res);
    if (customer) res.cookie("__Host-order-"+order.id,key,{
        secure:true,httpOnly:true,sameSite:"lax",path:"/",maxAge:7*86400000
    });
    res.render("checkout.ejs", { checkout, order, product, checkoutLinks:getCheckoutLinks(),
        merchantName:process.env.UPI_MERCHANT_NAME, enabled:order.provider === "direct" ? direct : require("./lib/youpi").configured() });
}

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
    const products = productStore.readProducts().filter(product => product.listingType === "minutes" || product.listingType === "both");
    const minutesProducts = products.map(sourceProduct => ({
        ...productStore.toListingProduct(sourceProduct),
        Delivery: sourceProduct.delivery || "Delivery in minutes"
    }));
    res.render("home.ejs", {
        isMinutes: true,
        data: {
            banner: [{ image: "rocky-minutes.svg" }],
            product_list: minutesProducts,
            sections: minutesProducts.length ? [{ title: "Shop in Minutes", products: minutesProducts }] : []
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

    const isMinutesProduct = product.listingType === "minutes" || product.listingType === "both";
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
    preventCheckoutCaching(res);
    res.render("cart.ejs", { products, checkoutKey:crypto.randomUUID() });
});

app.post("/cart/checkout", (req, res) => {
    try {
        const submittedItems = JSON.parse(req.body.items || "[]");
        const checkout = normalizeItems(submittedItems, productStore.readProducts());
        const product = checkout.items.length === 1 ? productStore.readProducts().find(item => item.id === checkout.items[0].productId) : null;
        return renderCheckout(req,res,checkout,product);
    } catch (error) {
        res.status(400).send(error.message || "Your cart could not be checked out.");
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
        preventCheckoutCaching(res);
        res.render("order-summary.ejs", { checkout, product, address, checkoutKey:crypto.randomUUID() });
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

app.post("/address/payment", (req, res) => {
    const id = Number.parseInt(req.body.productId, 10);
    const products = productStore.readProducts();
    const product = products.find(item => item.id === id);
    if (!product) return res.status(404).send("Product not found");
    try {
        const checkout = normalizeItems([{ productId: id, quantity: Math.max(1, Number.parseInt(req.body.quantity, 10) || 1), variant: req.body.variant || "" }], products);
        return renderCheckout(req,res,checkout,product);
    } catch (error) { res.status(400).send(error.message); }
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

app.get("/success", async (req, res) => {
    const order = await orderStore.find(req.query.orderId);
    if (order?.status !== "paid" || (order.customer && !upi.owns(req,order)) ||
        order.checkoutKey?.startsWith("admin-upi-")) return res.status(404).send("Payment confirmation could not be found.");
    res.send(`Payment confirmed. Order ${order.id}`);
});

// ======================
// SERVER
// ======================

app.use((error,req,res,next)=>{
    if (res.headersSent) return next(error);
    if (error.status === 409) return res.status(409).send("Order conflict. Check your existing order.");
    if (error.status === 503) return res.status(503).send("Order storage unavailable. Do not pay again.");
    res.status(error.status === 400 ? 400 : 500).send("Unable to process request.");
});

module.exports = app;
if (require.main === module) app.listen(port, () => {

    console.log(
        `Port listening on ${port}`
    );

});
