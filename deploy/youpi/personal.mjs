import {randomUUID} from "node:crypto";
import ejs from "ejs";
import link from "../../public/js/upi-intent.js";

export async function personal(db,issue=false) {
  const {rows:[p]}=await db.query("SELECT * FROM youpi_preview.personal_test WHERE singleton");
  if (!p || !/^[\w.-]+@[\w.-]+$/.test(p.vpa) || !p.payee) throw Error("Profile unavailable");
  if(!issue) return ejs.render(`<!doctype html><html lang="en"><head>
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>Personal UPI test</title>
  <style>body{max-width:440px;margin:6vh auto;padding:18px;font:17px/1.5 system-ui;color:#17202f}button,a{display:block;background:#ffd500;color:#17202f;padding:14px;border:0;border-radius:10px;font:inherit;text-decoration:none;text-align:center}</style></head>
  <body><h1>Personal &#8377;1 test</h1><strong><%= p.payee %></strong><p><%= p.vpa %></p>
  <% if(p.reference){ %><p>A link was already issued. Check your bank before taking further action. Do not pay again.</p>
  <% }else{ %><p>This is a real transfer. Check the name, UPI ID and amount inside PhonePe. Cancel if anything is unexpected.</p>
  <p id="note">Use Android Chrome. Preparing the link does not debit your account.</p>
  <button id="start">Prepare one &#8377;1 test</button>
  <script>
  const start=document.getElementById("start"),note=document.getElementById("note");
  start.onclick=async()=>{
    start.disabled=true;
    try{
      const r=await fetch("/personal-test/prepare",{method:"POST",headers:{"X-Trial":"1"}});
      if(!r.ok)throw Error();
      const {target}=await r.json();
      const a=document.createElement("a");
      a.href=target;a.textContent="Open PhonePe for INR 1";
      start.replaceWith(a);
      note.textContent="Tap once. Authorize only inside PhonePe.";
      const close=()=>{a.remove();note.textContent="Check PhonePe history and your account. Do not repeat the transfer."};
      a.onclick=()=>setTimeout(close,0);
      setTimeout(close,300000);
    }catch{note.textContent="Link unavailable. Check your account before retrying."}
  };
  </script><% } %></body></html>`,{p});
  if(p.reference)return null;
  const ref=randomUUID();
  const params=new URLSearchParams({pa:p.vpa,pn:p.payee,tr:ref.replaceAll("-",""),tn:"Personal test",am:"1.00",cu:"INR"});
  const target=link("upi://pay?"+params.toString().replaceAll("+","%20"),"phonepe",true);
  const saved=await db.query("UPDATE youpi_preview.personal_test SET reference=$1,issued_at=now() WHERE singleton AND reference IS NULL AND vpa=$2 AND payee=$3 RETURNING reference",[ref,p.vpa,p.payee]);
  return saved.rows.length ? {target}:null;
}
