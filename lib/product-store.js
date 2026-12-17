const fs = require("fs");
const path = require("path");

const dataPath = path.join(__dirname, "..", "itemData", "p_details.json");

function readProducts() {
  const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  return Array.isArray(data.AllDeta) ? data.AllDeta : [];
}

function writeProducts(products) {
  const tempPath = `${dataPath}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify({ AllDeta: products }, null, 2)}\n`, "utf8");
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
    listingType: ["minutes", "both"].includes(product.listingType) ? product.listingType : "normal"
  };
}

module.exports = { readProducts, writeProducts, toListingProduct };
