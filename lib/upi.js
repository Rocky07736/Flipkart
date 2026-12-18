const qr = require("qrcode");
const env = process.env;

// Only isolated, owner-authenticated checkout on this machine can use direct UPI.
function directEnabled() {
  return !env.ORDER_DATABASE_URL && env.UPI_DIRECT_TEST === "true" && env.NODE_ENV !== "production" && !env.RENDER &&
    env.ORDERS_PATH?.endsWith(".sqlite") && /^[\w.-]{2,256}@[\w.-]{2,64}$/.test(env.UPI_ID || "") &&
    env.UPI_MERCHANT_NAME === "Rocky Kumar";
}

function requireLocalOwner(req,res,next) {
  if (!directEnabled() || !["127.0.0.1","::1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress) ||
      !["localhost","127.0.0.1","[::1]"].includes(req.hostname) ||
      (req.method === "POST" && req.get("origin") !== "http://"+req.get("host")))
    return res.sendStatus(403);
  require("./require-admin")(req,res,next);
}

async function paymentData(order, expires, source) {
  const pa = order.payee || env.UPI_ID;
  const pn = order.payeeName || env.UPI_MERCHANT_NAME;
  const tr = order.reference || order.id.replaceAll("-", "");
  if (!pa || !pn || pa !== env.UPI_ID || pn !== env.UPI_MERCHANT_NAME ||
      !/^[a-zA-Z0-9]{1,35}$/.test(tr) || !Number.isSafeInteger(order.amount) || order.amount <= 0 ||
      !(Date.parse(expires) > Date.now())) throw Error("Unavailable payment");
  const am = (order.amount / 100).toFixed(2);
  if (source) {
    const url = new URL(source);
    const p = url.searchParams;
    if (url.protocol !== "upi:" || url.host !== "pay" || p.get("pa") !== pa || p.get("pn") !== pn ||
        p.get("tn") !== order.id || p.get("am") !== am || (p.has("cu") && p.get("cu") !== "INR") ||
        (p.has("tr") && p.get("tr") !== tr) || [...p.keys()].some(k => p.getAll(k).length !== 1))
      throw Error("Gateway payment mismatch");
  }
  const params = new URLSearchParams({pa,pn,tr,tn:source ? order.id : "Order "+tr,am,cu:"INR"});
  const uri = "upi://pay?" + params.toString().replaceAll("+","%20");
  return {uri,qr:await qr.toDataURL(uri,{width:420,margin:4}),expires};
}

module.exports = {directEnabled,requireLocalOwner,paymentData};
