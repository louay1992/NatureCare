import React from "react";
import { ProductCard as CatalogCard } from "./v3/Catalog";

// Standalone cards (including /guide) live outside the storefront page. Give them its
// local type, colors and direction without changing the guide's other component samples.
export function ProductCard({ width, ...props }: React.ComponentProps<typeof CatalogCard>) {
  return <div dir="rtl" className="v3" style={{ width, maxWidth: "100%" }}>
    <CatalogCard {...props} />
  </div>;
}
export const cardHeight = (width: number) => Math.ceil(width / 1.13) + 130;
