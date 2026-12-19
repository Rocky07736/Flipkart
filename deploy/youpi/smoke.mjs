import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const password=randomBytes(32).toString("hex");
const server=spawn(process.execPath,["preview.mjs"],{env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,
  PORT:"18219",RENDER_EXTERNAL_URL:"https://example-preview.onrender.com",PREVIEW_PASSWORD:password},
  stdio:["ignore","ignore","pipe"]});
let errors="";
server.stderr.on("data",chunk=>errors+=chunk);
try {
  const base="http://127.0.0.1:18219";
  for(let i=0;i<50 && server.exitCode===null;i++){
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
} finally {server.kill();}
