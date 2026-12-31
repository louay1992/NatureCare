// Each fragment rides the existing icon's own animated pivot. The account row
// owns this opt-in context. Receipts, the catalogue and other users of Part
// continue to draw their ordinary paths outside these specific rows.
import React, { createContext, useContext, useId } from "react";
import { ClipPath, Defs, Image as SvgImage, Path } from "react-native-svg";
import { jasmineSource, type JasmineMark } from "../JasmineIcon";
import type { AccountIconOptions } from "./account-brand";

type Piece = { art: JasmineMark; cut?: string; keepFrom?: number };
const pieces: Partial<Record<AccountIconOptions["name"], readonly Piece[]>> = {
  wallet: [
    { art: "wallet", cut: "M0 0H100V50.4H69L62 52.4 57.4 57.4 56.4 65 60.4 70.6 67 73.6H100V100H0Z" },
    { art: "wallet", cut: "M100 50H69L62 52 57 57 56 65 60 71 67 74H100Z" },
  ],
  receipt: [{ art: "ticket", keepFrom: 1 }],
  gift: [{ art: "gift", cut: "M0 54H100V100H0Z" }, { art: "gift", cut: "M0 0H100V54.5H0Z" }],
  profile: [
    { art: "account", cut: "M0 53.6H100V100H0Z", keepFrom: 3 },
    { art: "account", cut: "M0 0H100V54H0Z" },
  ],
  customers: [
    { art: "people", cut: "M0 0H36V42L44 51 31 56 24 67 23 92H77L76 67 69 56 56 51 65 42V0H100V100H0Z" },
    { art: "people", cut: "M35 0H65V42L56 50 70 56 77 67 78 95H22L23 67 30 56 44 50 35 42Z" },
  ],
  orderAlerts: [
    { art: "bell", cut: "M36 88A14 12 0 1 0 64 88A14 12 0 1 0 36 88" },
    { art: "bell", cut: "M0 0H100V100H63V80H37V100H0Z" },
  ],
  palette: [{ art: "palette" }],
  sliders: [{ art: "bars" }, { art: "knob0", keepFrom: 1 }, { art: "knob1", keepFrom: 1 }, { art: "knob2", keepFrom: 1 }],
  grid: [
    { art: "grid", cut: "M49.8 0H100V50.2H49.8Z" }, { art: "grid", cut: "M0 0H50.2V50.2H0Z" },
    { art: "grid", cut: "M0 49.8H50.2V100H0Z" }, { art: "grid", cut: "M49.8 49.8H100V100H49.8Z" },
  ],
  amounts: [{ art: "eye" }, { art: "eye", cut: "M26.3 50A23.7 23.7 0 1 0 73.7 50A23.7 23.7 0 1 0 26.3 50" }],
  refresh: [{ art: "repeat" }],
  logout: [{ art: "door", keepFrom: 2 }, { art: "exitarrow" }],
  trend: [{ art: "chart" }],
};

export const AccountJewel = createContext<AccountIconOptions["name"] | null>(null);
const Fragment = createContext<Piece | null>(null);

export function useAccountFragments(children: React.ReactNode) {
  const name = useContext(AccountJewel);
  const art = name && pieces[name];
  if (!art) return children;
  return React.Children.map(children, (node, i) => art[i] ? <Fragment.Provider value={art[i]}>{node}</Fragment.Provider> : node);
}

export function useAccountDrawing(children: React.ReactNode) {
  const piece = useContext(Fragment);
  const id = "jewel" + useId().replace(/[^A-Za-z0-9]/g, "");
  if (!piece) return children;
  return <>
    {piece.cut && <Defs><ClipPath id={id}><Path d={piece.cut} transform="scale(0.24)" /></ClipPath></Defs>}
    <SvgImage href={jasmineSource(piece.art)} width={24} height={24} clipPath={piece.cut ? `url(#${id})` : undefined} />
    {piece.keepFrom != null && React.Children.toArray(children).slice(piece.keepFrom)}
  </>;
}
