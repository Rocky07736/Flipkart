const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const gateway = require("../lib/youpi");
const env = process.env;
const secret = () => crypto.randomBytes(32).toString("hex");

test("local gateway, checkout, signed notifications and reconciliation", async t => {
  process.env.ORDER_DATABASE_URL = "";
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"youpi-test-"));
  Object.assign(env,{NODE_ENV:"test",YOUPI_ENFORCE_OBSERVER_HEALTH:"true",ORDERS_PATH:path.join(dir,"orders.json"),ADMIN_USERNAME:"tester",
    ADMIN_PASSWORD:secret(),YOUPI_WEBHOOK_SECRET:secret(),YOUPI_TEST_ENABLED:"true",
    YOUPI_CHECKOUT_URL:"http://localhost:7000",BASE_CHECKOUT_URL:"http://localhost:7000",
    UPI_MERCHANT_NAME:"Test",UPI_ID:"test@bank",YOUPI_BIND_HOST:"127.0.0.1"});
  const {Database,runMigrations,MerchantRepository} = await import("../deploy/youpi/upstream/packages/db/src/index.js");
  const {createPaymentApp} = await import("../deploy/youpi/upstream/apps/payment-api/src/index.js");
  const db = new Database({inMemory:true});
  const merchant = runMigrations(db).defaultMerchant;
  env.YOUPI_MERCHANT_ID = merchant.id;
  env.YOUPI_MERCHANT_KEY = new MerchantRepository(db).rotateApiKey(merchant.id).merchantKey;
  const api = createPaymentApp(db);
  async function serve(server) {
    await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
    t.after(() => server.close());
    return "http://127.0.0.1:"+server.address().port;
  }
  t.after(() => api.destroy());
  env.YOUPI_API_URL = await serve(api.rawServer);
  const base = await serve(require("node:http").createServer(require("../app")));
  const auth = {authorization:"Basic "+Buffer.from("tester:"+env.ADMIN_PASSWORD).toString("base64")};
  const product = require("../lib/product-store").readProducts()[0];
  const variant = require("../lib/product-sizing").getSizing(product).availableSizes?.[0] || "";
  const form = new URLSearchParams({productId:product.id,quantity:1,variant,amount:1});
  const page = await fetch(base+"/address/payment",{method:"POST",body:form});
  assert.equal(page.status,200);
  assert.match(await page.text(),/id="utr-form"/);
  const read = () => require("../lib/order-store").readOrders()[0];
  const order = read();
  assert.equal(order.amount,Math.round(product.price*100));
  const url = base+"/youpi/"+order.id;
  const start = headers => fetch(url+"/start",{method:"POST",headers:{"X-Checkout":"1",...headers}});
  env.RENDER = "true";
  assert.equal((await start(auth)).status,503);
  delete env.RENDER;
  assert.equal((await start()).status,401);
  const account = api.context.accountRepo.findActiveForMerchant(merchant.id);
  env.UPI_ID = account.upiId;
  env.UPI_MERCHANT_NAME = account.payeeName;
  const session = await start(auth);
  assert.equal(session.status,200);
  assert.deepEqual(await session.json(),await (await start(auth)).json());
  const initial = await gateway.request(read(),false);
  assert.equal(initial.method,"MANUAL_UPI");
  assert.equal(initial.status,"INITIATED");
  const repo = api.context.sessionRepo;
  const payment = repo.findById(read().paymentId);
  repo.acquireSlotAtomic(payment.id,payment.receivingAccountId,300000);
  const state = await gateway.request(read(),false);
  env.UPI_ID = state.payeeVpa;
  const active = await (await fetch(url)).json();
  assert.match(active.qr,/^data:image\/png/);
  assert.equal(new URL(active.uri).searchParams.get("tn"),order.id);
  assert.equal((await fetch(base+"/cart/checkout",{method:"POST",body:new URLSearchParams({
    items:JSON.stringify([{productId:product.id,variant,quantity:2}])
  })})).status,200);
  assert.equal((await fetch(base+"/admin/payments",{headers:auth})).status,200);
  const event = {orderId:order.id,paymentId:read().paymentId,method:"MANUAL_UPI",currency:"INR",
    amountPaise:order.amount,utr:"123456789012",timestamp:Date.now(),deliveryId:secret(),event:"MANUAL_REVIEW"};
  async function notify(data,key=env.YOUPI_WEBHOOK_SECRET) {
    const body = JSON.stringify(data);
    return (await fetch(base+"/youpi/webhook",{method:"POST",body,headers:{"Content-Type":"application/json",
      "X-Gateway-Signature":"sha256="+crypto.createHmac("sha256",key).update(body).digest("hex")}})).status;
  }
  const submit = utr => fetch(url+"/utr",{method:"POST",headers:{"Content-Type":"application/json","X-Checkout":"1"},body:JSON.stringify({utr})});
  const approve = (utr,amount=(order.amount/100).toFixed(2)) => fetch(base+"/admin/payments/"+order.id,{
    method:"POST",headers:{...auth,origin:base},redirect:"manual",
    body:new URLSearchParams({statement:"checked",utr,amount})});
  assert.equal((await approve(event.utr)).status,409);
  assert.equal((await submit("123")).status,400);
  assert.equal((await submit(event.utr)).status,202);
  assert.equal(repo.findById(payment.id).status,"MANUAL_REVIEW");
  assert.equal((await submit(event.utr)).status,409);
  assert.equal((await (await fetch(url)).json()).status,"Pending Verification");
  assert.equal(await notify(event,secret()),401);
  assert.equal(await notify({...event,amountPaise:1}),409);
  assert.equal(await notify(event),200);
  assert.equal(await notify(event),200);
  assert.equal(read().deliveries.length,1);
  assert.equal(read().status,"verifying");
  assert.equal((await fetch(base+"/success?orderId="+order.id)).status,404);
  assert.equal(await notify({...event,deliveryId:secret(),event:"RECONCILED",settlementState:"RECONCILED"}),200);
  assert.equal(read().status,"verifying");
  assert.equal((await approve("999999999999")).status,409);
  assert.equal((await approve(event.utr,"0.01")).status,409);
  assert.equal((await approve(event.utr)).status,303);
  assert.equal((await approve(event.utr)).status,409);
  assert.equal((await fetch(base+"/success?orderId="+order.id)).status,200);
  assert.throws(()=>gateway.reconcile([read()],{paymentId:"second",amount:order.amount},event.utr,order.amount,"admin"));
  for (const outcome of ["FAILED","EXPIRED"]) {
    const copy = {...read(),status:"pending_payment",deliveries:[]};
    gateway.apply([copy],{...event,event:outcome,utr:""});
    assert.equal(copy.status,outcome.toLowerCase());
    gateway.apply([copy],{...event,deliveryId:secret()});
    assert.equal(copy.status,"verifying");
  }
  const orders = require("../lib/order-store");
  const rows = orders.readOrders();
  const second = rows[1];
  second.paymentId = crypto.randomUUID();
  assert.throws(()=>gateway.recordClaim(rows,second,event.utr));
  orders.writeOrders(rows);
  assert.equal(await notify({...event,orderId:second.id,paymentId:second.paymentId,amountPaise:second.amount,
    deliveryId:secret(),utr:"234567890123"}),200);
  assert.equal(orders.readOrders()[1].claim,"234567890123");
  assert.match(await (await fetch(base+"/admin/payments?status=verifying",{headers:auth})).text(),/234567890123/);
  const manual = origin => fetch(base+"/admin/payments/"+second.id,{method:"POST",headers:{...auth,origin},
    redirect:"manual",body:new URLSearchParams({statement:"checked",utr:"234567890123",amount:(second.amount/100).toFixed(2)})});
  assert.equal((await manual("https://invalid.example")).status,403);
  assert.equal((await manual(base)).status,303);
  assert.equal(orders.readOrders()[1].status,"paid");
  const small = {id:crypto.randomUUID(),amount:100};
  const rupee = await gateway.request(small,true);
  assert.equal(Number(rupee.amountPaise),100);
  api.rawServer.close();
  await assert.rejects(gateway.request(order,true));
  fs.unlinkSync(env.ORDERS_PATH);
  fs.rmdirSync(dir);
});
