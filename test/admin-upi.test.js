const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

test("admin test reuses one order and requires separate credit confirmation", async t=>{
  Object.assign(process.env,{RENDER:"true",UPI_ID:"test@bank",UPI_MERCHANT_NAME:"ROCKY KUMAR",
    ADMIN_USERNAME:"tester",ADMIN_PASSWORD:"dummy",ORDER_DATABASE_URL:"postgres://test:dummy@localhost/test"});
  const store = require("../lib/payment-store");
  let row;
  const prior = {checkoutKey:"admin-upi-one-rupee-v1",gateway:"youpi",amount:100,status:"paid",utr:"111111111111"};
  store.readOrders = async ()=>[prior];
  store.create = async order => order.checkoutKey === prior.checkoutKey ? prior : (row ||= order);
  store.find = async id => row?.id===id ? row : undefined;
  store.change = async (id,edit)=>{
    const copy = {...row};
    edit(copy,[copy]);
    if (copy.claim === prior.utr) throw Object.assign(Error("Duplicate bank reference"),{status:409});
    return row = copy;
  };
  const app = express().set("view engine","ejs");
  app.set("trust proxy",1);
  app.use("/admin/payments", require("../lib/require-admin"), require("../routes/youpi").admin);
  const server = app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await require("node:events").once(server,"listening");
  const host = "127.0.0.1:"+server.address().port;
  const headers = {origin:"https://"+host,"x-forwarded-proto":"https",
    authorization:"Basic "+Buffer.from("tester:dummy").toString("base64")};
  const post = (path,fields={},h=headers)=>fetch("http://"+host+path,{
    method:"POST",headers:h,redirect:"manual",body:new URLSearchParams(fields)});
  const start="/admin/payments/test/start";
  assert.equal((await post(start,{},{})).status,401);
  assert.equal((await post(start,{},{...headers,origin:"https://example.com"})).status,403);
  const path=(await post(start,{amount:500})).headers.get("location");
  assert.equal(row.amount,100);
  assert.equal((await post(start)).headers.get("location"),path);
  const page=async()=> (await fetch("http://"+host+path,{headers})).text();
  const html=await page();
  assert.match(html,/upi:\/\/pay.*am=1\.00/);
  assert.match(html,/data:image\/png/);
  const utr="123456789012";
  assert.equal((await post(path+"/claim",{utr:prior.utr})).status,409);
  assert.equal(row.status,"pending_payment");
  const payments = async suffix=>(await fetch("http://"+host+"/admin/payments"+suffix,{headers})).text();
  assert.match(await payments(""),/reused credit/);
  assert.doesNotMatch(await payments("?status=paid"),/reused credit/);
  assert.equal((await post(path+"/claim",{utr})).status,303);
  assert.equal(row.status,"verifying");
  assert.equal((await post(path+"/claim",{utr})).headers.get("location"),"/admin/payments?status=verifying");
  assert.equal((await post(path+"/claim",{utr:"987654321012"})).status,409);
  assert.equal(row.claim,utr);
  assert.doesNotMatch(await page(),/upi:\/\/pay/);
  assert.equal((await post("/admin/payments/"+row.id,{utr,amount:"1.00"})).status,403);
  assert.equal((await post("/admin/payments/"+row.id,{utr,amount:"1.00",statement:"checked"})).status,303);
  assert.equal(row.status,"paid");
  assert.equal((await post(path+"/claim",{utr})).headers.get("location"),"/admin/payments?status=paid");
});
