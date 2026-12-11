const SHOE_SIZES = ["5", "6", "7", "8", "9", "10", "11", "12"];
const CLOTHING_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const SIZE_TYPES = new Set(["shoes", "clothing", "free", "na", "custom"]);

function suggestSizeType(category = "") {
  const value = String(category).toLowerCase();
  if (/shoe|footwear|sneaker|boot|sandal/.test(value)) return "shoes";
  if (/cloth|apparel|fashion|wear|shirt|dress|jean|trouser|jacket|top/.test(value)) return "clothing";
  return "na";
}

function categoryFor(product = {}) {
  return [product.category, product.title, product.description].filter(Boolean).join(" ");
}

function getSizing(product = {}) {
  let sizeType = String(product.sizeType || "").toLowerCase();
  let availableSizes = Array.isArray(product.availableSizes) ? product.availableSizes.map(String) : [];
  if (!SIZE_TYPES.has(sizeType)) {
    sizeType = suggestSizeType(categoryFor(product));
    availableSizes = sizeType === "shoes" ? SHOE_SIZES : sizeType === "clothing" ? CLOTHING_SIZES : [];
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
  const sizeType = String(body.sizeType ?? existing.sizeType ?? suggestSizeType(category)).toLowerCase();
  if (!SIZE_TYPES.has(sizeType)) throw new Error("Choose a valid size type.");
  if (sizeType === "na") return { sizeType, availableSizes: [] };
  if (sizeType === "free") return { sizeType, availableSizes: ["Free Size"] };
  const allowed = sizeType === "shoes" ? SHOE_SIZES : sizeType === "clothing" ? CLOTHING_SIZES : null;
  let submitted = body.availableSizes;
  if (typeof submitted === "string") submitted = submitted.split(",");
  if (!Array.isArray(submitted)) submitted = existing.availableSizes || [];
  const sizes = [...new Set(submitted.map(value => String(value).trim()).filter(Boolean))];
  if (sizes.length > 40 || sizes.some(size => size.length > 24)) throw new Error("Enter up to 40 valid sizes.");
  if (allowed && sizes.some(size => !allowed.includes(size))) throw new Error("One or more sizes do not match the selected size type.");
  if (sizeType === "custom" && !sizes.length) throw new Error("Add at least one available size or choose NA.");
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
  if (!availableSizes.includes(value)) throw new Error("That size is not available for this product. Please update your cart.");
  return value;
}

module.exports = { SHOE_SIZES, CLOTHING_SIZES, suggestSizeType, getSizing, normalizeSizeConfig, validateSelectedSize };
