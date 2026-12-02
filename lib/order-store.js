const fs = require("fs");
const path = require("path");

const ordersPath = path.join(__dirname, "..", "itemData", "orders.json");

function readOrders() {
  if (!fs.existsSync(ordersPath)) return [];
  const parsed = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
  return Array.isArray(parsed.orders) ? parsed.orders : [];
}

function writeOrders(orders) {
  const tempPath = `${ordersPath}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify({ orders }, null, 2)}\n`, "utf8");
  fs.renameSync(tempPath, ordersPath);
}

function findByRazorpayOrderId(id) {
  return readOrders().find(order => order.razorpayOrderId === id);
}

function create(order) {
  const orders = readOrders();
  orders.push(order);
  writeOrders(orders);
  return order;
}

function markPaid(razorpayOrderId, paymentId) {
  const orders = readOrders();
  const order = orders.find(entry => entry.razorpayOrderId === razorpayOrderId);
  if (!order) return null;
  if (order.status !== "paid") {
    order.status = "paid";
    order.razorpayPaymentId = paymentId;
    order.paidAt = new Date().toISOString();
    writeOrders(orders);
  }
  return order;
}

module.exports = { create, findByRazorpayOrderId, markPaid };
