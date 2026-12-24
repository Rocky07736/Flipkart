(() => {
  const editor = document.querySelector(".banner-editor");
  const form = document.getElementById("banner-form");
  const list = document.getElementById("banner-list");
  const status = document.getElementById("banner-status");

  async function save(payload, file) {
    status.textContent = "Saving…";
    const controls = editor.querySelectorAll("button, input, select");
    controls.forEach(control => control.disabled = true);
    try {
      if (file) {
        if (file.size > 4 * 1024 * 1024) throw new Error("Choose an image up to 4 MB.");
        payload.file = await fileToDataUrl(file);
      }
      const response = await fetch("/admin/api/banners", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Could not save banners. Please try again.");
      }
      list.innerHTML = await response.text();
      if (payload.action === "add") {
        form.reset();
        form.elements.page.value = payload.page;
      }
      status.textContent = "Banners updated.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      controls.forEach(control => control.disabled = false);
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const fields = form.elements;
    save({ action: "add", page: fields.page.value, alt: fields.alt.value, url: fields.url.value.trim() }, fields.file.files[0]);
  });
  list.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "remove" && !confirm("Remove this banner from the storefront?")) return;
    save({ action, page: button.closest("[data-page]").dataset.page, id: button.closest("[data-id]").dataset.id });
  });
})();
