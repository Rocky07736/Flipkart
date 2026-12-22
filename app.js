const express = require("express");
const path = require("node:path");
const fs = require("node:fs");
if (fs.existsSync(path.join(__dirname, ".env")))
  process.loadEnvFile(path.join(__dirname, ".env"));

const admin = require("./routes/admin");
const catalog = require("./catalog");
const app = express();
app.locals.storeName = process.env.STORE_NAME?.trim() || "Rocky Store";
const port = process.env.PORT || 8080;

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (/^[a-f0-9]{40}$/.test(process.env.RENDER_GIT_COMMIT || ""))
    res.set("X-Store-Revision", process.env.RENDER_GIT_COMMIT.slice(0, 12));
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (req.secure) res.set("Strict-Transport-Security", "max-age=31536000");
  next();
});

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use((req, res, next) => {
  if (process.env.NODE_ENV === "production" && !req.secure && req.path !== "/")
    return res.status(403).send("HTTPS required");
  next();
});
app.use(express.static(path.join(__dirname, "public")));
// Limit repeated admin sign-in attempts without a separate service.
const attempts = new Map();
setInterval(() => attempts.clear(), 60000).unref();
function limitAdmin(req, res, next) {
  const count = (attempts.get(req.ip) || 0) + 1;
  attempts.set(req.ip, count);
  if (count > 120) return res.sendStatus(429);
  next();
}
app.use("/admin", limitAdmin, admin);
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

app.get(["/", "/minutes"], (req, res) => {
  const isMinutes = req.path === "/minutes";
  const products = catalog
    .readProducts()
    .filter((p) =>
      isMinutes
        ? ["minutes", "both"].includes(p.listingType)
        : p.listingType !== "minutes",
    )
    .map((p) => ({
      ...catalog.toListingProduct(p),
      Delivery:
        p.delivery || (isMinutes ? "Delivery in minutes" : "Free delivery"),
    }));
  const data = isMinutes
    ? {
        banner: [{ image: "rocky-minutes.svg" }],
        sections: products.length
          ? [{ title: "Shop in Minutes", products }]
          : [],
      }
    : require("./itemData/item.json");
  res.render("home", { isMinutes, data: { ...data, product_list: products } });
});

app.get("/product/:id", (req, res) => {
  const products = catalog.readProducts();
  const product = products.find((p) => p.id === Number(req.params.id));
  if (!product) return res.status(404).send("Product not found");
  const relatedProducts = products
    .filter(
      (p) =>
        p.id !== product.id &&
        (p.listingType === "both" ||
          product.listingType === "both" ||
          (p.listingType === "minutes") ===
            (product.listingType === "minutes")),
    )
    .map(catalog.toListingProduct);
  res.render("p_details", {
    product,
    relatedProducts,
    sizing: catalog.getSizing(product),
  });
});

app.use(["/cart", "/address"], (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
app.get("/cart", (req, res) =>
  res.render("cart", { products: catalog.readProducts() }),
);

function readDeliveryAddress(input) {
  const fields = [
    "fullname",
    "mobile",
    "pincode",
    "state",
    "city",
    "house",
    "road",
  ];
  const address = Object.fromEntries(
    fields.map((key) => [
      key,
      String(input[key] || "")
        .trim()
        .slice(0, 120),
    ]),
  );
  address.addressType = input.addressType === "Work" ? "Work" : "Home";
  if (!address.fullname) throw new Error("Please enter your full name.");
  address.pincode = address.pincode.replace(/\s/g, "");
  if (!/^\d{6}$/.test(address.pincode))
    throw new Error("Please enter a valid 6-digit pincode.");
  if (!address.house)
    throw new Error("Please enter your house or building details.");
  return address;
}

function addressPage(res, input, error = "") {
  const product = catalog
    .readProducts()
    .find((p) => p.id === Number(input.productId));
  if (!product) return res.status(404).send("Product not found");
  res.status(error ? 400 : 200).render("address", {
    product,
    variant: input.variant || "",
    quantity: Number(input.quantity) || 1,
    addressInput: error ? input : null,
    validationMessage: error,
  });
}
app.get("/address", (req, res) => addressPage(res, req.query));

function checkoutFor(input, products) {
  const items = input.items
    ? JSON.parse(input.items)
    : [{ ...input, quantity: input.quantity ?? 1 }];
  const checkout = catalog.normalizeItems(items, products);
  if (!Number.isSafeInteger(checkout.amount) || checkout.amount <= 0)
    throw Error("Invalid total");
  return checkout;
}

app.post("/address/summary", (req, res) => {
  if (!req.body) return res.status(400).send("Missing address");
  const products = catalog.readProducts();
  try {
    const checkout = checkoutFor({ ...req.body, items: null }, products);
    const product = products.find((p) => p.id === checkout.items[0].productId);
    res.render("order-summary", {
      product,
      checkout,
      address: readDeliveryAddress(req.body),
    });
  } catch (error) {
    addressPage(res, req.body, error.message);
  }
});

function publicHttpsUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && !url.username && !url.password
      ? url.toString()
      : "";
  } catch {
    return "";
  }
}

function getCheckoutLinks() {
  const email = String(process.env.SUPPORT_EMAIL || "").trim();
  const supportEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? `mailto:${email}`
    : "";
  return {
    privacyUrl: publicHttpsUrl(process.env.PRIVACY_URL),
    termsUrl: publicHttpsUrl(process.env.TERMS_URL),
    refundUrl: publicHttpsUrl(process.env.REFUND_URL),
    supportUrl: publicHttpsUrl(process.env.SUPPORT_URL) || supportEmail,
  };
}

// Use the socket addresses, not forwarded headers, to restrict development checkout.
function isLocalCheckout(req) {
  const ipv4 = address => (address || "").replace(/^::ffff:/i, "");
  const peer = ipv4(req.socket.remoteAddress);
  const local = ipv4(req.socket.localAddress);
  const host = (req.get("host") || "").replace(/:\d+$/, "").toLowerCase();
  if (["127.0.0.1", "::1"].includes(peer))
    return ["localhost", "127.0.0.1", "[::1]"].includes(host);

  const privateIP = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
  if (host !== local || !privateIP.test(local) || !privateIP.test(peer)) return false;
  const interfaces = Object.values(require("node:os").networkInterfaces()).flat();
  const network = interfaces.find(entry => entry.address === local && entry.cidr);
  if (!network) return false;
  const prefix = Number(network.cidr.split("/")[1]);
  const subnet = new (require("node:net").BlockList)();
  subnet.addSubnet(local, prefix);
  return subnet.check(peer);
}

function localPayment(req, res, next) {
  const { UPI_DIRECT_TEST, NODE_ENV, RENDER, UPI_ID, UPI_MERCHANT_NAME } =
    process.env;
  if (
    UPI_DIRECT_TEST !== "true" ||
    NODE_ENV === "production" ||
    RENDER ||
    !isLocalCheckout(req) ||
    req.get("origin") !== "http://" + req.get("host") ||
    !/^[\w.-]{2,256}@[\w.-]{2,64}$/.test(UPI_ID || "") ||
    !UPI_MERCHANT_NAME?.trim()
  )
    return next();
  res.locals.merchant = { pa: UPI_ID, pn: UPI_MERCHANT_NAME };
  next();
}

async function paymentFor(merchant, checkout) {
  if (!merchant) return null;
  const reference = require("node:crypto").randomUUID().replaceAll("-", "");
  const params = new URLSearchParams({
    ...merchant,
    tr: reference,
    tn: "Order " + reference,
    am: (checkout.amount / 100).toFixed(2),
    cu: "INR",
  });
  const uri = "upi://pay?" + params.toString().replaceAll("+", "%20");
  const qr = await require("qrcode").toDataURL(uri, { width: 420, margin: 4 });
  return { ...merchant, uri, qr, reference };
}

app.post(
  ["/cart/checkout", "/address/payment"],
  localPayment,
  async (req, res) => {
    const products = catalog.readProducts();
    let checkout;
    try {
      checkout = checkoutFor(req.body || {}, products);
    } catch (error) {
      return res
        .status(400)
        .send(error instanceof SyntaxError ? "Invalid cart" : error.message);
    }
    if (req.path === "/cart/checkout") {
      let validationMessage = "";
      if ("fullname" in req.body) {
        try {
          readDeliveryAddress(req.body);
        } catch (error) {
          validationMessage = error.message;
        }
      }
      if (!("fullname" in req.body) || validationMessage) {
        return res.render("address", {
          cartItems: req.body.items,
          addressInput: req.body,
          validationMessage,
        });
      }
    }
    const payment = await paymentFor(res.locals.merchant, checkout);
    res.render("checkout", {
      checkout,
      payment,
      checkoutLinks: getCheckoutLinks(),
    });
  },
);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error(error.message);
  res.status(error.status || 500).send("Unable to process request.");
});

module.exports = app;
if (require.main === module)
  app.listen(port, () => console.log("Listening on port", port));
