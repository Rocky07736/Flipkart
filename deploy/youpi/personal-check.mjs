import {personal} from "./personal.mjs";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const db=new PGlite();
try{
await db.exec("CREATE SCHEMA youpi_preview;CREATE ROLE youpi_preview_app;");
await db.exec(readFileSync("./personal.sql","utf8"));
await db.exec("INSERT INTO youpi_preview.personal_test(vpa,payee) VALUES ('fixture@invalid','Test')");
assert.match(await personal(db),/Prepare one/);
const links=(await Promise.all([personal(db,true),personal(db,true)])).filter(Boolean);
assert.equal(links.length,1);
const u=new URL(links[0].target);
assert.equal(u.searchParams.get("am"),"1.00");
assert.equal(u.searchParams.has("mc"),false);
assert.equal(u.searchParams.get("pa"),"fixture@invalid");
assert.match(u.hash,/package=com.phonepe.app;/);
assert.equal(await personal(db,true),null);
console.log("Single personal test passed");
}finally{await db.close()}
