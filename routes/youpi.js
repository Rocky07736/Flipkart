const express = require("express");
const upi = require("../lib/upi");
const gateway = require("../lib/youpi");
const store = require("../lib/payment-store");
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
router.post("/webhook",limit(180),express.raw({type:"application/json",limit:"32kb"}),async (req,res) => {
  if (!env.YOUPI_WEBHOOK_SECRET || env.YOUPI_WEBHOOK_SECRET.length < 32 ||
      !gateway.verify(req.body,req.get("X-Gateway-Signature"))) return res.sendStatus(401);
  try {
    const event = JSON.parse(req.body);
    await store.change(event.orderId,(_,orders)=>gateway.apply(orders,event));
  } catch (error) { return res.sendStatus(error.status===503 ? 503 : 409); }
  res.sendStatus(200);
});

async function find(id) {
  const order = await store.find(id);
  return order?.gateway === "youpi" ? order : undefined;
}

function update(id,changes) {
  return store.change(id,order=>{
    if (order.status === "pending_payment") Object.assign(order,changes);
  });
}

router.param("id",async (req,res,next,id)=>{
  const order = await find(id);
  if (order?.provider !== "direct") return next();
  if (order.customer) {
    if (!upi.owns(req,order)) return res.sendStatus(404);
    if (req.method === "POST" && req.get("origin") !== "https://"+req.get("host")) return res.sendStatus(403);
    if (order.status === "pending_payment" && Date.parse(order.expiresAt)<=Date.now())
      await update(id,{status:"expired"});
    return next();
  }
  upi.requireLocalOwner(req,res,()=>{
    if (order.status === "pending_payment" && Date.parse(order.expiresAt) <= Date.now())
      return Promise.resolve().then(()=>update(id,{status:"expired"})).then(()=>next(),next);
    next();
  });
});

router.post("/:id/start",limit(10),(req,res,next) => {
  if (!gateway.configured()) return res.sendStatus(503);
  if (req.get("X-Checkout") !== "1") return res.sendStatus(403);
  next();
},require("../lib/require-admin"),async (req,res) => {
  const order = await find(req.params.id);
  if (!order || order.provider === "direct" || order.method !== "MANUAL_UPI" || order.status !== "pending_payment" || starting.has(order.id)) return res.sendStatus(409);

  starting.add(order.id);
  try {
    const session = order.paymentId ? order : await gateway.request(order,true);
    if (!order.paymentId) await update(order.id,{paymentId:session.paymentId,checkoutUrl:session.checkoutUrl});
    const state = await gateway.request({...order,paymentId:session.paymentId},false);
    if (state.payeeVpa !== env.UPI_ID || state.payeeName !== env.UPI_MERCHANT_NAME ||
        session.checkoutUrl !== gateway.origin(env.YOUPI_CHECKOUT_URL)+"/checkout/"+session.paymentId)
      return res.sendStatus(409);
    res.json({url:session.checkoutUrl});
  } catch { res.sendStatus(503); }
  finally { starting.delete(order.id); }
});

router.post("/:id/utr",limit(10),express.json({limit:"1kb"}),async (req,res) => {
  if (req.get("X-Checkout") !== "1") return res.sendStatus(403);
  const order = await find(req.params.id);
  if (order?.provider !== "direct" && !gateway.configured()) return res.sendStatus(503);
  const utr = req.body?.utr;
  if (typeof utr !== "string" || !/^\d{12}$/.test(utr)) return res.sendStatus(400);
  if (order?.customer && order.claim === utr && ["paid","verifying"].includes(order.status)) return res.sendStatus(202);
  const claimable = order?.customer ? ["pending_payment","expired","verifying"] : ["pending_payment","verifying"];
  if (!order?.paymentId || order.method !== "MANUAL_UPI" || !claimable.includes(order.status) || order.status==="verifying")
    return res.sendStatus(409);
  try {
    if (order.provider !== "direct" && !await gateway.submitReference(order,utr)) return res.sendStatus(409);
  } catch { return res.sendStatus(503); }
  try {
    await store.change(order.id,(current,orders)=>{
      if (current.paymentId !== order.paymentId || !claimable.includes(current.status))
        throw Error("Payment state changed");
      gateway.recordClaim(orders,current,utr);
    });
  } catch (error) { return res.sendStatus(error.status===503 ? 503 : 409); }
  res.sendStatus(202);
});

router.get("/:id",limit(120),async (req,res) => {
  let order = await find(req.params.id);
  if (!order) return res.sendStatus(404);
  let payment = {};
  if (order.provider === "direct" && order.status === "pending_payment") {
    if (!order.customer || await upi.live(req)) payment = await upi.paymentData(order,order.expiresAt);
    else payment.paused = true;
  } else if (order.paymentId && order.status === "pending_payment" && gateway.configured()) {
    try {
      const state = await gateway.request(order,false);
      const status = {FAILED:"failed",CANCELLED:"failed",EXPIRED:"expired",
        OBSERVED_SUCCESS:"detected",MANUAL_REVIEW:"verifying",RECONCILED:"verifying"}[state.status];
      if (status) order = await update(order.id,{status});
      else if (state.status === "PROCESSING") payment.status = labels.verifying;
      else if (state.status === "ACTIVE" && state.upiUri && Date.parse(state.expiresAt)>Date.now()) {
        payment = await upi.paymentData(order,state.expiresAt,state.upiUri);
      }
    } catch { return res.sendStatus(503); }
  }
  order = await find(order.id);
  res.json({status:order.method === "MANUAL_UPI" && order.status === "verifying" ? "Pending Verification" : labels[order.status],...(order.status === "pending_payment" && payment)});
});

const admin = express.Router();
const previousTestKey = "admin-upi-one-rupee-v1";
const testKey = upi.testKey;
function canTest(req) {
  return req.secure && env.RENDER === "true" && store.storage === "PostgreSQL" &&
    env.UPI_MERCHANT_NAME?.toLowerCase() === "rocky kumar" &&
    /^[\w.-]{2,256}@[\w.-]{2,64}$/.test(env.UPI_ID || "");
}

admin.post("/test/start",limit(10),async (req,res)=>{
  if (!canTest(req) || req.get("origin") !== "https://"+req.get("host")) return res.sendStatus(403);
  const id = require("node:crypto").randomUUID();
  const reference = id.replaceAll("-","");
  const order = await store.create({
    id, checkoutKey:testKey, reference, paymentId:reference, items:[], amount:100,
    gateway:"youpi", provider:"direct", method:"MANUAL_UPI", status:"pending_payment",
    payee:env.UPI_ID, payeeName:env.UPI_MERCHANT_NAME, mcc:env.UPI_MCC, createdAt:new Date().toISOString(),
    expiresAt:new Date(Date.now()+900000).toISOString()
  });
  res.redirect(303,"/admin/payments/test/"+encodeURIComponent(order.id));
});

admin.get("/test/:id",async (req,res)=>{
  if (!canTest(req)) return res.sendStatus(403);
  const order = await store.find(req.params.id);
  if (order?.checkoutKey !== testKey || order.amount !== 100 || order.provider !== "direct" ||
      order.payee !== env.UPI_ID || order.payeeName !== env.UPI_MERCHANT_NAME) return res.sendStatus(404);
  const pending = order.status === "pending_payment" && !order.claim;
  const payment = pending && Date.parse(order.expiresAt)>Date.now()
    ? await upi.paymentData(order,order.expiresAt) : null;
  res.set("Cache-Control","no-store").render("admin-upi-test",{order,payment,pending});
});

admin.post("/test/:id/claim",limit(10),express.urlencoded({extended:false,limit:"1kb"}),async (req,res)=>{
  if (!canTest(req) || req.get("origin") !== "https://"+req.get("host")) return res.sendStatus(403);
  const utr = req.body?.utr;
  if (typeof utr !== "string" || !/^\d{12}$/.test(utr))
    return res.status(400).send("Enter the 12-digit UPI reference from your existing payment. Do not pay again.");
  const matchesTest = order => order?.checkoutKey === testKey && order.amount === 100 &&
    order.payee === env.UPI_ID && order.payeeName === env.UPI_MERCHANT_NAME;
  const review = order => res.redirect(303,"/admin/payments?status="+order.status);
  try {
    const saved = await store.change(req.params.id,(order,orders)=>{
      if (!matchesTest(order) || order.status !== "pending_payment") throw Error("Check saved test");
      gateway.recordClaim(orders,order,utr);
    });
    return review(saved);
  } catch (error) {
    if (error.status===503) return res.sendStatus(503);
    // A duplicate POST can race the original PostgreSQL update.
    const existing = await store.find(req.params.id);
    if (matchesTest(existing) && ["verifying","paid"].includes(existing.status)) {
      if (existing.claim === utr) return review(existing);
      return res.status(409).send("A different UTR is already saved. Check Payments against your bank statement. Do not pay again.");
    }
    if (matchesTest(existing) && existing.status === "pending_payment" && error.status === 409)
      return res.status(409).send("This reference may already belong to another order. Check the new bank credit. Do not pay again.");
    return res.status(409).send("Check the test status and unique 12-digit UTR. Do not pay again.");
  }
});
admin.post("/mode/live",limit(5),express.urlencoded({extended:false,limit:"1kb"}),async (req,res)=>{
  if (!canTest(req) || req.get("origin") !== "https://"+req.get("host") ||
      !["enable","pause"].includes(req.body?.mode)) return res.sendStatus(403);
  const test = await store.byKey(testKey);
  if (!upi.verified(test)) return res.sendStatus(409);
  await store.change(test.id,order=>{
    if (!upi.verified(order)) throw Object.assign(Error("Test changed"),{status:409});
    order.liveApproved = req.body.mode === "enable";
    order.modeChangedAt = new Date().toISOString();
  });
  res.redirect(303,"/admin/payments");
});
admin.get("/",async (req,res) => {
  const orders = (await store.readOrders()).filter(o => o.gateway === "youpi").reverse()
    .map(o=>o.checkoutKey === previousTestKey ? {...o,status:"reused_test"} : o);
  const filter = req.query.status;
  const test = orders.find(o=>o.checkoutKey===testKey);
  let settingsUrl;
  try { settingsUrl = gateway.origin(env.YOUPI_ADMIN_URL); } catch { /* optional */ }
  res.set("Cache-Control","no-store").render("payments",{
    verified:canTest(req) && upi.verified(test),live:canTest(req) && upi.verified(test) && test.liveApproved === true,
    canTest:canTest(req), labels:{...labels,reused_test:"Previous test · reused credit, excluded from verification"}, settingsUrl, storage:store.storage, enabled:upi.directEnabled() || gateway.configured(), merchant:env.UPI_MERCHANT_NAME, vpa:env.UPI_ID,
    api:env.YOUPI_API_URL, portal:env.YOUPI_CHECKOUT_URL, merchantId:env.YOUPI_MERCHANT_ID,
    orders:orders.filter(o => !filter || (filter === "pending" ?
      ["pending_payment","detected","verifying"].includes(o.status) : o.status === filter))
  });
});
admin.post("/:id",limit(15),express.urlencoded({extended:false,limit:"2kb"}),async (req,res) => {
  if (req.get("origin") !== req.protocol + "://" + req.get("host") || req.body?.statement !== "checked")
    return res.sendStatus(403);
  try {
    await store.change(req.params.id,(order,orders)=>{
      if (order.gateway !== "youpi" || order.status === "paid" ||
          req.body.amount !== (order.amount/100).toFixed(2)) throw Error("Invalid confirmation");
      gateway.reconcile(orders,order,req.body.utr,order.amount,"admin");
    });
  } catch (error) {
    if (error.status===503) return res.sendStatus(503);
    return res.status(409).send("Check amount, payment session and unique bank reference.");
  }
  res.redirect(303,"/admin/payments");
});
module.exports = {router,admin,limit};
