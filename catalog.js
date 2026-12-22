const fs = require("fs");
const path = require("path");

const dataPath = path.join(__dirname, "itemData", "p_details.json");

function readProducts() {
  const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  return Array.isArray(data.AllDeta) ? data.AllDeta : [];
}

function writeProducts(products) {
  const tempPath = `${dataPath}.tmp`;
  fs.writeFileSync(
    tempPath,
    `${JSON.stringify({ AllDeta: products }, null, 2)}\n`,
    "utf8",
  );
  fs.renameSync(tempPath, dataPath);
}

function toListingProduct(product) {
  return {
    id: product.id,
    image: product.image1,
    tittle: product.title || product.description,
    contrnt: product.description,
    Delivery: product.delivery || "Free delivery",
    discount: product.discount || "",
    price: product.price,
    originalPrice: product.originalPrice,
    brand: product.brand || "",
    category: product.category || "",
    listingType: ["minutes", "both"].includes(product.listingType)
      ? product.listingType
      : "normal",
  };
}

const SHOE_SIZES = ["5", "6", "7", "8", "9", "10", "11", "12"];
const CLOTHING_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const SIZE_TYPES = new Set(["shoes", "clothing", "free", "na", "custom"]);

function suggestSizeType(category = "") {
  const value = String(category).toLowerCase();
  if (/shoe|footwear|sneaker|boot|sandal/.test(value)) return "shoes";
  if (
    /cloth|apparel|fashion|wear|shirt|dress|jean|trouser|jacket|top/.test(value)
  )
    return "clothing";
  return "na";
}

function categoryFor(product = {}) {
  return [product.category, product.title, product.description]
    .filter(Boolean)
    .join(" ");
}

function getSizing(product = {}) {
  let sizeType = String(product.sizeType || "").toLowerCase();
  let availableSizes = Array.isArray(product.availableSizes)
    ? product.availableSizes.map(String)
    : [];
  if (!SIZE_TYPES.has(sizeType)) {
    sizeType = suggestSizeType(categoryFor(product));
    availableSizes =
      sizeType === "shoes"
        ? SHOE_SIZES
        : sizeType === "clothing"
          ? CLOTHING_SIZES
          : [];
  } else if (!availableSizes.length && sizeType === "shoes") {
    availableSizes = SHOE_SIZES;
  } else if (!availableSizes.length && sizeType === "clothing") {
    availableSizes = CLOTHING_SIZES;
  } else if (!availableSizes.length && sizeType === "free") {
    availableSizes = ["Free Size"];
  }
  if (sizeType === "free") availableSizes = ["Free Size"];
  if (sizeType === "na") availableSizes = [];
  return { sizeType: sizeType || "na", availableSizes };
}

function normalizeSizeConfig(body, category, existing = {}) {
  const sizeType = String(
    body.sizeType ?? existing.sizeType ?? suggestSizeType(category),
  ).toLowerCase();
  if (!SIZE_TYPES.has(sizeType)) throw new Error("Choose a valid size type.");
  if (sizeType === "na") return { sizeType, availableSizes: [] };
  if (sizeType === "free") return { sizeType, availableSizes: ["Free Size"] };
  const allowed =
    sizeType === "shoes"
      ? SHOE_SIZES
      : sizeType === "clothing"
        ? CLOTHING_SIZES
        : null;
  let submitted = body.availableSizes;
  if (typeof submitted === "string") submitted = submitted.split(",");
  if (!Array.isArray(submitted)) submitted = existing.availableSizes || [];
  const sizes = [
    ...new Set(submitted.map((value) => String(value).trim()).filter(Boolean)),
  ];
  if (sizes.length > 40 || sizes.some((size) => size.length > 24))
    throw new Error("Enter up to 40 valid sizes.");
  if (allowed && sizes.some((size) => !allowed.includes(size)))
    throw new Error("One or more sizes do not match the selected size type.");
  if (sizeType === "custom" && !sizes.length)
    throw new Error("Add at least one available size or choose NA.");
  return { sizeType, availableSizes: sizes };
}

function validateSelectedSize(product, selected) {
  const { sizeType, availableSizes } = getSizing(product);
  const value = String(selected || "").trim();
  if (sizeType === "na") {
    if (value) throw new Error("This product does not use sizes.");
    return "";
  }
  if (!value) throw new Error("Choose an available size before checkout.");
  if (!availableSizes.includes(value))
    throw new Error(
      "That size is not available for this product. Please update your cart.",
    );
  return value;
}

function shortProductName(product) {
  const title = String(product.title || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const description = String(product.description || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const words = [
    ...title,
    ...description.filter((word) => !title.includes(word)),
  ];
  return (
    words.slice(0, Math.min(4, Math.max(2, words.length))).join(" ") ||
    "Product"
  );
}

function normalizeItems(input, products) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 50) {
    throw new Error("Your cart is empty or contains too many items.");
  }

  const productById = new Map(
    products.map((product) => [Number(product.id), product]),
  );
  const items = input.map((entry) => {
    const productId = Number(entry && (entry.productId ?? entry.id));
    const quantity = Number(entry && entry.quantity);
    if (
      !Number.isSafeInteger(productId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 999
    ) {
      throw new Error("Invalid product or quantity in cart.");
    }
    const product = productById.get(productId);
    const unitPrice = Number(product && product.price);
    if (!product || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error("A product in your cart is no longer available.");
    }
    const variant = validateSelectedSize(
      product,
      typeof entry.variant === "string" ? entry.variant : "",
    );
    const image = String(product.image1 || "");
    return {
      productId,
      name: shortProductName(product),
      image,
      price: unitPrice,
      originalPrice:
        Number(product.originalPrice) > 0
          ? Number(product.originalPrice)
          : unitPrice,
      quantity,
      variant,
      lineTotal: Math.round(unitPrice * 100) * quantity,
      lineMrp:
        Math.round(
          (Number(product.originalPrice) > 0
            ? Number(product.originalPrice)
            : unitPrice) * 100,
        ) * quantity,
    };
  });

  return {
    items,
    amount: items.reduce((sum, item) => sum + item.lineTotal, 0),
    mrp: items.reduce((sum, item) => sum + item.lineMrp, 0),
  };
}

module.exports = {
  readProducts,
  writeProducts,
  toListingProduct,
  getSizing,
  normalizeSizeConfig,
  normalizeItems,
};
