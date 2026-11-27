// routes/payment.js

const express = require("express");

require("dotenv").config();

const Razorpay = require("razorpay");

const crypto = require("crypto");
const productStore = require("../lib/product-store");

const router = express.Router();



// ======================
// RAZORPAY INSTANCE
// ======================

const razorpay = new Razorpay({

    key_id:
    process.env.RAZORPAY_KEY_ID,

    key_secret:
    process.env.RAZORPAY_KEY_SECRET,

});



// ======================
// CREATE ORDER
// ======================

router.post(

    "/api/create-order",

    async (req, res) => {

        try {

            // Resolve the price on the server; never trust a browser-supplied amount.
            const product = productStore.readProducts().find(item => item.id === Number.parseInt(req.body.productId, 10));
            const quantity = req.body.quantity === undefined ? 1 : Number(req.body.quantity);
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
                return res.status(400).json({ success: false, message: "Invalid quantity" });
            }
            const amount = product && Number(product.price) * quantity;



            console.log(
                "PRODUCT PRICE:",
                amount
            );



            // VALIDATION
            if (!amount || amount <= 0) {

                return res.status(400).json({

                    success: false,

                    message:
                    "Invalid product"

                });

            }



            // CREATE ORDER OPTIONS
            const options = {

                // RAZORPAY ACCEPTS PAISE
                amount:
                amount * 100,

                currency:
                "INR",

                receipt:
                `receipt_${Date.now()}`,

            };



            console.log(
                "RAZORPAY AMOUNT:",
                options.amount
            );



            // CREATE ORDER
            const order =
                await razorpay.orders.create(
                    options
                );



            console.log(
                "ORDER CREATED:",
                order.id
            );



            // SEND ORDER DETAILS
            res.status(200).json({

                success: true,

                order_id:
                order.id,

                amount:
                order.amount,

                currency:
                order.currency,

            });

        } catch (error) {

            const providerMessage = error && (error.error?.description || error.description);
            console.error("CREATE ORDER ERROR:", providerMessage || error.message || "Unknown Razorpay error");



            res.status(500).json({

                success: false,

                    message:
                    providerMessage || "Razorpay could not create the order. Check API key mode and connectivity.",

            });

        }

    }

);



// ======================
// VERIFY PAYMENT
// ======================

router.post(

    "/api/verify-payment",

    async (req, res) => {

        try {

            const {

                razorpay_order_id,

                razorpay_payment_id,

                razorpay_signature

            } = req.body;



            console.log(req.body);



            // GENERATE SIGNATURE
            const generated_signature =
                crypto

                .createHmac(

                    "sha256",

                    process.env
                    .RAZORPAY_KEY_SECRET

                )

                .update(

                    razorpay_order_id +
                    "|" +
                    razorpay_payment_id

                )

                .digest("hex");



            // VERIFY SIGNATURE
            if (

                generated_signature ===
                razorpay_signature

            ) {

                console.log(
                    "PAYMENT VERIFIED"
                );



                res.status(200).json({

                    success: true,

                    message:
                    "Payment Successful"

                });

            } else {

                console.log(
                    "INVALID SIGNATURE"
                );



                res.status(400).json({

                    success: false,

                    message:
                    "Payment Verification Failed"

                });

            }

        } catch (error) {

            console.log(
                "VERIFY ERROR:",
                error
            );



            res.status(500).json({

                success: false,

                message:
                "Internal Server Error"

            });

        }

    }

);



// ======================
// EXPORT ROUTER
// ======================

module.exports = router;
