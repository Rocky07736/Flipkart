import {randomUUID} from "node:crypto";
import ejs from "ejs";
import {profile} from "./intent.mjs";
import link from "../../public/js/upi-intent.js";

export async function trial(db,start=false) {
  const merchant=await profile(db);
  if(start) await db.query(`INSERT INTO youpi_preview.intent_trial(reference,amount_paise,vpa,qr_name,mcc)
    VALUES($1,100,$2,$3,$4) ON CONFLICT(singleton) DO NOTHING`,
    [randomUUID(),merchant.vpa,merchant.qr_name,merchant.mcc]);
  const {rows:[row]}=await db.query(`SELECT *,created_at+interval '15 minutes'>now() AS valid
    FROM youpi_preview.intent_trial WHERE singleton`);
  if(row && (row.vpa!==merchant.vpa || row.qr_name!==merchant.qr_name || row.mcc!==merchant.mcc || row.amount_paise!==100))
    throw Error("Profile changed");
  return {merchant,row};
}
export async function launch(db){
  const {row}=await trial(db);
  if(!row?.valid || row.launched_at || row.confirmed_at) return null;
  const tr=row.reference.replaceAll("-","");
  const params=new URLSearchParams({pa:row.vpa,pn:row.qr_name,mc:row.mcc,tr,tn:"Order "+tr,am:"1.00",cu:"INR"});
  const uri="upi://pay?"+params.toString().replaceAll("+","%20");
  const target=link(uri,"phonepe",true);
  const result=await db.query(`UPDATE youpi_preview.intent_trial SET launched_at=now()
    WHERE reference=$1 AND launched_at IS NULL AND confirmed_at IS NULL
    AND created_at+interval '15 minutes'>now() RETURNING reference`,[row.reference]);
  return result.rows.length ? target : null;
}
export function renderTrial(data) {
  return ejs.render(`<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>PhonePe merchant test</title>
  <style>body{font:17px/1.5 system-ui;background:#f3f6fb;color:#17202f;margin:0}
  main{max-width:450px;margin:6vh auto;padding:22px;background:white;border-radius:16px;overflow-wrap:anywhere}
  button,a{display:block;padding:14px;background:#ffd500;border:0;border-radius:10px;font:inherit;color:#17202f;text-decoration:none;text-align:center}
  small{display:block;margin:16px 0}</style></head><body><main>
  <strong>Rocky Kumar &middot; Merchant test</strong><h1>Real &#8377;1 payment</h1>
  <p>QR name: <%= merchant.qr_name %><br>UPI ID: <%= merchant.vpa %><br>MCC: <%= merchant.mcc %></p>
  <% if(row){ %><small>Reference: <%= row.reference.replaceAll("-","") %></small><% } %>
  <% if(row?.confirmed_at){ %>Bank credit confirmed. Do not pay again.
  <% }else if(row?.launched_at){ %>Link issued. Check both bank accounts before doing anything else. Do not pay again.
  <% }else if(row && !row.valid){ %>Window closed. Do not pay again.
  <% }else{ %>
  <p>Use Android Chrome with PhonePe installed. Check the recipient and amount in PhonePe before authorizing. Cancel if unexpected.</p>
  <p id="note">Prepare a single test reference valid here for 15 minutes. This step does not move money.</p>
  <button id="prepare">Prepare &#8377;1 test</button>
  <script>
  const button=document.getElementById("prepare"), note=document.getElementById("note");
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const r=await fetch("/merchant-test/prepare",{method:"POST",headers:{"X-Trial":"1"}});
      if(!r.ok) throw Error();
      const {target,reference}=await r.json();
      const a=document.createElement("a");
      a.href=target;a.textContent="Open PhonePe for INR 1";
      note.textContent="Reference: "+reference+". Tap once. Confirm only in PhonePe.";
      button.replaceWith(a);
      a.onclick=()=>{setTimeout(()=>{a.remove();note.textContent="Check the debit and receiving account. Do not pay again.";},0)};
      setTimeout(()=>a.remove(),r.headers.get("X-Remaining-Ms")*1);
    }catch{note.textContent="Unable to issue another link. Refresh to check the test. Do not pay again.";}
  };
  </script><% } %></main></body></html>`,data);
}
