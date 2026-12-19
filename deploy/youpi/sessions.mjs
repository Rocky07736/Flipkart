import {randomUUID,createHmac} from "node:crypto";
import {PaymentSessionRepository} from "./upstream/packages/db/src/repositories/payment-session.repository.js";
import {isValidTransition} from "./upstream/packages/common/src/state-transitions.js";

const table="youpi_preview.payment_sessions";
const check=(condition)=>{if(!condition) throw Error("Invalid preview transaction");};
export class PreviewSessions extends PaymentSessionRepository {
  async createManual(orderId,amountPaise) {
    check(/^simulation-[a-z0-9-]{1,70}$/.test(orderId) && Number.isSafeInteger(amountPaise) && amountPaise>0);
    const id=randomUUID();
    const {rows}=await this.db.query(`INSERT INTO ${table}
      (id,merchant_id,order_id,attempt_id,amount_paise,method,idempotency_key,expires_at)
      VALUES ($1,'preview',$2,$1,$3,'MANUAL_UPI',$2,now()+interval '10 minutes')
      ON CONFLICT(merchant_id,idempotency_key) DO UPDATE SET updated_at=payment_sessions.updated_at
      WHERE payment_sessions.amount_paise=EXCLUDED.amount_paise AND payment_sessions.order_id=EXCLUDED.order_id
      RETURNING *`,[id,orderId,amountPaise]);
    check(rows.length===1);
    return this.mapRow(rows[0]);
  }

  async load(id) {
    const {rows}=await this.db.query(`SELECT * FROM ${table} WHERE id=$1 AND merchant_id='preview'
      AND order_id LIKE 'simulation-%' AND method='MANUAL_UPI'`,[id]);
    check(rows.length===1);
    return this.mapRow(rows[0]);
  }

  async transition(id,next,utr=null) {
    const before=await this.load(id);
    const review=next==="MANUAL_REVIEW";
    check(["ACTIVE","CANCELLED","EXPIRED","MANUAL_REVIEW"].includes(next));
    check(review ? typeof utr==="string" && /^\d{12}$/.test(utr) : utr===null);
    if(before.status===next) { check(before.customerUtr===utr); return before; }
    check(isValidTransition(before.status,next) && (!review || before.status==="ACTIVE"));
    const {rows}=await this.db.query(`UPDATE ${table} SET status=$1,updated_at=now(),
      customer_utr=$2,utr_submitted_at=CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
      WHERE id=$3 AND merchant_id='preview' AND status=$4 AND customer_utr IS NULL
      AND (CASE WHEN $1='EXPIRED' THEN expires_at<=now() ELSE expires_at>now() END)
      RETURNING *`,[next,utr,id,before.status]);
    if(rows.length) return this.mapRow(rows[0]);
    const retry=await this.load(id);
    check(retry.status===next && retry.customerUtr===utr);
    return retry;
  }

  async reviewEvent(id,secret) {
    const payment=await this.load(id);
    check(payment.status==="MANUAL_REVIEW" && payment.customerUtr && secret.length>=32);
    const {rows}=await this.db.query("SELECT event_type FROM youpi_preview.payment_webhook_outbox WHERE payment_id=$1",[id]);
    check(rows.length===1 && rows[0].event_type===payment.status);
    const body=Buffer.from(JSON.stringify({
      event:payment.status,paymentId:id,orderId:payment.orderId,amountPaise:Number(payment.amountPaise),
      currency:payment.currency,method:payment.method,utr:payment.customerUtr,
      timestamp:payment.updatedAt.getTime(),deliveryId:id+"-review",simulation:true
    }));
    return {body,signature:"sha256="+createHmac("sha256",secret).update(body).digest("hex")};
  }
}
