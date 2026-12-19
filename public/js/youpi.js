(() => {
  const el = id => document.getElementById(id);
  const {id, enabled, direct} = el("payment").dataset;
  const button = el("continue-button");
  const portal = el("portal");
  const app = el("pay-app");
  const form = el("utr-form");
  const message = el("message");
  const url = "/youpi/" + id;
  const isDirect = direct === "true";
  const androidChrome = /Android/i.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent) &&
    !/; wv\)|FBAN|FBAV|Instagram|SamsungBrowser|EdgA|OPR\//i.test(navigator.userAgent);
  const hint = document.querySelector("#qr-payment-instruction span");
  const choice=el("upi-app");
  if(choice && androidChrome && isDirect) {
    el("app-choice").hidden=false;
    el("app-choice").style.display="flex";
    choice.onchange=()=>{
      if(expires>Date.now() && !submitted) button.href=window.upiIntentLink(app.href,choice.value,true);
    };
  }
  let expires = 0, timer, generation = 0;
  let launched = false, submitted = false;

  function hideQr() {
    expires = 0;
    el("upi-qr").style.display = "none";
    document.querySelector(".qr-img").removeAttribute("src");
    el("download-qr").removeAttribute("href");
    app.removeAttribute("href");
    button.removeAttribute("href");
    button.setAttribute("aria-disabled","true");
    el("qr-countdown").textContent = "--:--";
    form.hidden = button.disabled = true;
  }

  hideQr();
  if (enabled !== "true") return;

  function countdown() {
    if (!expires) return;
    const left = Math.ceil((expires-Date.now())/1000);
    if (left <= 0) {
      hideQr();
      message.textContent = "Time elapsed. Checking payment status before continuing.";
      refresh();
      return;
    }
    el("qr-countdown").textContent = Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
  }
  setInterval(countdown,1000);

  function launch(event) {
    if (submitted || Date.now() >= expires || !app.href.startsWith("upi://pay?")) {
      event.preventDefault();
      return;
    }
    launched = true;
    message.textContent = "If no app opened, scan the QR instead. If debited, do not pay again.";
    if (!isDirect && event.currentTarget === button) window.location.assign(app.href);
    let leftPage = false;
    const track = () => { if (document.hidden) leftPage = true; };
    document.addEventListener("visibilitychange",track);
    setTimeout(() => {
      document.removeEventListener("visibilitychange",track);
      if (!leftPage && !document.hidden && expires && !submitted) {
        hint.textContent = "No app opened? Try the UPI link under All Payment Options or scan this QR from another device. If debited, do not pay again.";
        el("qr-payment-instruction").scrollIntoView({block:"center",behavior:"smooth"});
      }
    },1800);
  }
  app.addEventListener("click",launch);

  function ready(result) {
    expires = Date.parse(result.expires);
    app.href = result.uri;
    if (isDirect) {
      // Use a real user-tapped link. Keep the standard UPI URI on the alternate link and QR.
      button.href = window.upiIntentLink(result.uri,choice?.value || "any",androidChrome);
    }
    button.removeAttribute("aria-disabled");
    document.querySelector(".qr-img").src = el("download-qr").href = result.qr;
    el("upi-qr").style.display = "";
    form.hidden = button.disabled = false;
    button.textContent = "Continue";
    button.onclick = launch;
    if (!launched) message.textContent = "Pay once by QR or tap Continue to choose a UPI app. Then enter your UTR.";
    countdown();
  }

  async function refresh() {
    const current = ++generation;
    clearTimeout(timer);
    let delay = 5000;
    try {
      const response = await fetch(url,{cache:"no-store",signal:window.AbortSignal?.timeout?.(12000)});
      if (!response.ok) throw Error();
      const result = await response.json();
      if (current !== generation) return;
      el("status").textContent = result.status;
      if (result.status === "Payment Successful") {
        hideQr();
        location.replace("/success?orderId="+encodeURIComponent(id));
        return;
      }
      if (result.status === "Payment Pending" && !submitted && result.uri &&
          result.uri.startsWith("upi://pay?") && Date.parse(result.expires)>Date.now()) {
        ready(result);
      } else {
        hideQr();
        portal.hidden = true;
        if (submitted || ["Pending Verification","Verification in Progress","Payment Detected"].includes(result.status)) {
          button.textContent = "Under review";
          message.textContent = "Waiting for the merchant to verify bank credit. Do not pay again.";
          delay = 15000;
        } else if (isDirect && (result.paused || result.status === "Payment Expired")) {
          form.hidden = false;
          message.textContent = "Payment window closed. If already paid, submit your UTR below. Do not pay again.";
          delay = 30000;
        } else if (result.status === "Payment Pending" && !isDirect) {
          portal.hidden = !portal.hasAttribute("href");
          message.textContent = "Activate the session in YouPI, then return here.";
        } else {
          message.textContent = "This request is no longer available. If debited, check your statement and contact the merchant.";
          delay = 30000;
        }
      }
    } catch {
      if (current !== generation) return;
      hideQr();
      message.textContent = "Status unavailable. Retrying automatically. Do not pay again.";
    }
    timer = setTimeout(refresh,delay);
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector("button");
    submit.disabled = true;
    try {
      const response = await fetch(url+"/utr",{
        method:"POST",headers:{"Content-Type":"application/json","X-Checkout":"1"},
        body:JSON.stringify({utr:el("utr").value}),signal:window.AbortSignal?.timeout?.(12000)
      });
      if (response.status !== 202) throw Error();
      submitted = true;
      portal.hidden = true;
      hideQr();
      el("status").textContent = "Pending Verification";
      refresh();
    } catch {
      el("utr-note").textContent = "Unable to confirm submission. Check your reference or contact the merchant. Do not pay again.";
    } finally { submit.disabled = false; }
  };

  function resume() {
    if (document.hidden || (!isDirect && !launched && !portal.hasAttribute("href"))) return;
    if (launched && !submitted)
      message.textContent = "Checking status. If paid, enter the UTR. If cancelled or failed, check for a debit before retrying.";
    refresh();
  }
  window.addEventListener("pageshow",event => { if (event.persisted) resume(); });
  window.addEventListener("focus",resume);
  document.addEventListener("visibilitychange",resume);
  if (isDirect) {
    message.textContent = "Preparing your payment...";
    refresh();
    return;
  }
  button.disabled = false;
  button.removeAttribute("aria-disabled");
  button.onclick = async () => {
    button.disabled = true;
    try {
      const response = await fetch(url+"/start",{method:"POST",headers:{"X-Checkout":"1"}});
      if (!response.ok) throw Error();
      portal.href = (await response.json()).url;
      portal.hidden = false;
      portal.click();
      refresh();
    } catch {
      button.disabled = false;
      message.textContent = "Could not open YouPI. Check gateway availability and retry.";
    }
  };
})();
