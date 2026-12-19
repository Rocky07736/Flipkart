import {profile,testIntent} from "./intent.mjs";
import ejs from "ejs";
import {fileURLToPath} from "node:url";
import {randomUUID,createHmac} from "node:crypto";
import {PreviewSessions} from "./sessions.mjs";
import {deliverPreview} from "./delivery.mjs";

const template=fileURLToPath(new URL("../../views/checkout.ejs",import.meta.url));
const sign=(key,id)=>createHmac("sha256",key).update("test-checkout/"+id).digest("hex");
export function renderCheckout(key){
  const id="simulation-"+randomUUID();
  return ejs.renderFile(template,{
    product:null,merchantName:"Rocky Kumar",enabled:true,checkoutLinks:{},
    checkout:{amount:100,mrp:100,items:[{name:"Test item",quantity:1,lineTotal:100}]},
    order:{id,previewToken:sign(key,id),simulation:true}
  });
}
export async function simulate(db,keys,id,token,choice="any"){
  if(!/^simulation-[a-f0-9-]{36}$/.test(id) || token!==sign(keys.apiKey,id)) throw Error("Invalid simulation");
  const intent=testIntent(id,choice,await profile(db));
  const repo=new PreviewSessions(db);
  let session=await repo.createManual(id,100);
  if(session.status==="INITIATED") session=await repo.transition(session.id,"ACTIVE");
  const fixture=String(BigInt("0x"+session.id.replaceAll("-",""))%900000000000n+100000000000n);
  if(session.status==="ACTIVE") session=await repo.transition(session.id,"MANUAL_REVIEW",fixture);
  if(session.status!=="MANUAL_REVIEW" || session.customerUtr!==fixture) throw Error("Unexpected session");
  const order={id,fixture,gateway:"youpi",amount:100,paymentId:session.id,method:"MANUAL_UPI",
    createdAt:session.createdAt.toISOString(),status:"pending_payment"};
  const receipt=await deliverPreview(db,keys,false,order);
  if(order.status!=="verifying" || order.deliveries.length!==1 || order.claim!==fixture || receipt.receipts!==1)
    throw Error("Missing review");
  return {intent,simulation:true,status:"verifying",settled:false,paymentId:session.id};
}
