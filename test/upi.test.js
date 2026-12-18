const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {execFileSync} = require("node:child_process");

test("direct manual UPI persists one order and only bank approval settles it",async t=>{
  process.env.ORDER_DATABASE_URL = "";
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"upi-check-"));
  Object.assign(process.env,{UPI_DIRECT_TEST:"true",YOUPI_TEST_ENABLED:"false",NODE_ENV:"test",
    ORDERS_PATH:path.join(dir,"orders.sqlite"),UPI_ID:"fixture@upi",UPI_MERCHANT_NAME:"Rocky Kumar",
    ADMIN_USERNAME:"tester",ADMIN_PASSWORD:crypto.randomUUID()});
  const store = require("../lib/order-store");
  const server = require("../app").listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>server.close());
  const base = "http://127.0.0.1:"+server.address().port;
  const headers = {authorization:"Basic "+Buffer.from("tester:"+process.env.ADMIN_PASSWORD).toString("base64"),
    origin:base,"X-Checkout":"1"};
  const item = require("../lib/product-store").readProducts()[0];
  const variant = require("../lib/product-sizing").getSizing(item).availableSizes?.[0] || "";
  const create = (checkoutKey,quantity=1) => fetch(base+"/cart/checkout",{method:"POST",headers,
    body:new URLSearchParams({checkoutKey,amount:"1",upiId:"wrong@bank",
      items:JSON.stringify([{productId:item.id,quantity,variant}])})});
  const page = await (await fetch(base+"/cart")).text();
  const key = page.match(/key.value = '([a-f0-9-]+)'/)[1];
  for(const response of await Promise.all([create(key),create(key)])) assert.equal(response.status,200);
  assert.equal((await create(key,2)).status,409);
  assert.equal(store.readOrders().length,1);
  const order=store.readOrders()[0];
  assert.equal(execFileSync(process.execPath,["-e","process.stdout.write(require('./lib/order-store').readOrders()[0].reference)"],{encoding:"utf8"}),order.reference);
  const route = id => base+"/youpi/"+id;
  const status = async id => (await fetch(route(id),{headers})).json();
  assert.equal((await fetch(route(order.id))).status,401);
  const data = await status(order.id);
  assert.match(data.qr,/^data:image\/png/);
  const params=new URL(data.uri).searchParams;
  assert.equal(params.get("pa"),"fixture@upi");
  assert.equal(params.get("pn"),"Rocky Kumar");
  assert.equal(params.get("tr"),order.reference);
  assert.equal(params.get("am"),Number(item.price).toFixed(2));
  assert.equal(params.get("cu"),"INR");
  assert.equal((await status(order.id)).uri,data.uri);
  process.env.RENDER="true";
  assert.equal((await fetch(route(order.id),{headers})).status,403);
  delete process.env.RENDER;
  const utr="123456789012";
  const claim = id => fetch(route(id)+"/utr",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({utr})});
  assert.equal((await fetch(route(order.id)+"/utr",{method:"POST",headers:{...headers,origin:"https://invalid.example"}})).status,403);
  assert.equal((await claim(order.id)).status,202);
  assert.equal((await status(order.id)).status,"Pending Verification");
  assert.equal((await status(order.id)).uri,undefined);
  assert.equal((await claim(order.id)).status,409);
  const success=base+"/success?orderId="+order.id;
  assert.equal((await fetch(success)).status,404);
  const approve = amount=>fetch(base+"/admin/payments/"+order.id,{method:"POST",headers,redirect:"manual",
    body:new URLSearchParams({statement:"checked",amount,utr})});
  assert.equal((await approve("0.01")).status,409);
  assert.equal((await approve(params.get("am"))).status,303);
  assert.equal((await fetch(success)).status,200);
  assert.equal((await approve(params.get("am"))).status,409);
  await create(crypto.randomUUID());
  const rows=store.readOrders();
  assert.notEqual(rows[1].reference,order.reference);
  assert.equal((await claim(rows[1].id)).status,409);
  rows[1].expiresAt=new Date(0).toISOString();
  store.writeOrders(rows);
  const expired=await status(rows[1].id);
  assert.equal(expired.status,"Payment Expired");
  assert.equal(expired.uri,undefined);
});
