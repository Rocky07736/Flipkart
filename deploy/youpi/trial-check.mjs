import {PGlite} from "@electric-sql/pglite";
import {trial,launch,renderTrial} from "./trial.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const db=new PGlite();
try{
await db.exec("CREATE SCHEMA youpi_preview; CREATE ROLE youpi_preview_app;CREATE TABLE youpi_preview.intent_profile(merchant_id text,vpa text,qr_name text,mcc text);INSERT INTO youpi_preview.intent_profile VALUES('preview','test@invalid','Test','5411')");
await db.exec(readFileSync("./trial.sql","utf8"));
assert.match(renderTrial(await trial(db)),/Prepare/);
const first=await trial(db,true);
assert.equal((await trial(db,true)).row.reference,first.row.reference);
const targets=(await Promise.all([launch(db),launch(db)])).filter(Boolean);
assert.equal(targets.length,1);
const u=new URL(targets[0]);
assert.equal(u.searchParams.get("tr"),first.row.reference.replaceAll("-",""));
assert.equal(u.searchParams.get("am"),"1.00");
assert.equal(u.searchParams.get("mc"),"5411");
assert.match(u.hash,/package=com.phonepe.app;/);
assert.match(renderTrial(await trial(db)),/Link issued/);
assert.equal(await launch(db),null);
console.log("Single issuance and merchant fields passed");
}finally{await db.close()}
