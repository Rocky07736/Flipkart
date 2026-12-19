const assert=require("node:assert/strict");
const test=require("node:test");
test("UPI merchant QR and Android app intents carry the same server-authorized payment",async()=>{
  Object.assign(process.env,{UPI_ID:"merchant@invalid",UPI_MERCHANT_NAME:"Rocky Kumar",UPI_MCC:"5411"});
  const upi=require("../lib/upi");
  const link=require("../public/js/upi-intent");
  const order={reference:"merchantTest01",amount:12345,mcc:"5411",payee:"merchant@invalid",payeeName:"Rocky Kumar"};
  const expires=new Date(Date.now()+60000).toISOString();
  const data=await upi.paymentData(order,expires);
  const params=new URL(data.uri).searchParams;
  assert.equal(params.get("mc"),order.mcc);
  assert.equal(params.get("tr"),order.reference);
  assert.equal(params.get("am"),"123.45");
  assert.equal(params.get("pa"),order.payee);
  assert.equal(data.qr,await require("qrcode").toDataURL(data.uri,{width:420,margin:4}));
  for (const choice of ["any","phonepe","gpay","paytm","bhim"]) {
    assert.equal(new URL(link(data.uri,choice,true)).search,new URL(data.uri).search);
  }
  await assert.rejects(upi.paymentData({...order,mcc:"1234"},expires));
  await assert.rejects(upi.paymentData({...order,payee:"other@invalid"},expires));
  await assert.rejects(upi.paymentData(order,new Date(0).toISOString()));
});
