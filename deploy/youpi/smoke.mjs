import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const password=randomBytes(32).toString("hex");
const server=spawn(process.execPath,["preview.mjs"],{env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,
  PREVIEW_MERCHANT_KEY:randomBytes(32).toString("hex"),PREVIEW_WEBHOOK_SECRET:randomBytes(32).toString("hex"),
  YOUPI_PREVIEW_DATABASE_URL:process.env.YOUPI_PREVIEW_DATABASE_URL,PORT:"18219",RENDER_EXTERNAL_URL:"https://example-preview.onrender.com",PREVIEW_PASSWORD:password},
  stdio:["ignore","ignore","pipe"]});
let errors="";
server.stderr.on("data",chunk=>errors+=chunk);
try {
  const base="http://127.0.0.1:18219";
  for(let i=0;i<200 && server.exitCode===null;i++){
    await new Promise(f=>setTimeout(f,200));
    if(await fetch(base+"/health").then(r=>r.ok).catch(()=>false)) break;
  }
  if(server.exitCode!==null) throw Error(errors.slice(-900));
  const headers={Authorization:"Basic "+Buffer.from("preview:"+password).toString("base64")};
  for(const [path,code,method] of [["/health",200],["/api/v1/health",200],["/youpi.js",200],["/admin",404],["/api/v1/payments",405,"POST"]]){
    const r=await fetch(base+path,{headers,method});
    console.log(path,r.status);
    assert.equal(r.status,code);
  }
  assert.equal((await fetch(base+"/")).status,401);
  assert.equal((await fetch(base+"/storage")).status,401);
  assert.equal((await fetch(base+"/simulation")).status,401);
  const ready=await fetch(base+"/ready");
  assert.equal(ready.status,process.env.YOUPI_PREVIEW_DATABASE_URL ? 204 : 503);
  assert.equal(await ready.text(),"");
  const storage=await fetch(base+"/storage",{headers});
  if(process.env.YOUPI_PREVIEW_DATABASE_URL) {
    assert.equal(storage.status,200);
    for(let i=0;i<60;i++){
      if ((await fetch(base+"/ready/delivery")).status===204) break;
      await new Promise(f=>setTimeout(f,500));
    }
    const review=await (await fetch(base+"/simulation",{headers})).json();
    assert.equal(review.status,"MANUAL_REVIEW");
    assert.equal(review.settled,false);
    assert.equal(review.webhook.receipts,1);
    assert.equal(review.webhook.authenticated,true);
    assert.equal((await fetch(base+"/checkout")).status,401);
    const page=await (await fetch(base+"/checkout",{headers})).text();
    assert.match(page,/Test checkout/);
    assert.doesNotMatch(page,/upi:\/\/|intent:\/\/|id="utr-form"/);
    const order=page.match(/"X-Order-Id":"([^"]+)"/)[1];
    const token=page.match(/"X-Order-Token":"([^"]+)"/)[1];
    const submit=(origin,proof)=>fetch(base+"/checkout/simulate",{method:"POST",headers:{
      ...headers,origin,"X-Preview":"1","X-Order-Id":order,"X-Order-Token":proof}});
    const origin="https://example-preview.onrender.com";
    assert.equal((await submit("https://example.org",token)).status,403);
    assert.equal((await submit(origin,"wrong")).status,409);
    const first=await (await submit(origin,token)).json();
    assert.equal(first.status,"verifying");
    assert.match(first.intent.mcc,/^[0-9]{4}$/);
    assert.equal((await fetch(base+"/ready/intent")).status,204);
    assert.equal(first.settled,false);
    assert.deepEqual(await (await submit(origin,token)).json(),first);
    console.log("Checkout, origin, token, replay and manual review passed");
    assert.equal((await storage.json()).status,"CANCELLED");
  } else assert.equal(storage.status,503);
  console.log("Storage authorization and configuration passed");
} finally {server.kill();}
