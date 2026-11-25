const express = require("express");
const app = express();

const path = require("path");

require("dotenv").config();

const paymentRoutes = require("./routes/payment");
const adminRoutes = require("./routes/admin");
const productStore = require("./lib/product-store");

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

    const products = productStore.readProducts().map(productStore.toListingProduct);

    res.render("home.ejs", {
        data: { ...pCategory, product_list: products }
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

    const relatedProducts = productStore.readProducts().map(productStore.toListingProduct);

    res.render("p_details", {
        product,
        relatedProducts
    });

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
