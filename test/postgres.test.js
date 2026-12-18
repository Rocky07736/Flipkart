const test = require("node:test");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {postgresOrders} = require("../lib/postgres-orders");
const {recordClaim,reconcile} = require("../lib/youpi");
const {PGlite} = require("../.youpi/pg-check/node_modules/@electric-sql/pglite");

test("Postgres persists a single checkout, rejects conflicts and enforces unique bank credits",async t=>{
  const db = new PGlite();
  t.after(()=>db.close());
  const store = postgresOrders(db);
  const make = ()=>({id:randomUUID(),reference:randomUUID(),checkoutKey:randomUUID(),
    items:[{productId:1,quantity:1}],amount:100,method:"MANUAL_UPI",paymentId:randomUUID(),
    gateway:"youpi",status:"pending_payment"});
  const first = make();
  const [a,b]=await Promise.all([store.create(first),store.create({...make(),checkoutKey:first.checkoutKey})]);
  assert.equal(a.id,b.id);
  assert.equal((await store.readOrders()).length,1);
  await assert.rejects(store.create({...first,amount:200}),{status:409});
  const second=await store.create(make());
  const utr="123456789012";
  const claim=(order,rows)=>recordClaim(rows,order,utr);
  await store.change(a.id,claim);
  await assert.rejects(store.change(second.id,claim),{status:409});
  const approve=(order,rows)=>reconcile(rows,order,utr,100,"admin");
  const results=await Promise.allSettled([store.change(a.id,approve),store.change(a.id,approve)]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  assert.equal((await postgresOrders(db).find(a.id)).status,"paid");
  assert.equal((await store.find(second.id)).status,"pending_payment");
});

test("Render requires a reconciled test and admin activation, isolates orders and supports pausing",async t=>{
  const db=new PGlite();
  const store=postgresOrders(db);
  Object.assign(process.env,{NODE_ENV:"production",RENDER:"true",UPI_DIRECT_TEST:"true",
    YOUPI_TEST_ENABLED:"true",ORDER_DATABASE_URL:"test-only",ADMIN_USERNAME:"local",
    ADMIN_PASSWORD:randomUUID(),UPI_ID:"fixture@upi",UPI_MERCHANT_NAME:"Rocky Kumar"});
  const postgres=require("../lib/postgres-orders");
  const original=postgres.connect;
  postgres.connect=()=>store;
  const app=require("../app");
  postgres.connect=original;
  const server=app.listen(0,"127.0.0.1");
  t.after(async()=>{server.close();await db.close()});
  await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  const headers={"X-Forwarded-Proto":"https"};
  const product=require("../lib/product-store").readProducts()[0];
  const variant=require("../lib/product-sizing").getSizing(product).availableSizes?.[0]||"";
  const body=new URLSearchParams({checkoutKey:randomUUID(),productId:product.id,quantity:1,variant,amount:"1"});
  const page=await fetch(base+"/address/payment",{method:"POST",headers,body});
  assert.equal(page.status,200);
  const html=await page.text();
  assert.match(html,/Payment initiation is disabled/);
  assert.doesNotMatch(html,/upi:\/\/pay/);
  const [saved]=await store.readOrders();
  assert.equal(saved.amount,Math.round(product.price*100));
  assert.equal(saved.paymentId,undefined);
  const url=base+"/youpi/"+saved.id;
  assert.equal((await fetch(url+"/start",{method:"POST",headers})).status,503);
  assert.equal((await (await fetch(url,{headers})).json()).uri,undefined);
  const admin=base+"/admin/payments";
  assert.equal((await fetch(admin,{headers})).status,401);
  const authorization="Basic "+Buffer.from("local:"+process.env.ADMIN_PASSWORD).toString("base64");
  assert.match(await (await fetch(admin,{headers:{...headers,authorization}})).text(),/PostgreSQL/);

  const origin=base.replace("http:","https:");
  const mode=value=>fetch(admin+"/mode/live",{method:"POST",redirect:"manual",
    headers:{...headers,authorization,origin},body:new URLSearchParams({mode:value})});
  assert.equal((await mode("enable")).status,409);
  const testId=randomUUID();
  await store.create({id:testId,checkoutKey:require("../lib/upi").testKey,items:[],amount:100,
    reference:randomUUID(),paymentId:randomUUID(),provider:"direct",gateway:"youpi",
    payee:process.env.UPI_ID,payeeName:process.env.UPI_MERCHANT_NAME,method:"MANUAL_UPI",status:"pending_payment"});
  await store.change(testId,(o,rows)=>recordClaim(rows,o,"123456789012"));
  await store.change(testId,(o,rows)=>reconcile(rows,o,"123456789012",100,"admin"));
  assert.equal((await mode("enable")).status,303);
  const submit=(path,body)=>fetch(base+path,{method:"POST",headers:{...headers,origin},body});
  const cart=new URLSearchParams({checkoutKey:randomUUID(),items:JSON.stringify([{productId:product.id,quantity:1,variant}])});
  assert.match(await (await submit("/cart/checkout",cart)).text(),/name="fullname"/);
  const delivery={fullname:"Fixture",house:"Unit 1",pincode:"123456"};
  for (const [k,v] of Object.entries(delivery)) {cart.set(k,v); body.set(k,v);}
  body.set("checkoutKey",randomUUID());
  assert.equal((await submit("/cart/checkout",cart)).status,200);
  const livePage=await submit("/address/payment",body);
  assert.equal(livePage.status,200);
  const customerHtml=await livePage.text();
  assert.doesNotMatch(customerHtml,/fixture@upi|id="status"|id="utr-form"|id="pay-app"|Payee|Payment Pending|youpi\.js/);
  assert.match(customerHtml,/upi-qr\.js/);
  const cookie=livePage.headers.get("set-cookie").split(";")[0];
  const order=await store.byKey(body.get("checkoutKey"));
  assert.equal(order.delivery.fullname,"Fixture");
  const route=base+"/youpi/"+order.id;
  assert.equal((await fetch(route,{headers})).status,404);
  const owner={...headers,cookie,origin,"X-Checkout":"1"};
  const state=async()=> (await fetch(route,{headers:owner})).json();
  const intent=await state();
  assert.match(intent.qr,/^data:image\/png/);
  assert.equal(intent.uri,undefined);
  assert.equal(order.amount,Math.round(product.price*100));
  assert.equal(intent.qr,(await require("../lib/upi").paymentData(order,order.expiresAt)).qr);
  assert.equal((await mode("pause")).status,303);
  assert.equal((await state()).qr,undefined);
  const utr="456789012345";
  const claim=origin=>fetch(route+"/utr",{method:"POST",headers:{...owner,origin,"Content-Type":"application/json"},body:JSON.stringify({utr})});
  assert.equal((await claim("https://example.org")).status,403);
  assert.equal((await claim(origin)).status,403);
  const confirm=reference=>fetch(admin+"/"+order.id,{method:"POST",redirect:"manual",headers:{...headers,authorization,origin},
    body:new URLSearchParams({statement:"checked",utr,reference,amount:(order.amount/100).toFixed(2)})});
  assert.equal((await confirm("wrong")).status,409);
  assert.equal((await state()).status,"Payment Pending");
  assert.equal((await confirm(order.reference)).status,303);
  assert.equal((await store.find(order.id)).claim,undefined);
  assert.equal((await state()).status,"Payment Successful");
  assert.equal((await fetch(base+"/success?orderId="+order.id,{headers})).status,404);
});
