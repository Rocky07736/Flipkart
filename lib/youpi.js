const crypto = require("node:crypto");
const env = process.env;

function origin(value) {
  const url = new URL(value);
  if (url.origin !== value || !(url.protocol === "https:" ||
      (env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost","127.0.0.1"].includes(url.hostname)))) {
    throw Error("Invalid service origin");
  }
  return value;
}

function configured() {
  try {
    return Boolean(!env.ORDER_DATABASE_URL && env.NODE_ENV !== "production" && env.RENDER !== "true" && env.YOUPI_TEST_ENABLED === "true" && env.YOUPI_MERCHANT_ID &&
      env.YOUPI_MERCHANT_KEY && env.YOUPI_WEBHOOK_SECRET?.length >= 32 &&
      env.YOUPI_MERCHANT_KEY !== env.YOUPI_WEBHOOK_SECRET && env.UPI_ID && env.UPI_MERCHANT_NAME &&
      origin(env.YOUPI_API_URL) && origin(env.YOUPI_CHECKOUT_URL));
  } catch { return false; }
}

async function request(order, create) {
  const path = create ? "/payments" : "/checkout/" + order.paymentId + "/state";
  const response = await fetch(origin(env.YOUPI_API_URL) + "/api/v1" + path, {
    redirect: "error", signal: AbortSignal.timeout(8000),
    ...(create && {
      method: "POST",
      headers: { "Content-Type":"application/json", "X-Merchant-Id":env.YOUPI_MERCHANT_ID,
        "X-Merchant-Key":env.YOUPI_MERCHANT_KEY, "Idempotency-Key":order.id },
      body: JSON.stringify({ orderId:order.id, amount:(order.amount/100).toFixed(2), currency:"INR", method:"MANUAL_UPI" })
    })
  });
  if (!response.ok) throw Error("Gateway unavailable");
  const data = await response.json();
  if (data.orderId !== order.id || String(data.amountPaise) !== String(order.amount) ||
      data.currency !== "INR" || typeof data.paymentId !== "string" || !/^[\w-]{8,100}$/.test(data.paymentId) ||
      (create ? data.checkoutUrl !== origin(env.YOUPI_CHECKOUT_URL) + "/checkout/" + data.paymentId :
        data.paymentId !== order.paymentId || data.method !== "MANUAL_UPI")) throw Error("Session mismatch");
  return data;
}

async function submitReference(order, utr) {
  const url = origin(env.YOUPI_API_URL) + "/api/v1/checkout/" + encodeURIComponent(order.paymentId) + "/manual-utr";
  const response = await fetch(url, {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(8000),
    headers:{"Content-Type":"application/json"}, body:JSON.stringify({utr})
  });
  if (!response.ok) return false;
  const data = await response.json();
  return data.paymentId === order.paymentId && data.orderId === order.id &&
    data.customerUtr === utr && data.status === "PENDING_VERIFICATION" &&
    data.settlementState === "PENDING_VERIFICATION";
}

function recordClaim(orders, order, utr) {
  if (order.method !== "MANUAL_UPI" || typeof utr !== "string" || !/^\d{12}$/.test(utr) ||
      (order.claim && order.claim !== utr) ||
      orders.some(other => other !== order && (other.claim === utr || other.utr === utr)))
    throw Error("Invalid or conflicting reference");
  if (order.status === "paid") return;
  order.claim = utr;
  order.claimedAt ||= new Date().toISOString();
  order.status = "verifying";
}

function verify(raw, signature) {
  if (!Buffer.isBuffer(raw) || !/^sha256=[a-f0-9]{64}$/.test(signature || "")) return false;
  const expected = crypto.createHmac("sha256", env.YOUPI_WEBHOOK_SECRET).update(raw).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"));
}

function reconcile(orders, order, utr, amount, source, bankOrderReference) {
  const matchedQR = order.customer === true && order.provider === "direct" && !order.claim &&
    ["pending_payment","expired"].includes(order.status) && !!order.reference &&
    order.reference === bankOrderReference;
  if (order.method === "MANUAL_UPI" && (source !== "admin" ||
      (!matchedQR && (order.status !== "verifying" || order.claim !== utr))))
    throw Error("Bank confirmation required");
  if (typeof utr !== "string" || !/^\d{12}$/.test(utr) || order.amount !== amount ||
      !order.paymentId || (order.utr && order.utr !== utr) ||
      orders.some(other => other !== order && other.utr === utr)) throw Error("Reference or amount conflict");
  if (order.status !== "paid") Object.assign(order, { status:"paid", utr, source, paidAt:new Date().toISOString() });
}

function apply(orders, event) {
  const order = orders.find(o => o.id === event.orderId && o.gateway === "youpi");
  if (order?.provider === "direct" || !order?.paymentId || order.paymentId !== event.paymentId || event.amountPaise !== order.amount ||
      event.currency !== "INR" || event.method !== (order.method || "UPI") || typeof event.deliveryId !== "string" ||
      !event.deliveryId || !Number.isSafeInteger(event.timestamp) || event.timestamp > Date.now()+300000 ||
      event.timestamp < Date.parse(order.createdAt)-300000) throw Error("Invalid event");
  // YouPI retries the original signed timestamp. Keep delivery IDs for the entire order lifetime.
  order.deliveries ||= [];
  if (order.deliveries.includes(event.deliveryId)) return;
  if (order.method === "MANUAL_UPI") {
    // Even a signed gateway event cannot confirm a manual bank credit.
    if (event.event === "MANUAL_REVIEW") recordClaim(orders,order,event.utr);
    else if (order.status === "pending_payment" && ["FAILED","CANCELLED","EXPIRED"].includes(event.event))
      order.status = event.event === "EXPIRED" ? "expired" : "failed";
  } else if (event.event === "RECONCILED" && event.settlementState === "RECONCILED") {
    reconcile(orders,order,event.utr,event.amountPaise,"statement");
  } else if (order.status !== "paid") {
    const next = { OBSERVED_SUCCESS:"detected", MANUAL_REVIEW:"verifying", SUCCESS:"verifying",
      FAILED:"failed", CANCELLED:"failed", EXPIRED:"expired" };
    if (Object.hasOwn(next,event.event) && (order.status === "pending_payment" ||
        ["detected","verifying"].includes(next[event.event]))) {
      order.status = next[event.event];
      if (/^\d{12}$/.test(event.utr)) {
        if (order.utr && order.utr !== event.utr) throw Error("Reference conflict");
        order.utr = event.utr;
      }
    }
  }
  order.deliveries.push(event.deliveryId);
}

module.exports = { origin, configured, request, submitReference, recordClaim, verify, apply, reconcile };
