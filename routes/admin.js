const express = require("express");
const fs = require("fs");
const path = require("path");
const { randomUUID, timingSafeEqual } = require("crypto");
const store = require("../lib/product-store");
const { normalizeSizeConfig } = require("../lib/product-sizing");

const router = express.Router();
const imageDirectory = path.join(__dirname, "..", "public", "photoes");
const allowedExtensions = new Set(["jpg", "jpeg", "png", "webp"]);

function matchesSecret(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

function requireAdmin(req, res, next) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    return res.status(503).send("Admin is disabled. Set ADMIN_USERNAME and ADMIN_PASSWORD in the server environment, then restart the app.");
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

  const expectedUsername = process.env.ADMIN_USERNAME || "admin";
  if (!matchesSecret(username, expectedUsername) || !matchesSecret(providedPassword, password)) {
    res.set("WWW-Authenticate", 'Basic realm="Flipkart Admin", charset="UTF-8"');
    return res.status(401).send("Admin sign-in required.");
  }
  next();
}

router.use(requireAdmin);
router.use(express.json({ limit: "18mb" }));

function text(value, maxLength) {
  return String(value ?? "").trim().slice(0, maxLength);
}

function saveUploadedImage(dataUrl) {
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
  const filename = `product-${randomUUID()}.${extension}`;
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
  if (!["normal", "minutes"].includes(listingType)) {
    throw new Error("Choose Normal Shopping or Minutes for this product.");
  }
  const image1 = saveUploadedImage(body.image1File) || imageReference(body.image1 || existing.image1);
  const image2 = saveUploadedImage(body.image2File) || imageReference(body.image2 || existing.image2) || image1;
  const image3 = saveUploadedImage(body.image3File) || imageReference(body.image3 || existing.image3) || image2;
  if (!image1) throw new Error("Add a main product image URL or upload an image.");

  const category = text(body.category, 100);
  const sizing = normalizeSizeConfig(body, category, existing);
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
    price,
    originalPrice,
    discount: text(body.discount, 60),
    delivery: text(body.delivery, 120) || "Free delivery",
    description
  };
}

router.get("/", (req, res) => {
  res.render("admin", { products: store.readProducts() });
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
