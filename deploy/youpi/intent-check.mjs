import assert from "node:assert/strict";
import {testIntent} from "./intent.mjs";
import link from "../../public/js/upi-intent.js";
const apps={any:"",phonepe:"com.phonepe.app",gpay:"com.google.android.apps.nbu.paisa.user",paytm:"net.one97.paytm",bhim:"in.org.npci.upiapp"};
const uri="upi://pay?pa=fixture%40invalid&pn=Test%20Merchant&tr=ab123&am=1.00&cu=INR";
for(const [key,pkg] of Object.entries(apps)){
  const intent=link(uri,key,true);
  assert.equal(intent,uri.replace("upi:","intent:")+"#Intent;scheme=upi;"+(pkg?"package="+pkg+";":"")+"end");
  assert.equal(link(uri,key,false),uri);
  assert.deepEqual(testIntent("simulation-ab123",key,{vpa:"fixture@invalid",qr_name:"Test Merchant",mcc:"5411"}),{mcc:"5411",choice:key,reference:"ab123",amount:"1.00",currency:"INR"});
}
for(const bad of ["xxx","__proto__","any;end"])assert.throws(()=>link(uri,bad,true));
for(const bad of [uri+"&am=5.00",uri+"#Intent",uri.replace("cu=INR","cu=USD"),uri.replace("1.00","0.00")])
  assert.throws(()=>link(bad,"any",true));
console.log("All five UPI choices, fallback and invalid link checks passed");
