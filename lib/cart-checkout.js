const { validateSelectedSize } = require("./product-sizing");

function shortProductName(product) {
  const title = String(product.title || "").trim().split(/\s+/).filter(Boolean);
  const description = String(product.description || "").trim().split(/\s+/).filter(Boolean);
  const words = [...title, ...description.filter(word => !title.includes(word))];
  return words.slice(0, Math.min(4, Math.max(2, words.length))).join(" ") || "Product";
}

function normalizeItems(input, products) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 50) {
    throw new Error("Your cart is empty or contains too many items.");
  }

  const productById = new Map(products.map(product => [Number(product.id), product]));
  const items = input.map(entry => {
    const productId = Number(entry && (entry.productId ?? entry.id));
    const quantity = Number(entry && entry.quantity);
    if (!Number.isSafeInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      throw new Error("Invalid product or quantity in cart.");
    }
    const product = productById.get(productId);
    const unitPrice = Number(product && product.price);
    if (!product || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error("A product in your cart is no longer available.");
    }
    const variant = validateSelectedSize(product, typeof entry.variant === "string" ? entry.variant : "");
    const image = String(product.image1 || "");
    return {
      productId,
      name: shortProductName(product),
      image,
      price: unitPrice,
      originalPrice: Number(product.originalPrice) > 0 ? Number(product.originalPrice) : unitPrice,
      quantity,
      variant,
      lineTotal: Math.round(unitPrice * 100) * quantity,
      lineMrp: Math.round((Number(product.originalPrice) > 0 ? Number(product.originalPrice) : unitPrice) * 100) * quantity
    };
  });

  return {
    items,
    amount: items.reduce((sum, item) => sum + item.lineTotal, 0),
    mrp: items.reduce((sum, item) => sum + item.lineMrp, 0)
  };
}

module.exports = { normalizeItems };
