(() => {
  const el = id => document.getElementById(id);
  const id = el("payment").dataset.id;
  const url = "/youpi/" + id;
  const button = el("continue-button");
  const portal = el("portal");
  const app = el("pay-app");
  const form = el("utr-form");
  let submitted = false;
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector("button");
    submit.disabled = true;
    try {
      const response = await fetch(url+"/utr",{
        method:"POST",headers:{"Content-Type":"application/json","X-Checkout":"1"},
        body:JSON.stringify({utr:el("utr").value}),signal:AbortSignal.timeout(12000)
      });
      if (response.status !== 202) throw Error();
      submitted = true;
      form.hidden = portal.hidden = true;
      hideQr();
      el("status").textContent = "Pending Verification";
      el("message").textContent = "Reference received. Please do not pay again.";
    } catch {
      el("utr-note").textContent = "Could not confirm submission. Check your reference or submit it in the original YouPI tab. Do not pay again.";
    } finally { submit.disabled = false; }
  };
  let expires = 0;
  function hideQr() {
    expires = 0;
    el("upi-qr").style.display = "none";
    el("download-qr").removeAttribute("href");
    app.href = "#upi-option";
    el("qr-countdown").textContent = "--:--";
  }
  setInterval(() => {
    if (!expires) return;
    const left = Math.ceil((expires-Date.now())/1000);
    if (left <= 0) return hideQr();
    el("qr-countdown").textContent = Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
  },1000);

  async function refresh() {
    try {
      const response = await fetch(url,{signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error();
      const result = await response.json();
      el("status").textContent = result.status;
      if (result.status === "Payment Successful") {
        location.replace("/success?orderId="+id);
        return;
      }
      if (submitted && result.status === "Payment Pending") {
        el("status").textContent = "Pending Verification";
      } else if (result.uri && Date.parse(result.expires)>Date.now()) {
        form.hidden = false;
        expires = Date.parse(result.expires);
        document.querySelector(".qr-img").src = el("download-qr").href = result.qr;
        el("upi-qr").style.display = "";
        app.href = result.uri;
        el("message").textContent = "Pay once, then submit your UTR here or in YouPI.";
      } else {
        hideQr();
        const pending = result.status === "Payment Pending";
        form.hidden = true;
        portal.hidden = !pending;
        if (result.status === "Pending Verification") {
          button.textContent = "Under review";
          el("message").textContent = "The merchant will verify the bank credit. Do not pay again.";
          setTimeout(refresh,15000);
          return;
        }
        el("message").textContent = pending ? "Complete activation in YouPI, then return here." :
          "Do not pay again. Check your bank statement and contact the merchant if debited.";
      }
    } catch {
      hideQr();
      form.hidden = true;
      el("message").textContent = "Status unavailable. Check your original YouPI tab. Do not pay twice.";
    }
    setTimeout(refresh,5000);
  }
  button.onclick = async () => {
    button.disabled = true;
    try {
      const response = await fetch(url+"/start",{method:"POST",headers:{"X-Checkout":"1"}});
      if (!response.ok) throw Error();
      portal.href = (await response.json()).url;
      portal.hidden = false;
      button.textContent = "Session started";
      portal.scrollIntoView({block:"center"});
      portal.click();
      refresh();
    } catch {
      button.disabled = false;
      el("message").textContent = "Could not open YouPI. Check admin access and gateway availability, then retry.";
    }
  };
})();
