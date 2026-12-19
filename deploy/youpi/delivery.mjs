import {createServer} from "node:http";
import gateway from "../../lib/youpi.js";
import {timingSafeEqual} from "node:crypto";
import {once} from "node:events";
import {PreviewSessions} from "./sessions.mjs";
import {hashApiKey} from "./upstream/packages/db/src/repositories/merchant.repository.js";

function equal(a,b) {
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length && timingSafeEqual(x,y);
}

// This receiver accepts exactly the fixed preview fixture, never a bank settlement.
export async function deliverPreview(db,{apiKey,secret},simulateFailure=false,order=null) {
  if(!apiKey || !secret || apiKey.length<32 || secret.length<32 || apiKey===secret)
    throw Error("Separate preview credentials required");
  const hashed=hashApiKey(apiKey);
  const {rows:[row]}=await db.query(`SELECT p.id,m.business_name FROM youpi_preview.payment_sessions p
    JOIN youpi_preview.merchants m ON m.id=p.merchant_id
    WHERE p.merchant_id='preview' AND p.idempotency_key=$1
    AND p.status='MANUAL_REVIEW' AND p.amount_paise=100 AND p.customer_utr=$2`,[order?.id || "simulation-manual-v1",order?.fixture || "000000000001"]);
  if(row?.business_name!=="Rocky Kumar (simulation)") throw Error("Missing test merchant");
  const {body,signature}=await new PreviewSessions(db).reviewEvent(row.id,secret);
  const event=JSON.parse(body);
  const server=createServer(async(req,res)=>{
    try {
      if(req.url==="/merchant" && req.method==="GET"){
        const valid=req.headers["x-merchant-id"]==="preview" &&
          equal(hashApiKey(req.headers["x-merchant-key"]||""),hashed);
        return res.writeHead(valid?204:401).end();
      }
      if(req.url!=="/webhook" || req.method!=="POST") return res.writeHead(404).end();
      const parts=[];
      let size=0;
      for await(const data of req) {
        if((size+=data.length)>32768) return res.writeHead(413).end();
        parts.push(data);
      }
      const raw=Buffer.concat(parts);
      if(!gateway.verify(raw,req.headers["x-gateway-signature"],secret)) return res.writeHead(401).end();
      if(!raw.equals(body) || !event.simulation || event.event!=="MANUAL_REVIEW")
        return res.writeHead(409).end();
      if(simulateFailure) { simulateFailure=false; return res.writeHead(503).end(); }
      await db.query(`INSERT INTO youpi_preview.preview_receipts(payment_id,delivery_id,status)
        VALUES ($1,$2,'MANUAL_REVIEW') ON CONFLICT (payment_id) DO NOTHING`,[row.id,event.deliveryId]);
      if(order) gateway.apply([order],JSON.parse(raw));
      res.writeHead(204).end();
    } catch {res.writeHead(503).end();}
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  try {
    const base="http://127.0.0.1:"+server.address().port;
    const send=(path,headers,payload)=>fetch(base+path,{headers,body:payload,
      method:payload?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(12000)});
    const auth=value=>send("/merchant",{"X-Merchant-Id":"preview","X-Merchant-Key":value});
    const post=value=>send("/webhook",{"X-Gateway-Signature":value,"Content-Type":"application/json"},body);
    if((await auth("invalid")).status!==401 || (await auth(apiKey)).status!==204 ||
       (await post("invalid")).status!==401) throw Error("Authentication check failed");
    await db.query(`INSERT INTO youpi_preview.webhook_deliveries
      (id,merchant_id,payment_id,event_type,payload,endpoint_url,attempt_count)
      VALUES ($1,'preview',$2,'MANUAL_REVIEW',$3,'loopback:preview',0) ON CONFLICT(id) DO NOTHING`,
      [event.deliveryId,row.id,body.toString()]);
    for(let attempt=0;attempt<3;attempt++){
      const status=await post(signature).then(r=>r.status,()=>503);
      await db.query(`UPDATE youpi_preview.webhook_deliveries SET attempt_count=attempt_count+1,
        response_status=$2,is_successful=($2::int=204) WHERE id=$1 AND NOT is_successful`,[event.deliveryId,status]);
      if(status===204)break;
      if(status<500 || attempt===2)throw Error("Preview delivery failed");
      await new Promise(resolve=>setTimeout(resolve,250*(2**attempt)));
    }
    if((await post(signature)).status!==204)throw Error("Duplicate delivery failed");
    const receipt=await db.query(`SELECT r.status FROM youpi_preview.preview_receipts r
      JOIN youpi_preview.webhook_deliveries d ON d.id=r.delivery_id AND d.payment_id=r.payment_id
      WHERE r.payment_id=$1 AND d.is_successful AND r.delivery_id=$2`,[row.id,event.deliveryId]);
    if(receipt.rows.length!==1 || receipt.rows[0].status!=="MANUAL_REVIEW") throw Error("Missing receipt");
    return {merchant:row.business_name,authenticated:true,delivery:"loopback",receipts:1,settled:false};
  } finally {server.close();}
}
