import assert from "node:assert/strict";
import {postgresSchema} from "./postgres-schema.mjs";
import {PGlite} from "@electric-sql/pglite";
import {exercise} from "./storage.mjs";
const db=new PGlite();
try {
  await db.exec(postgresSchema());
  await db.exec(postgresSchema());
  await db.exec(`
    INSERT INTO merchants(id,business_name,slug,contact_email,contact_phone,webhook_secret)
      VALUES ('m','Fixture','fixture','test@example.invalid','0000000000','unused');
    INSERT INTO payment_sessions(id,merchant_id,order_id,amount_paise) VALUES ('p','m','o',100);
    UPDATE payment_sessions SET status='PROCESSING' WHERE id='p';
  `);
  const events=async()=> (await db.query("SELECT event_type FROM payment_webhook_outbox")).rows;
  assert.deepEqual(await events(),[]);
  await db.exec("BEGIN; UPDATE payment_sessions SET status='FAILED'; ROLLBACK;");
  assert.deepEqual(await events(),[]);
  await db.exec("UPDATE payment_sessions SET status='MANUAL_REVIEW'; UPDATE payment_sessions SET status='MANUAL_REVIEW';");
  assert.deepEqual(await events(),[{event_type:"MANUAL_REVIEW"}]);
  await db.exec("CREATE SCHEMA youpi_preview; SET search_path TO youpi_preview");
  await db.exec(postgresSchema());
  await db.exec("CREATE UNIQUE INDEX preview_request ON payment_sessions(merchant_id,idempotency_key); INSERT INTO merchants(id,business_name,slug,contact_email,contact_phone,webhook_secret) VALUES ('preview','Simulation','preview','test@example.invalid','0000000000','unused')");
  const {checkCheckout}=await import("./checkout-check.mjs");
  await db.exec("CREATE UNIQUE INDEX preview_claim ON payment_sessions(merchant_id,customer_utr) WHERE customer_utr IS NOT NULL");
  await checkCheckout(db);
  await checkCheckout(db);
  const {readFileSync}=await import("node:fs");
  const {randomBytes}=await import("node:crypto");
  const {deliverPreview}=await import("./delivery.mjs");
  await db.exec("CREATE ROLE youpi_preview_app;");
  await db.exec(readFileSync("./webhook.sql","utf8"));
  const keys={apiKey:randomBytes(32).toString("hex"),secret:randomBytes(32).toString("hex")};
  const receipt=await deliverPreview(db,keys,true);
  assert.equal(receipt.settled,false);
  assert.deepEqual(await deliverPreview(db,keys),receipt);
  assert.equal((await db.query("SELECT attempt_count FROM webhook_deliveries")).rows[0].attempt_count,2);
  console.log("Merchant auth, signed delivery, retry and replay checks passed");
  const original=await exercise(db);
  assert.deepEqual(await exercise(db),original);
  console.log("Schema, repeat migration, rollback and duplicate event checks passed");
} finally { await db.close(); }
