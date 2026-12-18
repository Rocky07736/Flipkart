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

test("Render checkout stores the server total without creating a payable session",async t=>{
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
});
