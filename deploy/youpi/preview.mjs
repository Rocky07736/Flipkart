import {renderCheckout} from "./storefront.mjs";
import {readFileSync} from "node:fs";
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const { PREVIEW_PASSWORD: password, RENDER_EXTERNAL_URL: origin } = process.env;
const port = Number(process.env.PORT || 10000);
if (!password || password.length < 32 || !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin))
  throw Error("Preview requires a Render HTTPS origin and generated password");
delete process.env.PREVIEW_PASSWORD;
import {previewSource, validate, issue} from "./preview-config.mjs";
let storage, probe, startup, problem, source;
try {
  const selected=previewSource(process.env);
  source=selected.source;
  const url=selected.value;
  if (!url) problem="missing_YOUPI_PREVIEW_DATABASE_URL";
  else if (validate(url)) problem=validate(url);
  else {
    const {storage:create}=await import("./storage.mjs");
    try { storage=create(url); }
    catch { problem="driver_or_encoding_error"; }
  }
} catch { problem="preview_configuration_error"; }
delete process.env.YOUPI_PREVIEW_DATABASE_URL;
async function initialize() {
  if (!probe) {
    startup ??= storage.run().finally(()=>{startup=undefined;});
    probe=await startup;
  }
}
if (storage) await initialize().catch(e=>console.warn("Neon preview",issue(e)));
let paytmReady=false;
if(probe) storage.paytm().then(html=>{paytmReady=html.includes("Paytm Business")}).catch(()=>console.warn("Paytm storage unavailable"));
let trialReady=false, manual, delivery, checkoutReady=false, intentReady=false;
const keys={apiKey:process.env.PREVIEW_MERCHANT_KEY,secret:process.env.PREVIEW_WEBHOOK_SECRET};
delete process.env.PREVIEW_MERCHANT_KEY;
delete process.env.PREVIEW_WEBHOOK_SECRET;
if (probe) storage.manual().then(async value=>{
  manual=value;
  if(keys.apiKey && keys.secret) {
    delivery=await storage.deliver(keys);
    const page=await renderCheckout(keys.apiKey);
    checkoutReady=page.includes("/checkout/simulate") && !page.includes("upi://");
    intentReady=await storage.verifyIntents();
    trialReady=(await storage.trial()).includes("PhonePe merchant test");
  }
}).catch(e=>console.warn("Manual preview",issue(e)));
process.chdir(fileURLToPath(new URL("./upstream/",import.meta.url)));
Object.assign(process.env, {
  NODE_ENV:"production", YOUPI_MODE:"production", YOUPI_BIND_HOST:"127.0.0.1",
  BASE_PAYMENT_API_URL:"http://127.0.0.1:6100", BASE_CHECKOUT_URL:origin,
  CHECKOUT_PUBLIC_URL:origin, YOUPI_ALLOWED_ORIGINS:origin, YOUPI_ALLOWED_RETURN_ORIGINS:origin,
  SQLITE_DB_PATH:resolve("data/preview.sqlite"), USE_SQLITE_FALLBACK:"true",
  DEFAULT_APP_NAME:"Rocky Kumar - Test only", DEFAULT_TRUST_BADGE_TEXT:"Testing only",
  DEFAULT_FOOTER_GUARANTEE:"Experimental preview. Do not send money."
});
const {startServer}=await import("./upstream/apps/payment-api/src/index.js");
const {startCheckoutServer}=await import("./upstream/apps/checkout-portal/src/index.js");
await startServer(6100);
await startCheckoutServer(7000);
const expected = Buffer.from("Basic "+Buffer.from("preview:"+password).toString("base64"));
const health = async path => {
  const r = await fetch("http://127.0.0.1:7000"+path,{signal:AbortSignal.timeout(3000)});
  if (!r.ok || (await r.json()).status !== "UP") throw Error("Service unavailable");
};
http.createServer(async (req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Preview-Version","paytm-4");
  if (req.url === "/health" && req.method === "GET") {
    try {
      await Promise.all([health("/health"),health("/api/v1/health")]);
      res.end("OK");
    } catch { res.writeHead(503).end("Unavailable"); }
    return;
  }
  // Expose only the startup probe outcome. No public request triggers a DB query.
  if (req.url === "/ready" && req.method === "GET") {
    res.writeHead(probe?.simulation && probe.status==="CANCELLED" && probe.queuedEvents===1 ? 204 : 503).end();
    return;
  }
  if (req.url === "/ready/manual" && req.method === "GET") return res.writeHead(manual ? 204 : 503).end();
  if (req.url === "/ready/delivery" && req.method === "GET") return res.writeHead(delivery ? 204 : 503).end();
  if(req.url==="/ready/checkout" && req.method==="GET") return res.writeHead(checkoutReady ? 204 : 503).end();
  if(req.url==="/ready/intent" && req.method==="GET") return res.writeHead(intentReady ? 204 : 503).end();
  if(req.url==="/ready/paytm" && req.method==="GET") return res.writeHead(paytmReady ? 204 : 503).end();
  if(req.url==="/ready/trial" && req.method==="GET") return res.writeHead(trialReady ? 204 : 503).end();
  const auth=Buffer.from(req.headers.authorization || "");
  if (auth.length !== expected.length || !timingSafeEqual(auth,expected)) {
    res.writeHead(401,{"WWW-Authenticate":'Basic realm="YouPI preview"'}).end();
    return;
  }
  if(req.method==="GET" && ["/qr-check","/qr-reader.js","/qr-check.js"].includes(req.url)){
    const html=req.url==="/qr-check";
    const file=html?"qr-check.html":req.url==="/qr-reader.js"?"node_modules/jsqr/dist/jsQR.js":"qr-check.js";
    try{
      const body=readFileSync(new URL(file,import.meta.url));
      res.writeHead(200,{"Content-Type":html?"text/html; charset=utf-8":"application/javascript",
        "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
        "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}).end(body);
    } catch {res.writeHead(503).end();}
    return;
  }
  if(["/paytm-test","/paytm-retry","/paytm-fresh"].includes(req.url) && req.method==="GET"){
    try{
      const html=await storage.paytm(undefined,req.url!=="/paytm-test");
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"}).end(html);
    }catch{res.writeHead(503).end();}
    return;
  }
  if(req.url==="/paytm-test/prepare" && req.method==="POST"){
      const retry=req.headers["x-trial"]==="fresh-confirmed" ? "fresh" : req.headers["x-trial"]==="retry-confirmed";
    if(req.headers.origin!==origin || (!retry && req.headers["x-trial"]!=="1")) return res.writeHead(403).end();
    try{
      const data=await storage.paytm(req.headers["x-payee"] || "",retry);
      if(!data) return res.writeHead(409).end();
      res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(data));
    }catch{res.writeHead(503).end();}
    return;
  }
  if(req.url==="/merchant-test" && req.method==="GET"){
    if(!trialReady) return res.writeHead(503).end("Please wait for startup");
    try{
      const html=await storage.trial();
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"}).end(html);
    }catch{res.writeHead(503).end();}
    return;
  }
  if(req.url==="/merchant-test/prepare" && req.method==="POST"){
    if(!trialReady || req.headers.origin!==origin || req.headers["x-trial"]!=="1") return res.writeHead(403).end();
    try{
      const data=await storage.trial(true);
      if(!data || !data.remaining) return res.writeHead(409).end();
      res.writeHead(200,{"Content-Type":"application/json","X-Remaining-Ms":data.remaining}).end(JSON.stringify(data));
    } catch {res.writeHead(503).end();}
    return;
  }
  if(req.url==="/checkout" && req.method==="GET"){
    if(!delivery) return res.writeHead(503).end("Preview starting. Refresh in a moment.");
    try {
      const html=await renderCheckout(keys.apiKey);
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"}).end(html);
    } catch {res.writeHead(503).end("Unable to render preview");}
    return;
  }
  if(req.url==="/checkout/simulate" && req.method==="POST"){
    if(!delivery || req.headers.origin!==origin || req.headers["x-preview"]!=="1") return res.writeHead(403).end();
    try{
      const result=await storage.checkout(keys,req.headers["x-order-id"],req.headers["x-order-token"],req.headers["x-upi-app"]);
      res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(result));
    }catch{res.writeHead(409).end();}
    return;
  }
  if (req.method !== "GET") return res.writeHead(405).end();
  if (req.url === "/simulation") {
    res.setHeader("Content-Type","application/json");
    return res.writeHead(manual ? 200 : 503).end(JSON.stringify(manual ? {...manual,webhook:delivery || {available:false}} : {available:false}));
  }
  if (req.url === "/storage") {
    res.setHeader("Content-Type","application/json");
    if (!storage) return res.writeHead(503).end(JSON.stringify({configured:false,reason:problem,source}));
    try {
      await initialize();
      const check=await storage.inspect();
      if (check.id !== probe.id) throw Error("Session changed");
      res.end(JSON.stringify(check));
    } catch (e) { res.writeHead(503).end(JSON.stringify({configured:true,available:false,reason:issue(e)})); }
    return;
  }
  if (req.url === "/") return res.end("Rocky Kumar - YouPI read-only preview. No payments. Check /health, /api/v1/health /storage and /simulation.");
  if (!["/api/v1/health","/youpi.js"].includes(req.url)) return res.writeHead(404).end();
  try {
    const r=await fetch("http://127.0.0.1:7000"+req.url,{signal:AbortSignal.timeout(5000),redirect:"error"});
    const body=await r.text();
    res.writeHead(r.status,{"Content-Type":r.headers.get("content-type") || "text/plain"}).end(body);
  } catch { res.writeHead(503).end(); }
}).listen(port,process.env.RENDER === "true" ? "0.0.0.0" : "127.0.0.1");
