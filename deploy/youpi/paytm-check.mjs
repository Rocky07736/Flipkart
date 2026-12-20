import {PGlite} from "@electric-sql/pglite";
import {postgresSchema} from "./postgres-schema.mjs";
import {paytm} from "./paytm.mjs";
import assert from "node:assert/strict";
import pg from "pg";
const db=new PGlite();
// Match node-postgres text decoding for BIGINT columns returned by the preview query.
const query=db.query.bind(db);
db.query=async(...args)=>{
  const result=await query(...args);
  for(const field of result.fields || []) {
    if(field.dataTypeID===20) for(const row of result.rows){
      if(row[field.name]!=null)row[field.name]=pg.types.getTypeParser(20)(String(row[field.name]));
    }
  }
  return result;
};
try{
await db.exec("CREATE SCHEMA youpi_preview; SET search_path TO youpi_preview;"+postgresSchema());
await db.exec("CREATE UNIQUE INDEX preview_request ON payment_sessions(merchant_id,idempotency_key); INSERT INTO merchants(id,business_name,slug,contact_email,contact_phone,webhook_secret) VALUES ('preview','Test','preview','test@example.invalid','0000000000','test')");
assert.match(await paytm(db),/Prepare/);
assert.equal(await paytm(db,"other@invalid"),null);
const vpa=process.env.PAYTM_TEST_UPI_ID;
assert.ok(vpa);
assert.match(await paytm(db,undefined,true),/No first Paytm test/);
assert.equal(await paytm(db,vpa,true),null);
const results=(await Promise.all([paytm(db,vpa),paytm(db,vpa)])).filter(Boolean);
assert.equal(results.length,1);
const u=new URL(results[0].target);
assert.equal(u.hash,"#Intent;scheme=upi;end");
assert.equal(u.searchParams.get("pa"),vpa);
assert.equal(u.searchParams.get("am"),"1.00");
const {rows:[row]}=await db.query("SELECT * FROM payment_sessions");
assert.equal(row.id.replaceAll("-",""),u.searchParams.get("tr"));
assert.equal(row.status,"INITIATED");
assert.equal(row.amount_paise,"100");
assert.match(await paytm(db),/already issued/);
assert.equal(await paytm(db,vpa,true),null);
assert.match(await paytm(db,undefined,true),/seconds/);
await db.query("UPDATE payment_sessions SET expires_at=now()-interval '1 minute'");
assert.match(await paytm(db,undefined,true),/I checked both accounts/);
await db.query("UPDATE payment_sessions SET amount_paise=101");
assert.equal(await paytm(db,vpa,true),null);
await db.query("UPDATE payment_sessions SET amount_paise=100, customer_utr='000000000001'");
assert.match(await paytm(db,undefined,true),/UTR was submitted/);
assert.equal(await paytm(db,vpa,true),null);
await db.query("UPDATE payment_sessions SET customer_utr=NULL");
const retries=(await Promise.all([paytm(db,vpa,true),paytm(db,vpa,true)])).filter(Boolean);
assert.equal(retries.length,1);
assert.notEqual(retries[0].tr,results[0].tr);
assert.equal(await paytm(db,vpa,true),null);
assert.match(await paytm(db,undefined,true),/retry link was already issued/);
assert.equal(await paytm(db,vpa,"fresh"),null);
await db.query("UPDATE payment_sessions SET expires_at=now()-interval '1 minute'");
assert.match(await paytm(db,undefined,true),/fresh-confirmed/);
await db.query("UPDATE payment_sessions SET customer_utr='000000000002' WHERE idempotency_key LIKE '%-retry'");
assert.equal(await paytm(db,vpa,"fresh"),null);
await db.query("UPDATE payment_sessions SET customer_utr=NULL");
const fresh=(await Promise.all([paytm(db,vpa,"fresh"),paytm(db,vpa,"fresh")])).filter(Boolean);
assert.equal(fresh.length,1);
assert.notEqual(fresh[0].tr,retries[0].tr);
assert.equal(await paytm(db,vpa,"fresh"),null);
console.log("Paytm duplicate, amount, reference and status checks passed");
}finally{await db.close()}
