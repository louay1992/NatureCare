// Deterministic number, money and phone formatting. Latin digits everywhere: they are what the keyboard
// types, what the server stores and what customers read out on the phone, and Hermes' Intl for ar-SY is not
// stable between devices. Input accepts Arabic-Indic and Persian digits.
const grouped = (n: number, max: number) => {
  const fixed = Math.abs(n).toFixed(max).replace(/\.?0+$/, "");
  const [whole, frac] = fixed.split(".");
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? "." + frac : "")
  );
};
export function formatMoney(n: number) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return (v < 0 ? "-" : "") + grouped(v, 2) + " ل.س";
}
export function formatQty(n: number) {
  return grouped(Number(n), 3);
}
// 0912345678 -> 0912 345 678
export function formatPhone(local: string) {
  const d = local.replace(/\D/g, "");
  return /^09\d{8}$/.test(d)
    ? d.slice(0, 4) + " " + d.slice(4, 7) + " " + d.slice(7)
    : local;
}
const pad = (n: number) => String(n).padStart(2, "0");
export function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
// Keeps a number group in left-to-right order when it sits inside an Arabic sentence (phones, codes).
export const isolateLtr = (s: string) => "\u202A" + s + "\u202C";
