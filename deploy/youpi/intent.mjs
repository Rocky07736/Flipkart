import {buildUpiUri} from "./upstream/packages/common/src/upi.js";
import link from "../../public/js/upi-intent.js";

// No real payee or launch URL is returned by this preview.
export async function profile(db){
  const {rows:[merchant]}=await db.query("SELECT vpa,qr_name,mcc FROM youpi_preview.intent_profile WHERE merchant_id='preview'");
  if(!merchant?.qr_name?.trim() || !/^[0-9]{4}$/.test(merchant.mcc) || merchant.mcc==="0000")
    throw Error("Missing preview profile");
  return merchant;
}
export function testIntent(orderId,choice,merchant) {
  const tr=orderId.replace(/^simulation-/,"").replaceAll("-","");
  const params=new URL(buildUpiUri({payeeVpa:merchant.vpa,payeeName:merchant.qr_name,
    amountPaise:100n,transactionRef:tr})).searchParams;
  params.set("tr",tr);
  params.set("cu","INR");
  params.set("mc",merchant.mcc);
  const uri="upi://pay?"+params.toString().replaceAll("+","%20");
  const target=link(uri,choice,true);
  if(new URL(target).search!==new URL(uri).search) throw Error("Intent changed payment data");
  const p=new URL(target).searchParams;
  if(p.get("pa")!==merchant.vpa || p.get("pn")!==merchant.qr_name || p.get("mc")!==merchant.mcc || p.get("tr")!==tr || p.get("am")!=="1.00") throw Error("Merchant mismatch");
  return {choice,mcc:merchant.mcc,reference:tr,amount:params.get("am"),currency:params.get("cu")};
}
