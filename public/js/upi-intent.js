(function(root) {
  const apps=Object.freeze({
    any:"",phonepe:"com.phonepe.app",gpay:"com.google.android.apps.nbu.paisa.user",
    paytm:"net.one97.paytm",bhim:"in.org.npci.upiapp"
  });
  function link(uri, choice, androidChrome) {
    if(!Object.hasOwn(apps,choice) || typeof uri!=="string" || !/^upi:\/\/pay\?[^#\s]+$/.test(uri))
      throw Error("Invalid UPI request");
    const fields=new URL(uri).searchParams;
    if([...fields.keys()].some(k=>fields.getAll(k).length!==1) ||
      !fields.get("pa") || !fields.get("pn") || !/^[A-Za-z0-9]{1,35}$/.test(fields.get("tr")||"") ||
      !/^\d+\.\d{2}$/.test(fields.get("am")||"") || Number(fields.get("am"))<=0 ||
      fields.get("cu")!=="INR" || (fields.has("mc") && !/^\d{4}$/.test(fields.get("mc"))))
      throw Error("Incomplete UPI request");
    if(!androidChrome) return uri;
    const target=apps[choice] ? "package="+apps[choice]+";" : "";
    return uri.replace(/^upi:/,"intent:")+"#Intent;scheme=upi;"+target+"end";
  }
  if(typeof module!=="undefined") module.exports=link;
  else root.upiIntentLink=link;
})(globalThis);
