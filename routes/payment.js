const express = require("express");
const crypto = require("crypto");
require("dotenv").config();

const Razorpay = require("razorpay");
const productStore = require("../lib/product-store");
const orderStore = require("../lib/order-store");
const { normalizeItems } = require("../lib/cart-checkout");

const router = express.Router();
const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });

function getCheckoutItems(body) {
  const products = productStore.readProducts();
  if (Array.isArray(body.items)) return normalizeItems(body.items, products);
  const productId = Number(body.productId);
  const quantity = body.quantity === undefined ? 1 : Number(body.quantity);
  return normalizeItems([{ productId, quantity, variant: body.variant }], products);
}

router.post("/api/create-order", async (req, res) => {
  try {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ success: false, message: "Razorpay is not configured on the server." });
    }
    const checkout = getCheckoutItems(req.body || {});
    const order = await razorpay.orders.create({
      amount: checkout.amount,
      currency: "INR",
      receipt: `receipt_${Date.now()}`
    });
    if (Number(order.amount) !== checkout.amount || order.currency !== "INR") {
      throw new Error("Razorpay returned an unexpected order amount.");
    }

    orderStore.create({
      id: crypto.randomUUID(),
      razorpayOrderId: order.id,
      amount: checkout.amount,
      currency: "INR",
      status: "pending",
      items: checkout.items,
      createdAt: new Date().toISOString()
    });

    return res.status(200).json({ success: true, order_id: order.id, amount: order.amount, currency: order.currency });
  } catch (error) {
    const status = /cart|product|quantity|available/i.test(error.message) ? 400 : 502;
    console.error("CREATE ORDER ERROR:", error.message || "Unknown Razorpay error");
    return res.status(status).json({ success: false, message: status === 400 ? error.message : "Razorpay could not create the order. Please try again." });
  }
});

router.post("/api/verify-payment", async (req, res) => {
  try {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
    if (typeof orderId !== "string" || typeof paymentId !== "string" || typeof signature !== "string") {
      return res.status(400).json({ success: false, message: "Missing payment verification details." });
    }
    const order = orderStore.findByRazorpayOrderId(orderId);
    if (!order) return res.status(404).json({ success: false, message: "Payment order was not found." });

    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
      .update(`${orderId}|${paymentId}`).digest("hex");
    const expectedBuffer = Buffer.from(expected, "hex");
    const signatureBuffer = Buffer.from(signature, "hex");
    if (signatureBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
      return res.status(400).json({ success: false, message: "Payment signature verification failed." });
    }

    if (order.status === "paid") {
      return res.status(200).json({ success: true, message: "Payment already confirmed.", order_id: order.id });
    }

    const payment = await razorpay.payments.fetch(paymentId);
    if (payment.order_id !== orderId || payment.amount !== order.amount || payment.currency !== order.currency || payment.status !== "captured") {
      return res.status(409).json({ success: false, message: "Payment has not been captured for the expected order amount." });
    }

    const paidOrder = orderStore.markPaid(orderId, paymentId);
    return res.status(200).json({ success: true, message: "Payment confirmed.", order_id: paidOrder.id });
  } catch (error) {
    console.error("VERIFY PAYMENT ERROR:", error.message || "Unknown verification error");
    return res.status(502).json({ success: false, message: "Could not confirm payment with Razorpay. Please contact support before retrying." });
  }
});

module.exports = router;
