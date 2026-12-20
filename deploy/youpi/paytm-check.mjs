import {PGlite} from "@electric-sql/pglite";
import {postgresSchema} from "./postgres-schema.mjs";
import {paytm} from "./paytm.mjs";
import assert from "node:assert/strict";
const db=new PGlite();
try{
await db.exec("CREATE SCHEMA youpi_preview; SET search_path TO youpi_preview;"+postgresSchema());
await db.exec("CREATE UNIQUE INDEX preview_request ON payment_sessions(merchant_id,idempotency_key); INSERT INTO merchants(id,business_name,slug,contact_email,contact_phone,webhook_secret) VALUES ('preview','Test','preview','test@example.invalid','0000000000','test')");
assert.match(await paytm(db),/Prepare/);
assert.equal(await paytm(db,"other@invalid"),null);
const vpa=process.env.PAYTM_TEST_UPI_ID;
assert.ok(vpa);
const results=(await Promise.all([paytm(db,vpa),paytm(db,vpa)])).filter(Boolean);
assert.equal(results.length,1);
const u=new URL(results[0].target);
assert.equal(u.hash,"#Intent;scheme=upi;end");
assert.equal(u.searchParams.get("pa"),vpa);
assert.equal(u.searchParams.get("am"),"1.00");
const {rows:[row]}=await db.query("SELECT * FROM payment_sessions");
assert.equal(row.id.replaceAll("-",""),u.searchParams.get("tr"));
assert.equal(row.status,"INITIATED");
assert.match(await paytm(db),/already issued/);
console.log("Paytm duplicate, amount, reference and status checks passed");
}finally{await db.close()}
