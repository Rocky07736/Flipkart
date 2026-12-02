const express = require("express");
const app = express();

const path = require("path");

require("dotenv").config();

const paymentRoutes = require("./routes/payment");
const adminRoutes = require("./routes/admin");
const productStore = require("./lib/product-store");
const { normalizeItems } = require("./lib/cart-checkout");
const orderStore = require("./lib/order-store");

const port = process.env.PORT || 8080;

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
// PAYMENT ROUTES
// ======================

app.use("/", paymentRoutes);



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
        relatedProducts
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

app.post("/cart/checkout", (req, res) => {
    try {
        const submittedItems = JSON.parse(req.body.items || "[]");
        const checkout = normalizeItems(submittedItems, productStore.readProducts());
        res.render("cart-checkout.ejs", {
            key_id: process.env.RAZORPAY_KEY_ID,
            items: checkout.items,
            amount: checkout.amount,
            mrp: checkout.mrp
        });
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
    res.render("address.ejs", { product });

});



// ======================
// PAYMENT PAGE
// ======================
app.get("/address/payment", (req, res) => {
    const id = Number.parseInt(req.query.productId, 10);
    const product = productStore.readProducts().find(item => item.id === id);
    if (!product) return res.status(404).send("Product not found");
    res.render("payment.ejs", { key_id: process.env.RAZORPAY_KEY_ID, product });

});



// ======================
// SUCCESS PAGE
// ======================

app.get("/success", (req, res) => {
    const order = orderStore.readOrders().find(item => item.id === req.query.orderId && item.status === "paid");
    if (!order) return res.status(404).send("Payment confirmation could not be found.");
    res.send(`Payment confirmed. Order ${order.id}`);
});

app.get("/success", (req, res) => {

    res.send(
        "Payment Successful ✅"
    );

});

// ======================
// SERVER
// ======================

app.listen(port, () => {

    console.log(
        `Port listening on ${port}`
    );

});
