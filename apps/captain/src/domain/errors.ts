/** Outcomes the app expects and explains on screen (expired access, business refusals, revision conflicts,
 * features the server does not have yet) are not faults. Server errors were already reported by diagnosticFetch. */
export function expectedFailure(error: any, status?: number): boolean {
  const code = String(error?.code ?? "");
  // NC409 / NC403 (investment section): the record changed since it was read, or the section or channel is off.
  if (["401", "403", "42501", "PGRST301", "PGRST202", "42883", "404", "P0001", "PT403", "NC409", "NC403"].includes(code)) return true;
  if (typeof status === "number" && (status >= 500 || status === 408 || status === 401 || status === 403)) return true;
  try { if (error?.details && JSON.parse(error.details)?.code) return true; } catch { /* details are free text */ }
  return /network|fetch|timeout|connection/i.test(error?.message || "");
}
