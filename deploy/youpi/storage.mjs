import pg from "pg";
import {randomUUID} from "node:crypto";
import {PaymentSessionRepository} from "./upstream/packages/db/src/repositories/payment-session.repository.js";
import {isValidTransition} from "./upstream/packages/common/src/state-transitions.js";

export function config(url) {
  const u=new URL(url);
  if (!u.hostname.endsWith(".neon.tech") || !u.password || u.protocol!=="postgresql:") throw Error("Expected Neon URL");
  return {host:u.hostname,user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),
    database:u.pathname.slice(1),ssl:{rejectUnauthorized:true},enableChannelBinding:true,
    connectionTimeoutMillis:20000,query_timeout:15000};
}

export function storage(url) {
  const opts=config(url);
  if(opts.user!=="youpi_preview_app") throw Error("Use the dedicated preview login");
  const pool=new pg.Pool({...opts,max:2});
  pool.on("error",()=>console.error("Preview storage connection interrupted"));
  return {paytm:async (start,retry)=>(await import("./paytm.mjs")).paytm(pool,start,retry),async trial(start=false){
    const {trial,launch,renderTrial}=await import("./trial.mjs");
    const data=await trial(pool,start);
    if(!start) return renderTrial(data);
    const target=await launch(pool);
    if(!target) return null;
    return {target,reference:data.row.reference.replaceAll("-",""),remaining:Math.max(0,data.row.created_at.getTime()+900000-Date.now())};
  },async verifyIntents(){
    const {profile,testIntent}=await import("./intent.mjs");
    const merchant=await profile(pool);
    for(const app of ["any","phonepe","gpay","paytm","bhim"]) testIntent("simulation-"+randomUUID(),app,merchant);
    return true;
  },checkout:async (...args)=>(await import("./storefront.mjs")).simulate(pool,...args),deliver:async keys=>(await import("./delivery.mjs")).deliverPreview(pool,keys),manual:()=>manualPreview(pool),run:()=>exercise(pool),inspect:()=>exercise(pool,true),close:()=>pool.end()};
}

// No shopper input, external transfers, or production merchant credentials.
export async function exercise(db,readOnly=false) {
  const id=randomUUID();
  const key="preview-cancellation-v1";
  if(!readOnly) await db.query(`INSERT INTO youpi_preview.payment_sessions
    (id,merchant_id,order_id,attempt_id,amount_paise,method,idempotency_key)
    VALUES ($1,'preview',$2,$1,100,'MANUAL_UPI',$2)
    ON CONFLICT (merchant_id,idempotency_key) DO NOTHING`,[id,key]);
  const load=async()=>{
    const result=await db.query("SELECT * FROM youpi_preview.payment_sessions WHERE merchant_id='preview' AND idempotency_key=$1",[key]);
    const payment=new PaymentSessionRepository(db).mapRow(result.rows[0]);
    if(payment.orderId!==key || payment.amountPaise!==100n || payment.method!=="MANUAL_UPI") throw Error("Unexpected fixture");
    return payment;
  };
  const session=await load();
  if(!readOnly && session.status==="INITIATED" && isValidTransition(session.status,"CANCELLED"))
    await db.query("UPDATE youpi_preview.payment_sessions SET status='CANCELLED',updated_at=now() WHERE id=$1 AND status='INITIATED'",[session.id]);
  const saved=await load();
  const events=await db.query("SELECT event_type FROM youpi_preview.payment_webhook_outbox WHERE payment_id=$1",[saved.id]);
  if(saved.status!=="CANCELLED" || events.rows.length!==1 || events.rows[0].event_type!=="CANCELLED") throw Error("Cancellation mismatch");
  return {storage:"PostgreSQL",simulation:true,id:saved.id,status:saved.status,queuedEvents:1};
}

import {PreviewSessions} from "./sessions.mjs";
export async function manualPreview(db) {
  const repo=new PreviewSessions(db);
  let session=await repo.createManual("simulation-manual-v1",100);
  if(session.status==="INITIATED") session=await repo.transition(session.id,"ACTIVE");
  if(session.status==="ACTIVE") session=await repo.transition(session.id,"MANUAL_REVIEW","000000000001");
  if(session.status!=="MANUAL_REVIEW" || session.customerUtr!=="000000000001") throw Error("Unexpected manual test state");
  const events=await db.query("SELECT event_type FROM youpi_preview.payment_webhook_outbox WHERE payment_id=$1",[session.id]);
  if(events.rows.length!==1 || events.rows[0].event_type!=="MANUAL_REVIEW") throw Error("Unexpected review event");
  return {simulation:true,storage:"PostgreSQL",status:session.status,queuedEvents:1,settled:false};
}
