import {randomUUID,createHash} from "node:crypto";
import link from "../../public/js/upi-intent.js";

const key="paytm-owner-inr1-v1";
export async function paytm(db,vpa,retry=false){
  const attempt=retry ? key+"-retry" : key;
  if(retry){
    const {rows}=await db.query("SELECT id FROM youpi_preview.payment_sessions WHERE merchant_id='preview' AND idempotency_key=$1 AND status='INITIATED' AND expires_at<=now() AND customer_utr IS NULL AND amount_paise=100",[key]);
    if(!rows.length)return vpa===undefined ? "Retry unavailable. The first test must have expired (5 minutes) with no submitted UTR. Check both accounts before retrying." : null;
  }
  if(vpa===undefined){
    const {rows}=await db.query("SELECT id FROM youpi_preview.payment_sessions WHERE merchant_id='preview' AND idempotency_key=$1",[attempt]);
    return page(rows.length>0,retry);
  }
  if(typeof vpa!=="string" || createHash("sha256").update(vpa).digest("hex")!=="89818d7f6eac23631503ab0a368cbc5eaef063e8955fe5b00b87257b0b76b141")return null;
  const id=randomUUID(),tr=id.replaceAll("-","");
  const params=new URLSearchParams({pa:vpa,pn:"Rocky Kumar",tr,tn:"Order "+tr,am:"1.00",cu:"INR"});
  const target=link("upi://pay?"+params.toString().replaceAll("+","%20"),"any",true);
  const {rows}=await db.query(`INSERT INTO youpi_preview.payment_sessions
    (id,merchant_id,order_id,attempt_id,amount_paise,method,idempotency_key,expires_at)
    VALUES ($1,'preview',$2,$1,100,'MANUAL_UPI',$2,now()+interval '5 minutes')
    ON CONFLICT (merchant_id,idempotency_key) DO NOTHING RETURNING id`,[id,attempt]);
  return rows.length ? {target,tr}:null;
}
function page(issued,retry){
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Rocky Kumar | Paytm Business test</title>
  <style>body{max-width:420px;margin:7vh auto;padding:20px;font:17px/1.5 Arial;color:#17202f}button,a,input{display:block;box-sizing:border-box;width:100%;padding:14px;margin:16px 0;border-radius:10px;font:inherit}button,a{background:#ffd500;border:none;color:inherit;text-align:center;text-decoration:none}</style>
  <h1>Rocky Kumar · ₹1</h1><p>Paytm Business · Real UPI Intent test</p>
  <p>Check the name, UPI ID and ₹1 in your payment app before approving. Cancel if anything differs.</p>
  ${issued?"<p>A link was already issued. Check your bank and do not pay again.</p>":`
  ${retry ? '<label><input type="checkbox" id="clear">I checked both accounts. The first attempt failed, was cancelled or never started. Nothing is pending, debited or credited. I will not use the old link.</label>' : ""}
  <label>Receiving Paytm Business UPI ID<input autocomplete="off" autocapitalize="none" spellcheck="false" id="vpa"></label>
  <p id="note" role="status">Prepare once on Android Chrome. Only one link will be issued.</p>
  <button id="start">Prepare ₹1 test</button>
  <script>
  const start=document.querySelector("#start"),note=document.querySelector("#note"),input=document.querySelector("#vpa");
  start.onclick=async()=>{
    if(!/Android/.test(navigator.userAgent)||!navigator.userAgent.includes("Chrome/")){note.textContent="Use Android Chrome.";return}
    const check=document.querySelector("#clear");
    if(check && !check.checked){note.textContent="Check both accounts before retrying.";return}
    start.disabled=true;
    try{
      const r=await fetch("/paytm-test/prepare",{method:"POST",headers:{"X-Trial":check?"retry-confirmed":"1","X-Payee":input.value.trim()}});
      if(!r.ok)throw Error();
      const {target,tr}=await r.json();
      input.disabled=true;
      const a=document.createElement("a");a.href=target;a.textContent="Continue";
      start.replaceWith(a);
      note.textContent="Tap Continue once. Reference "+tr;
      const close=()=>{a.remove();note.textContent="Check the receiving account. Do not pay again. Reference "+tr};
      a.onclick=()=>setTimeout(close,0);setTimeout(close,300000);
    }catch{note.textContent="Link unavailable. Reload to check whether a link was issued and verify the UPI ID."}
  };
  </script>`}</html>`;
}
