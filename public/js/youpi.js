(() => {
  const el = id => document.getElementById(id);
  const id = el("payment").dataset.id;
  const url = "/youpi/" + id;
  const button = el("continue-button");
  const portal = el("portal");
  const app = el("pay-app");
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
      if (result.uri && Date.parse(result.expires)>Date.now()) {
        expires = Date.parse(result.expires);
        document.querySelector(".qr-img").src = el("download-qr").href = result.qr;
        el("upi-qr").style.display = "";
        app.href = result.uri;
        el("message").textContent = "Scan once or tap UPI under All Payment Options.";
      } else {
        hideQr();
        const pending = result.status === "Payment Pending";
        portal.hidden = !pending;
        el("message").textContent = pending ? "Complete activation in YouPI, then return here." :
          "Do not pay again. Check your bank statement and contact the merchant if debited.";
      }
    } catch {
      hideQr();
      el("message").textContent = "Status unavailable. Retrying automatically. Do not pay twice.";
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
