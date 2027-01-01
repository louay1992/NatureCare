import { Asset } from "expo-asset";
import type { SalesStatement } from "./statementData";
import { createStatementPDF } from "./statementDocument";

// The two existing Expo font assets are also loaded by the account screen.
// Only static font URLs are fetched. No statement data leaves this device.
async function font(asset: number | string, signal: AbortSignal) {
  const result = await fetch(Asset.fromModule(asset).uri, { cache: "force-cache", signal });
  if (!result.ok) throw new Error("تعذّر تحميل خط الكشف");
  return new Uint8Array(await result.arrayBuffer());
}

export async function downloadStatement(
  name: string, dataset: SalesStatement, labels: string, signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const fonts = await Promise.all([
    font(require("../../../assets/fonts/Arabic-Regular.ttf"), signal),
    font(require("../../../assets/fonts/Arabic-Bold.ttf"), signal),
  ]);
  const bytes = await createStatementPDF(name, dataset, labels, fonts, signal);
  signal.throwIfAborted();
  const href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  try {
    link.href = href;
    link.rel = "noopener";
    link.download = "NatureCare-Wallet-" + dataset.period.from + "-" + dataset.period.to +
      (dataset.filtered || labels ? "-filtered" : "") + ".pdf";
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  }
}
