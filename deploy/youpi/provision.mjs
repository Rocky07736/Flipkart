import {postgresSchema} from "./postgres-schema.mjs";
import {config,storage} from "./storage.mjs";
import pg from "pg";
import {randomBytes} from "node:crypto";
import {writeFileSync,existsSync,readFileSync} from "node:fs";
import assert from "node:assert/strict";

const file=process.env.PREVIEW_SECRET_FILE;
if(!file || existsSync(file)) throw Error("Choose a new private file outside the repo");
const db=new pg.Client(config(process.env.DATABASE_URL_UNPOOLED));
const url=new URL(process.env.DATABASE_URL);
if(url.hostname.replace("-pooler.","." )!==db.host || url.pathname.slice(1)!==db.database) throw Error("Neon endpoints differ");
url.username="youpi_preview_app";
url.password=randomBytes(32).toString("hex");
try {
  await db.connect();
  await db.query("BEGIN");
  await db.query("CREATE SCHEMA youpi_preview; SET LOCAL search_path TO youpi_preview");
  await db.query(postgresSchema());
  await db.query(`
    CREATE UNIQUE INDEX preview_request ON payment_sessions(merchant_id,idempotency_key);
    CREATE ROLE youpi_preview_app LOGIN PASSWORD '${url.password}';
    REVOKE ALL ON SCHEMA youpi_preview FROM PUBLIC;
    GRANT USAGE ON SCHEMA youpi_preview TO youpi_preview_app;
    GRANT SELECT,INSERT,UPDATE(status,updated_at) ON payment_sessions TO youpi_preview_app;
    GRANT SELECT,INSERT ON payment_webhook_outbox TO youpi_preview_app;
  `);
  await db.query("INSERT INTO merchants(id,business_name,slug,contact_email,contact_phone,webhook_secret) VALUES ('preview','Simulation','preview','test@example.invalid','0000000000',$1)",[randomBytes(32).toString("hex")]);
  await db.query(readFileSync(new URL("./manual-review.sql",import.meta.url),"utf8"));
  await db.query(readFileSync(new URL("./webhook.sql",import.meta.url),"utf8"));
  await db.query(readFileSync(new URL("./intent-profile.sql",import.meta.url),"utf8"));
  const access=await db.query("SELECT has_table_privilege('youpi_preview_app','public.store_orders','SELECT,INSERT,UPDATE,DELETE') AS allowed");
  assert.equal(access.rows[0].allowed,false);
  writeFileSync(file,"YOUPI_PREVIEW_DATABASE_URL="+url.href+"\n",{flag:"wx",mode:0o600});
  await db.query("COMMIT");
  console.log("Preview provisioned. Storefront order privileges absent.");
  const first=storage(url.href);
  const a=await first.run();
  await first.close();
  const second=storage(url.href);
  const results=await Promise.all([second.run(),second.run()]);
  await second.close();
  assert.deepEqual(results,[a,a]);
  console.log("Reconnection, cancellation and concurrent retries passed.");
} catch(e) {
  await db.query("ROLLBACK").catch(()=>{});
  console.error("Provision or check failed",e.code||e.name);
  process.exitCode=1;
} finally {await db.end()}
