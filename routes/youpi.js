const express = require("express");
const qr = require("qrcode");
const gateway = require("../lib/youpi");
const store = require("../lib/order-store");
const env = process.env;
const router = express.Router();
const starting = new Set();
const labels = {pending_payment:"Payment Pending",detected:"Payment Detected",verifying:"Verification in Progress",
  paid:"Payment Successful",failed:"Payment Failed",expired:"Payment Expired"};

function limit(max) {
  const hits = new Map();
  setInterval(() => hits.clear(),60000).unref();
  return (req,res,next) => {
    const count = (hits.get(req.ip)||0)+1;
    hits.set(req.ip,count);
    if (count > max) return res.sendStatus(429);
    next();
  };
}

router.use((req,res,next) => { res.set("Cache-Control","no-store"); next(); });
router.post("/webhook",limit(180),express.raw({type:"application/json",limit:"32kb"}),(req,res) => {
  if (!env.YOUPI_WEBHOOK_SECRET || env.YOUPI_WEBHOOK_SECRET.length < 32 ||
      !gateway.verify(req.body,req.get("X-Gateway-Signature"))) return res.sendStatus(401);
  const orders = store.readOrders();
  try { gateway.apply(orders,JSON.parse(req.body)); }
  catch { return res.sendStatus(409); }
  store.writeOrders(orders);
  res.sendStatus(200);
});

function find(id) {
  return store.readOrders().find(o => o.id === id && o.gateway === "youpi");
}

function update(id,changes) {
  const orders = store.readOrders();
  const order = orders.find(o => o.id === id);
  if (order.status === "pending_payment") {
    Object.assign(order,changes);
    store.writeOrders(orders);
  }
  return order;
}

router.post("/:id/start",limit(10),(req,res,next) => {
  if (!gateway.configured()) return res.sendStatus(503);
  if (req.get("X-Checkout") !== "1") return res.sendStatus(403);
  next();
},require("../lib/require-admin"),async (req,res) => {
  const order = find(req.params.id);
  if (!order || order.method !== "MANUAL_UPI" || order.status !== "pending_payment" || starting.has(order.id)) return res.sendStatus(409);

  starting.add(order.id);
  try {
    const session = order.paymentId ? order : await gateway.request(order,true);
    if (!order.paymentId) update(order.id,{paymentId:session.paymentId,checkoutUrl:session.checkoutUrl});
    const state = await gateway.request({...order,paymentId:session.paymentId},false);
    if (state.payeeVpa !== env.UPI_ID || state.payeeName !== env.UPI_MERCHANT_NAME ||
        session.checkoutUrl !== gateway.origin(env.YOUPI_CHECKOUT_URL)+"/checkout/"+session.paymentId)
      return res.sendStatus(409);
    res.json({url:session.checkoutUrl});
  } catch { res.sendStatus(503); }
  finally { starting.delete(order.id); }
});

router.post("/:id/utr",limit(10),express.json({limit:"1kb"}),async (req,res) => {
  if (!gateway.configured()) return res.sendStatus(503);
  if (req.get("X-Checkout") !== "1") return res.sendStatus(403);
  const order = find(req.params.id);
  const utr = req.body?.utr;
  if (typeof utr !== "string" || !/^\d{12}$/.test(utr)) return res.sendStatus(400);
  if (!order?.paymentId || order.method !== "MANUAL_UPI" || order.status !== "pending_payment")
    return res.sendStatus(409);
  try {
    if (!await gateway.submitReference(order,utr)) return res.sendStatus(409);
  } catch { return res.sendStatus(503); }
  const orders = store.readOrders();
  const current = orders.find(o => o.id === order.id);
  if (current?.paymentId !== order.paymentId) return res.sendStatus(409);
  try { gateway.recordClaim(orders,current,utr); }
  catch { return res.sendStatus(409); }
  store.writeOrders(orders);
  res.sendStatus(202);
});

router.get("/:id",limit(120),async (req,res) => {
  let order = find(req.params.id);
  if (!order) return res.sendStatus(404);
  let payment = {};
  if (order.paymentId && order.status === "pending_payment" && gateway.configured()) {
    try {
      const state = await gateway.request(order,false);
      const status = {FAILED:"failed",CANCELLED:"failed",EXPIRED:"expired",
        OBSERVED_SUCCESS:"detected",MANUAL_REVIEW:"verifying",RECONCILED:"verifying"}[state.status];
      if (status) order = update(order.id,{status});
      else if (state.status === "PROCESSING") payment.status = labels.verifying;
      else if (state.status === "ACTIVE" && state.upiUri && Date.parse(state.expiresAt)>Date.now()) {
        const uri = new URL(state.upiUri);
        const params = uri.searchParams;
        if (!params.has("cu")) params.set("cu","INR");
        if (uri.protocol !== "upi:" || uri.host !== "pay" || params.get("pa") !== env.UPI_ID ||
            params.getAll("pa").length !== 1 || params.get("cu") !== "INR" ||
            params.get("tn") !== order.id || params.getAll("am").length !== 1 || Number(params.get("am")) !== order.amount/100)
          return res.sendStatus(409);
        payment = {uri:uri.href,qr:await qr.toDataURL(uri.href),expires:state.expiresAt};
      }
    } catch { return res.sendStatus(503); }
  }
  order = find(order.id);
  res.json({status:order.method === "MANUAL_UPI" && order.status === "verifying" ? "Pending Verification" : labels[order.status],...(order.status === "pending_payment" && payment)});
});

const admin = express.Router();
admin.get("/",(req,res) => {
  const orders = store.readOrders().filter(o => o.gateway === "youpi").reverse();
  const filter = req.query.status;
  let settingsUrl;
  try { settingsUrl = gateway.origin(env.YOUPI_ADMIN_URL); } catch { /* optional */ }
  res.set("Cache-Control","no-store").render("payments",{
    labels, settingsUrl, enabled:gateway.configured(), merchant:env.UPI_MERCHANT_NAME, vpa:env.UPI_ID,
    api:env.YOUPI_API_URL, portal:env.YOUPI_CHECKOUT_URL, merchantId:env.YOUPI_MERCHANT_ID,
    orders:orders.filter(o => !filter || (filter === "pending" ?
      ["pending_payment","detected","verifying"].includes(o.status) : o.status === filter))
  });
});
admin.post("/:id",limit(15),express.urlencoded({extended:false,limit:"2kb"}),(req,res) => {
  if (req.get("origin") !== req.protocol + "://" + req.get("host") || req.body?.statement !== "checked")
    return res.sendStatus(403);
  const orders = store.readOrders();
  const order = orders.find(o => o.id === req.params.id && o.gateway === "youpi");
  if (!order || order.status === "paid") return res.sendStatus(409);
  try {
    if (req.body.amount !== (order.amount/100).toFixed(2)) throw Error();
    gateway.reconcile(orders,order,req.body.utr,order.amount,"admin");
  } catch { return res.status(409).send("Check amount, payment session and unique bank reference."); }
  store.writeOrders(orders);
  res.redirect(303,"/admin/payments");
});
module.exports = {router,admin,limit};
