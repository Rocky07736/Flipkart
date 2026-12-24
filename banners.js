const fs = require("node:fs");
const path = require("node:path");
const filename = path.join(__dirname, "itemData", "banners.json");

function read() {
  const saved = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, "utf8")) : {};
  return {
    home: saved.home ?? require("./itemData/item.json").banner.map((entry, i) => ({
      id: "home-" + i, src: "/photoes/" + encodeURIComponent(entry.image), alt: "Featured offer"
    })),
    minutes: saved.minutes ?? [
      { id: "minutes-0", src: "/photoes/rocky-minutes.svg", alt: "Shop in Minutes" }
    ]
  };
}

function write(banners) {
  fs.writeFileSync(filename + ".tmp", JSON.stringify(banners, null, 2) + "\n");
  fs.renameSync(filename + ".tmp", filename);
}

module.exports = { read, write };
