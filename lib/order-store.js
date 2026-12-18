const fs = require("fs");
const path = require("path");

const ordersPath = process.env.ORDERS_PATH || path.join(__dirname, "..", "itemData", "orders.json");

// Keep the existing single-writer JSON store for legacy deployments.
const db = ordersPath.endsWith(".sqlite") ? new (require("node:sqlite").DatabaseSync)(ordersPath) : null;
if (db) db.exec(`
  PRAGMA synchronous=FULL;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, body TEXT NOT NULL, reference TEXT UNIQUE,
    checkoutKey TEXT UNIQUE, bankReference TEXT UNIQUE, revision INTEGER NOT NULL
  );
`);

function readOrders() {
  if (db) return db.prepare("SELECT body, revision FROM orders ORDER BY rowid").all().map(row =>
    ({...JSON.parse(row.body),revision:row.revision}));
  if (!fs.existsSync(ordersPath)) return [];
  const parsed = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
  if (!Array.isArray(parsed.orders)) throw Error("Invalid order store");
  return parsed.orders;
}

function writeOrders(orders) {
  if (db) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const save = db.prepare(`INSERT INTO orders VALUES(?,?,?,?,?,1)
        ON CONFLICT(id) DO UPDATE SET body=excluded.body,bankReference=excluded.bankReference,
        revision=orders.revision+1 WHERE orders.revision=?`);
      for (const {revision=0,...order} of orders) {
        const body = JSON.stringify(order);
        if (db.prepare("SELECT body FROM orders WHERE id=?").get(order.id)?.body === body) continue;
        const result = save.run(order.id,body,order.reference||null,order.checkoutKey||null,
          order.utr||order.claim||null,revision);
        if (!result.changes) throw Error("Order changed during checkout");
      }
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
    return;
  }
  const tempPath = `${ordersPath}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify({ orders }, null, 2)}\n`, "utf8");
  fs.renameSync(tempPath, ordersPath);
}

function create(order) {
  const orders = readOrders();
  const prior = order.checkoutKey && orders.find(item => item.checkoutKey === order.checkoutKey);
  if (prior) {
    if (prior.amount !== order.amount || JSON.stringify(prior.items) !== JSON.stringify(order.items))
      throw Object.assign(Error("Checkout changed. Open a new checkout."),{status:409});
    return prior;
  }
  orders.push(order);
  writeOrders(orders);
  return order;
}

module.exports = { readOrders, create, writeOrders };
