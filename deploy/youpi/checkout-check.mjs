import {PreviewSessions} from "./sessions.mjs";
import {randomBytes,timingSafeEqual} from "node:crypto";
import {createServer} from "node:http";
import assert from "node:assert/strict";
import gateway from "../../lib/youpi.js";

export async function checkCheckout(db) {
  const repo=new PreviewSessions(db);
  const key=randomBytes(32).toString("hex");
  const secret=randomBytes(32).toString("hex");
  const server=createServer(async(req,res)=>{
    try {
      const path=req.url;
      let body="";
      for await(const part of req) {body+=part;if(body.length>2048) throw Error();}
      const data=JSON.parse(body||"{}");
      let session;
      if(path==="/api/v1/payments" && req.method==="POST"){
        const supplied=Buffer.from(req.headers["x-merchant-key"]||"");
        if(supplied.length!==key.length || !timingSafeEqual(supplied,Buffer.from(key)) ||
          req.headers["x-merchant-id"]!=="preview") return res.writeHead(401).end();
        assert.equal(req.headers["idempotency-key"],data.orderId);
        assert.equal(data.currency,"INR");
        assert.equal(data.method,"MANUAL_UPI");
        assert.match(data.amount,/^\d+\.\d{2}$/);
        session=await repo.createManual(data.orderId,Number(data.amount.replace(".","")));
        if(session.status==="INITIATED") session=await repo.transition(session.id,"ACTIVE");
      }else{
        const [,id,type]=path.match(/^\/api\/v1\/checkout\/([a-f0-9-]+)\/(state|manual-utr)$/)||[];
        if(type==="manual-utr" && req.method==="POST") session=await repo.transition(id,"MANUAL_REVIEW",data.utr);
        else if(type==="state" && req.method==="GET") session=await repo.load(id);
        else return res.writeHead(404).end();
      }
      const status=session.status==="MANUAL_REVIEW"?"PENDING_VERIFICATION":session.status;
      res.end(JSON.stringify({status,settlementState:status,paymentId:session.id,orderId:session.orderId,
        amountPaise:String(session.amountPaise),currency:session.currency,method:session.method,
        customerUtr:session.customerUtr,checkoutUrl:base+"/checkout/"+session.id}));
    }catch{res.writeHead(409).end()}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  const settings={NODE_ENV:"test",YOUPI_API_URL:base,YOUPI_CHECKOUT_URL:base,YOUPI_MERCHANT_ID:"preview",
    YOUPI_MERCHANT_KEY:key,YOUPI_WEBHOOK_SECRET:secret};
  const previous=Object.fromEntries(Object.keys(settings).map(k=>[k,process.env[k]]));
  Object.assign(process.env,settings);
  try{
    const order={id:"simulation-manual-v1",amount:100,gateway:"youpi",method:"MANUAL_UPI",
      createdAt:new Date(0).toISOString(),status:"pending_payment"};
    assert.equal((await fetch(base+"/api/v1/payments",{method:"POST"})).status,401);
    const created=await gateway.request(order,true);
    order.paymentId=created.paymentId;
    assert.equal((await gateway.request(order,true)).paymentId,order.paymentId);
    await assert.rejects(gateway.request({...order,amount:200},true));
    await gateway.request(order,false);
    assert.equal(await gateway.submitReference(order,"000000000001"),true);
    assert.equal(await gateway.submitReference(order,"000000000001"),true);
    assert.equal(await gateway.submitReference(order,"000000000002"),false);
    const {body,signature}=await repo.reviewEvent(order.paymentId,secret);
    assert.equal(gateway.verify(body,signature),true);
    assert.equal(gateway.verify(Buffer.concat([body,Buffer.from(" ")]),signature),false);
    gateway.apply([order],JSON.parse(body));
    gateway.apply([order],JSON.parse(body));
    assert.equal(order.deliveries.length,1);
    assert.equal(order.status,"verifying");
    await assert.rejects(repo.transition(order.paymentId,"SUCCESS"));
    console.log("Checkout, retries, webhook integrity and bank review lock passed");
  }finally{
    server.close();
    for(const [key,value] of Object.entries(previous)) {
      if(value===undefined) delete process.env[key]; else process.env[key]=value;
    }
  }
}
