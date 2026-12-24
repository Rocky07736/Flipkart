const express = require("express");
const fs = require("fs");
const path = require("path");
const { randomUUID, timingSafeEqual } = require("crypto");
const store = require("../catalog");
const banners = require("../banners");
const { normalizeSizeConfig } = store;

const router = express.Router();
const imageDirectory = path.join(__dirname, "..", "public", "photoes");
const allowedExtensions = new Set(["jpg", "jpeg", "png", "webp"]);

function credential(name) {
  if (process.env[name] !== undefined) return process.env[name];
  if (process.env.RENDER !== "true") return "";
  try {
    return fs.readFileSync("/etc/secrets/" + name, "utf8").replace(/\r?\n$/, "");
  } catch {
    return "";
  }
}

const password = credential("ADMIN_PASSWORD");
const expectedUsername = credential("ADMIN_USERNAME") || (process.env.RENDER === "true" ? "" : "admin");

function matchesSecret(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

function requireAdmin(req, res, next) {
  if (!password.trim() || !expectedUsername.trim() || expectedUsername.includes(":") ||
      /[\r\n]/.test(password + expectedUsername)) {
    return res.status(503).send("Admin is disabled. Check the server credentials.");
  }

  const authorization = req.get("authorization") || "";
  const [scheme, encodedCredentials] = authorization.split(" ");
  let username = "";
  let providedPassword = "";
  if (scheme === "Basic" && encodedCredentials) {
    const credentials = Buffer.from(encodedCredentials, "base64").toString("utf8");
    const separator = credentials.indexOf(":");
    if (separator >= 0) {
      username = credentials.slice(0, separator);
      providedPassword = credentials.slice(separator + 1);
    }
  }

  if (!matchesSecret(username, expectedUsername) || !matchesSecret(providedPassword, password)) {
    res.set("WWW-Authenticate", 'Basic realm="Rocky Kumar Admin", charset="UTF-8"');
    return res.status(401).send("Admin sign-in required.");
  }
  next();
}
router.use(requireAdmin);
router.use(express.json({ limit: "18mb" }));

function text(value, maxLength) {
  return String(value ?? "").trim().slice(0, maxLength);
}

function saveUploadedImage(dataUrl, prefix = "product") {
  if (!dataUrl) return null;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error("Choose a JPG, PNG, or WebP image.");

  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 4 * 1024 * 1024) {
    throw new Error("Each image must be smaller than 4 MB.");
  }

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isWebp = buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  const imageType = match[1];
  if ((imageType === "jpeg" && !isJpeg) || (imageType === "png" && !isPng) || (imageType === "webp" && !isWebp)) {
    throw new Error("The uploaded file does not match its image type.");
  }

  const extension = imageType === "jpeg" ? "jpg" : imageType;
  const filename = `${prefix}-${randomUUID()}.${extension}`;
  fs.writeFileSync(path.join(imageDirectory, filename), buffer, { flag: "wx" });
  return filename;
}

function imageReference(value) {
  const image = text(value, 2048);
  if (!image) return "";
  if (/^https?:\/\//i.test(image)) {
    const url = new URL(image);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Image URL must use HTTP or HTTPS.");
    return image;
  }

  const filename = image.replace(/^\/?photoes\//, "");
  const extension = path.extname(filename).slice(1).toLowerCase();
  if (path.basename(filename) !== filename || !allowedExtensions.has(extension)) {
    throw new Error("Use an image URL or upload a JPG, PNG, or WebP image.");
  }
  return filename;
}

function normalizeCustomerFeedback(body, existing = {}) {
  const rawReviews = body.reviews ?? existing.reviews ?? [];
  let reviews = [];
  if (typeof rawReviews === "string") {
    const lines = rawReviews.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length > 30) throw new Error("Add no more than 30 customer reviews.");
    reviews = lines.map(line => {
      const bracketFormat = /^(.+?)\s*\[(\d(?:\.\d)?)\]\s+(.+)$/.exec(line);
      if (bracketFormat) {
        return { name: bracketFormat[1].trim(), rating: Number(bracketFormat[2]), text: bracketFormat[3].trim() };
      }
      const [name, rawRating, ...reviewParts] = line.split("|").map(part => part.trim());
      return { name, rating: Number(rawRating), text: reviewParts.join(" | ").trim() };
    });
  } else if (Array.isArray(rawReviews)) {
    if (rawReviews.length > 30) throw new Error("Add no more than 30 customer reviews.");
    reviews = rawReviews.map(review => ({
      name: text(review?.name, 60),
      rating: Number(review?.rating),
      text: text(review?.text, 500),
      image: imageReference(review?.image),
      imageFile: review?.imageFile
    }));
  } else {
    throw new Error("Enter reviews using one review per line.");
  }

  for (const review of reviews) {
    if (!review.name || review.name.length > 60 || !review.text || review.text.length > 500 ||
      !Number.isInteger(review.rating * 10) || review.rating < 1 || review.rating > 5) {
      throw new Error("Each review needs a name, a rating from 1 to 5 with up to one decimal place, and review text (up to 500 characters).");
    }
  }

  const rawRating = body.rating ?? existing.rating ?? "";
  let rating = rawRating === "" ? null : Number(rawRating);
  if (rating !== null && (!Number.isFinite(rating) || rating < 0 || rating > 5)) {
    throw new Error("Average rating must be between 0 and 5.");
  }
  if (rating !== null) rating = Math.round(rating * 10) / 10;
  if (rating === null && reviews.length) {
    rating = Math.round(reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length * 10) / 10;
  }

  const rawRatingCount = body.ratingCount ?? existing.ratingCount ?? "";
  let ratingCount = rawRatingCount === "" ? reviews.length : Number(rawRatingCount);
  if (!Number.isSafeInteger(ratingCount) || ratingCount < 0 || ratingCount > 10000000) {
    throw new Error("Rating count must be a whole number between 0 and 10,000,000.");
  }
  ratingCount = Math.max(ratingCount, reviews.length);
  for (const review of reviews) {
    const image = saveUploadedImage(review.imageFile, "review") || review.image;
    delete review.imageFile;
    if (image) review.image = image;
    else delete review.image;
  }
  return { rating, ratingCount, reviews };
}

function makeProduct(body, existing = {}) {
  const title = text(body.title, 160);
  const description = text(body.description, 2000);
  const price = Number(body.price);
  const originalPrice = Number(body.originalPrice);
  if (!title || !description) throw new Error("Product title and description are required.");
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(originalPrice) || originalPrice < 0) {
    throw new Error("Enter valid product and original prices.");
  }
  const listingType = text(body.listingType ?? existing.listingType ?? "normal", 20).toLowerCase();
  if (!["normal", "minutes", "both"].includes(listingType)) {
    throw new Error("Choose Normal Shopping, Minutes, or both for this product.");
  }
  const image1 = saveUploadedImage(body.image1File) || imageReference(body.image1 || existing.image1);
  const image2 = saveUploadedImage(body.image2File) || imageReference(body.image2 || existing.image2) || image1;
  const image3 = saveUploadedImage(body.image3File) || imageReference(body.image3 || existing.image3) || image2;
  const image4 = saveUploadedImage(body.image4File) || imageReference(body.image4 || existing.image4);
  if (!image1) throw new Error("Add a main product image URL or upload an image.");

  const category = text(body.category, 100);
  const sizing = normalizeSizeConfig(body, category, existing);
  const customerFeedback = normalizeCustomerFeedback(body, existing);
  return {
    ...existing,
    title,
    brand: text(body.brand, 100),
    category,
    ...sizing,
    listingType,
    sku: text(body.sku, 100),
    stock: Math.max(0, Number.parseInt(body.stock, 10) || 0),
    image1,
    image2,
    image3,
    image4,
    price,
    originalPrice,
    discount: text(body.discount, 60),
    delivery: text(body.delivery, 120) || "Free delivery",
    description,
    ...customerFeedback
  };
}

router.get("/", (req, res) => {
  res.render("admin", { products: store.readProducts(), banners: banners.read() });
});

router.post("/api/banners", (req, res) => {
  const { page, action, id, file, url, alt } = req.body || {};
  if (!["home", "minutes"].includes(page)) return res.status(400).json({ error: "Choose a page." });
  const all = banners.read();
  const list = all[page];
  if (action === "add") {
    const description = text(alt, 150);
    if (!description || !!file === !!url) {
      return res.status(400).json({ error: "Add a description and choose either a file or an image URL." });
    }
    let src;
    try {
      if (file) {
        src = "/photoes/" + saveUploadedImage(file, "banner");
      } else {
        const image = new URL(url);
        if (!["http:", "https:"].includes(image.protocol) || image.username || image.password) throw new Error("Use a public HTTP or HTTPS image URL.");
        src = image.href;
      }
    } catch (error) {
      if (error.code && error.code !== "ERR_INVALID_URL") throw error;
      return res.status(400).json({ error: error.message });
    }
    list.unshift({ id: randomUUID(), src, alt: description });
  } else {
    const index = list.findIndex(entry => entry.id === id);
    if (index < 0) return res.status(404).json({ error: "Banner no longer exists. Refresh the page." });
    if (action === "remove") list.splice(index, 1);
    else if (action === "first") list.unshift(...list.splice(index, 1));
    else return res.status(400).json({ error: "Unknown banner action." });
  }
  banners.write(all);
  res.render("includes/banner-list", { banners: all });
});

router.get("/api/products/:id", (req, res) => {
  const product = store.readProducts().find(item => item.id === Number.parseInt(req.params.id, 10));
  if (!product) return res.status(404).json({ error: "Product not found." });
  res.json(product);
});

router.post("/api/products", (req, res) => {
  try {
    const products = store.readProducts();
    const id = products.reduce((highest, product) => Math.max(highest, Number(product.id) || 0), 0) + 1;
    products.push({ id, ...makeProduct(req.body) });
    store.writeProducts(products);
    res.status(201).json({ success: true, id });
  } catch (error) {
    res.status(400).json({ error: error.message || "Could not save product." });
  }
});

router.put("/api/products/:id", (req, res) => {
  try {
    const products = store.readProducts();
    const index = products.findIndex(item => item.id === Number.parseInt(req.params.id, 10));
    if (index < 0) return res.status(404).json({ error: "Product not found." });
    products[index] = { id: products[index].id, ...makeProduct(req.body, products[index]) };
    store.writeProducts(products);
    res.json({ success: true, id: products[index].id });
  } catch (error) {
    res.status(400).json({ error: error.message || "Could not update product." });
  }
});

router.delete("/api/products/:id", (req, res) => {
  const products = store.readProducts();
  const productId = Number.parseInt(req.params.id, 10);
  const nextProducts = products.filter(item => item.id !== productId);
  if (nextProducts.length === products.length) return res.status(404).json({ error: "Product not found." });
  store.writeProducts(nextProducts);
  res.json({ success: true });
});

module.exports = router;
