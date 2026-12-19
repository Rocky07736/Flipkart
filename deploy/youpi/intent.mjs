import {buildUpiUri} from "./upstream/packages/common/src/upi.js";
import link from "../../public/js/upi-intent.js";

// No real payee or launch URL is returned by this preview.
export function testIntent(orderId,choice) {
  const tr=orderId.replace(/^simulation-/,"").replaceAll("-","");
  const params=new URL(buildUpiUri({payeeVpa:"fixture@invalid",payeeName:"Preview only",
    amountPaise:100n,transactionRef:tr})).searchParams;
  params.set("tr",tr);
  params.set("cu","INR");
  const uri="upi://pay?"+params.toString().replaceAll("+","%20");
  const target=link(uri,choice,true);
  if(new URL(target).search!==new URL(uri).search) throw Error("Intent changed payment data");
  return {choice,reference:tr,amount:params.get("am"),currency:params.get("cu")};
}
