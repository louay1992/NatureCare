const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync("dist/index.html");
for (const route of [
  "catalog",
  "categories",
  "product",
  "cart",
  "checkout",
  "orders",
  "order",
  "earnings",
  "notifications",
  "more",
  "join",
  "goals",
  "points",
  "investments",
  "appearance",
]) {
  const directory = path.join("dist", route);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "index.html"), html);
}

for (const id of ["rose", "hair", "cream", "oil", "soap", "body"]) {
  const d = path.join("dist", "product", id);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), html);
}

for (const id of ["rose-goal", "hair-goal", "soap-goal"]) {
  const d = path.join("dist", "goal", id);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), html);
}
