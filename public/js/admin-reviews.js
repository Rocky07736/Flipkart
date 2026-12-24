const reviewEditor = (() => {
  const list = document.getElementById("review-list");
  const template = document.getElementById("review-template");
  const add = document.getElementById("add-review");
  const lines = document.getElementById("review-lines");
  const pasted = new WeakMap();

  function release(row) {
    const image = row.querySelector("img");
    if (image.src.startsWith("blob:")) URL.revokeObjectURL(image.src);
    image.removeAttribute("src");
  }

  function append(review = {}) {
    const row = template.content.firstElementChild.cloneNode(true);
    for (const field of row.querySelectorAll("[data-field]")) {
      field.value = review[field.dataset.field] ?? "";
    }
    const upload = row.querySelector("input[type=file]");
    const preview = row.querySelector(".review-photo");
    const hint = row.querySelector(".review-paste small");
    const defaultHint = hint.textContent;
    row.dataset.image = review.image || "";
    function refresh() {
      release(row);
      const file = pasted.get(row) || upload.files[0];
      const image = row.dataset.image;
      preview.hidden = !file && !image;
      upload.setCustomValidity(file?.size > 4 * 1024 * 1024 ? "Choose a photo up to 4 MB." : "");
      if (preview.hidden) return;
      preview.querySelector("img").src = file ? URL.createObjectURL(file)
        : /^https?:\/\//i.test(image) ? image : "/photoes/" + encodeURIComponent(image);
    }
    function pasteImage(file) {
      if (!file || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        hint.textContent = "Copy a JPG, PNG or WebP image first.";
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        hint.textContent = "Copy a smaller image (up to 4 MB).";
        return;
      }
      upload.value = "";
      pasted.set(row, file);
      refresh();
      hint.textContent = "Image pasted. Save the product to upload it.";
    }
    row.addEventListener("paste", event => {
      const file = Array.from(event.clipboardData?.files || []).find(file => file.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      pasteImage(file);
    });
    row.querySelector("[data-paste]").onclick = async () => {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const type = item.types.find(type => ["image/png", "image/jpeg", "image/webp"].includes(type));
          if (type) return pasteImage(await item.getType(type));
        }
        hint.textContent = "Copy a JPG, PNG or WebP image first.";
      } catch {
        hint.textContent = "Clipboard unavailable. Use Ctrl+V, ⌘V or choose a file.";
      }
    };
    upload.addEventListener("change", () => {
      pasted.delete(row);
      hint.textContent = defaultHint;
      refresh();
    });
    row.querySelector("[data-clear]").onclick = () => {
      pasted.delete(row);
      hint.textContent = defaultHint;
      upload.value = "";
      row.dataset.image = "";
      refresh();
    };
    row.querySelector("[data-remove]").onclick = () => {
      release(row);
      row.remove();
      add.disabled = false;
    };
    list.append(row);
    refresh();
    add.disabled = list.childElementCount >= 30;
    return row;
  }

  add.onclick = () => append().querySelector("input").focus();
  function importLines() {
    const entries = lines.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (entries.length + list.childElementCount > 30) {
      throw new Error("Add no more than 30 reviews per product.");
    }
    const parsed = entries.map((line, index) => {
      const match = /^(.+?)\s*\[([\d.]+)\]\s+(.+)$/.exec(line);
      const [name, score, ...parts] = (match ? match.slice(1) : line.split("|")).map(value => value.trim());
      const text = parts.join(" | ");
      const rating = Number(score);
      if (!name || name.length > 60 || !text || text.length > 500 ||
          !Number.isInteger(rating * 10) || rating < 1 || rating > 5) {
        throw new Error(`Check pasted review ${index + 1}. Include a name, a rating from 1 to 5 with up to one decimal place, and review text.`);
      }
      return { name, text, rating };
    });
    parsed.forEach(append);
    lines.value = "";
  }
  document.getElementById("import-reviews").onclick = () => {
    try { importLines(); }
    catch (error) { alert(error.message); }
  };
  function load(reviews) {
    lines.value = "";
    for (const row of list.children) release(row);
    list.replaceChildren();
    add.disabled = false;
    if (Array.isArray(reviews)) reviews.forEach(append);
  }

  async function collect(readFile) {
    importLines();
    const reviews = [];
    for (const row of list.children) {
      const review = { image: row.dataset.image };
      for (const field of row.querySelectorAll("[data-field]")) {
        review[field.dataset.field] = field.value;
      }
      const file = pasted.get(row) || row.querySelector("input[type=file]").files[0];
      if (file) review.imageFile = await readFile(file);
      reviews.push(review);
    }
    return reviews;
  }
  return { load, collect };
})();
