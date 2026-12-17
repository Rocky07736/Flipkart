const fs = require("fs");
const path = require("path");

const ordersPath = process.env.ORDERS_PATH || path.join(__dirname, "..", "itemData", "orders.json");

function readOrders() {
  if (!fs.existsSync(ordersPath)) return [];
  const parsed = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
  if (!Array.isArray(parsed.orders)) throw Error("Invalid order store");
  return parsed.orders;
}

function writeOrders(orders) {
  const tempPath = `${ordersPath}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify({ orders }, null, 2)}\n`, "utf8");
  fs.renameSync(tempPath, ordersPath);
}

function create(order) {
  const orders = readOrders();
  orders.push(order);
  writeOrders(orders);
  return order;
}

module.exports = { readOrders, create, writeOrders };
