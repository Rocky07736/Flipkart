// An image can fail before this script runs.
for (const image of document.querySelectorAll("img[data-local]")) {
  function useLocalLogo() {
    if (image.getAttribute("src") !== image.dataset.local) image.src = image.dataset.local;
  }
  if (image.complete && !image.naturalWidth) useLocalLogo();
  else image.addEventListener("error", useLocalLogo, { once: true });
}

const prices = document.getElementById("prices");
document.addEventListener("click", event => {
  if (!prices.contains(event.target)) prices.open = false;
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") prices.open = false;
});

const clock = document.getElementById("clock");
if (clock) {
  const deadline = Date.now() + 600000;
  const action = document.getElementById("continue-button");
  const note = document.getElementById("payment-note");
  let hideNote;
  function updateClock() {
    const left = Math.ceil((deadline - Date.now()) / 1000);
    if (left > 0) {
      clock.textContent = [Math.floor(left / 60), left % 60].map(n => String(n).padStart(2, "0")).join(":");
      return;
    }
    clearInterval(timer);
    note.textContent = "";
    clock.textContent = "Expired";
    document.getElementById("upi-qr").classList.add("expired");
    document.getElementById("upi-qr").textContent = "Checkout expired. Return to the shop to start again.";
    document.querySelector(".options").hidden = true;
    action.href = "/";
    action.textContent = "Back to shop";
  }
  const timer = setInterval(updateClock, 1000);
  document.addEventListener("visibilitychange", updateClock);
  window.addEventListener("pageshow", updateClock);
  action.addEventListener("click", () => {
    updateClock();
    if (action.getAttribute("href") !== "#upi-qr") return;
    note.textContent = document.getElementById("instruction").textContent.trim();
    clearTimeout(hideNote);
    hideNote = setTimeout(() => { note.textContent = ""; }, 5000);
  });
}
