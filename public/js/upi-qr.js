(() => {
  const {id, enabled} = document.getElementById("payment").dataset;
  if (enabled !== "true") return;
  const card = document.getElementById("upi-qr");
  const image = card.querySelector(".qr-img");
  const download = document.getElementById("download-qr");
  const button = document.getElementById("continue-button");
  const countdown = document.getElementById("qr-countdown");
  const hint = document.querySelector("#qr-payment-instruction span");
  const instructions = hint.textContent;
  let deadline = 0;
  let timer;
  let busy = false;

  button.onclick = () => card.scrollIntoView({block:"center",behavior:"smooth"});
  function clearCode(text) {
    deadline = 0;
    button.disabled = true;
    card.style.display = "none";
    image.removeAttribute("src");
    download.removeAttribute("href");
    countdown.textContent = "--:--";
    hint.textContent = text;
  }
  function tick() {
    if (!deadline) return;
    const seconds = Math.ceil((deadline - Date.now()) / 1000);
    if (seconds <= 0) return clearCode("QR window closed. If already debited, do not pay again.");
    countdown.textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2,"0");
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    try {
      const response = await fetch("/youpi/"+encodeURIComponent(id),{
        cache:"no-store",signal:window.AbortSignal?.timeout?.(12000)
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!data.qr?.startsWith("data:image/png;base64,") || !(Date.parse(data.expires)>Date.now())) {
        clearCode("QR unavailable. If already debited, do not pay again.");
        return;
      }
      deadline = Date.parse(data.expires);
      image.src = download.href = data.qr;
      card.style.display = "";
      button.disabled = false;
      hint.textContent = instructions;
      tick();
      timer = setTimeout(refresh,10000);
    } catch {
      clearCode("Unable to load QR. Retrying. If already debited, do not pay again.");
      timer = setTimeout(refresh,10000);
    } finally { busy = false; }
  }
  setInterval(tick,1000);
  window.addEventListener("pageshow",event=>{ if (event.persisted) refresh(); });
  document.addEventListener("visibilitychange",()=>{ if (!document.hidden) refresh(); });
  refresh();
})();
