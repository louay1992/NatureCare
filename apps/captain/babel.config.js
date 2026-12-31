// The captain's current UI and its replacement use different product row
// modules. Scope this adapter to their product lists instead of changing
// React Native globally or rewriting the screens being replaced.
const path = require("node:path");
const ui = path.join(__dirname, "src", "ui");
const kit = path.resolve(__dirname, "../../packages/naturecare-ui/src");
const pictures = new Set([
  "StockScreen", "StockInvoices", "PeerTransfers", "PeerStockRequests", "EditItems",
  "ClubRewards", "PrivateSale", "OrderChecks", "FieldStop", "forms", "ReplyPanel",
  "ItemPicture", "ReplyPage", "OrderPageWindows",
]);
const lists = new Set(["StockScreen", "PrivateSale", "Orders", "goodsParts", "sale/Gallery", "sale/MySales", "StockTransfers"]);

function productImages({ types: t }) {
  return {
    name: "naturecare-captain-product-images",
    visitor: {
      Program(program, state) {
        const file = state.filename;
        if (!file || !file.endsWith(".tsx")) return;
        const screen = path.relative(ui, file).slice(0, -4).split(path.sep).join("/");
        const image = pictures.has(screen) || file === path.join(kit, "leaf", "Picture.tsx");
        const list = lists.has(screen);
        if (!image && !list) return;
        for (const statement of program.get("body")) {
          if (!statement.isImportDeclaration() || statement.node.source.value !== "react-native" ||
              statement.node.importKind === "type") continue;
          const moved = [];
          for (const specifier of statement.get("specifiers")) {
            if (!specifier.isImportSpecifier() || specifier.node.importKind === "type") continue;
            const name = specifier.node.imported.name;
            const adapter = image && name === "Image" ? "ViewportImage"
              : list && name === "FlatList" ? "ViewportList"
              : image && name === "ScrollView" ? "ViewportScrollView" : null;
            if (!adapter) continue;
            moved.push(t.importSpecifier(t.cloneNode(specifier.node.local), t.identifier(adapter)));
            specifier.remove();
          }
          if (moved.length) {
            statement.insertAfter(t.importDeclaration(moved, t.stringLiteral("@naturecare/ui/src/ImageWindow")));
            if (!statement.node.specifiers.length) statement.remove();
          }
        }
      },
    },
  };
}

module.exports = {
  presets: [require("expo/internal/babel-preset")],
  plugins: [productImages],
};
