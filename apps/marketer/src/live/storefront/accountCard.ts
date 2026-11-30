export type AccountCardOptions = { style: "wallet" | "classic" | "minimal"; balance: boolean; held: boolean; points: boolean; expected: boolean };
export function readAccountCard(input?: Partial<AccountCardOptions>): AccountCardOptions {
  return { style: input?.style === "classic" || input?.style === "minimal" ? input.style : "wallet",
    balance: input?.balance !== false, held: input?.held !== false, points: input?.points !== false, expected: input?.expected === true };
}
