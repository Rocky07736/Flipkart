const express = require("express");
const app = express();

const path = require("path");

require("dotenv").config();

const paymentRoutes = require("./routes/payment");

const port = process.env.PORT || 8080;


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

    res.render("home.ejs", {
        data: pCategory
    });

});



// ======================
// PRODUCT DETAILS
// ======================
app.get("/product/:id", (req, res) => {

    const pdetails =
        require("./itemData/p_details.json");

    const pCategory =
        require("./itemData/item.json");

    const id =
        parseInt(req.params.id);

    const product =
        pdetails.AllDeta.find(
            item => item.id === id
        );

    if (!product) {

        return res.send(
            "Product not found"
        );

    }

    res.render("p_details", {
        product,
        relatedProducts: pCategory.product_list
    });

});


// ======================
// ADDRESS PAGE
// ======================
app.get("/address", (req, res) => {
    const id = Number.parseInt(req.query.productId, 10);
    const product = require("./itemData/p_details.json").AllDeta.find(item => item.id === id);
    if (!product) return res.status(404).send("Product not found");
    res.render("address.ejs", { product });

});



// ======================
// PAYMENT PAGE
// ======================
app.get("/address/payment", (req, res) => {
    const id = Number.parseInt(req.query.productId, 10);
    const product = require("./itemData/p_details.json").AllDeta.find(item => item.id === id);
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
