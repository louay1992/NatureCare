// The public key belongs to NatureCare's web gateway. No client-supplied country is trusted.
// The proof binds the network country, short lifetime, authenticated token and exact request.
const encoder = new TextEncoder();
const countryCode = /^[A-Z]{2}$/;
const timeWindow = 30_000;
const proofMessage = (country: string, time: string, token: string, raw: string) =>
  encoder.encode(JSON.stringify(["nature-ai-market-v1", country, time, token, raw]));
const decode = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const encode = (value: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(value)));

export async function signMarket(
  privateKey: string,
  country: string,
  token: string,
  raw: string,
  now = Date.now(),
) {
  if (!countryCode.test(country) || country === "XX" || country === "SY") return;
  const time = String(now);
  const key = await crypto.subtle.importKey("pkcs8", decode(privateKey), "Ed25519", false, ["sign"]);
  const signature = await crypto.subtle.sign("Ed25519", key, proofMessage(country, time, token, raw));
  return country + "." + time + "." + encode(signature);
}
export async function verifyMarket(
  publicKey: string | undefined,
  proof: string | null,
  token: string,
  raw: string,
  now = Date.now(),
) {
  if (!publicKey || !proof || proof.length > 150) return;
  const [country, time, signature, ...rest] = proof.split(".");
  if (
    rest.length ||
    !countryCode.test(country) ||
    ["XX", "SY"].includes(country) ||
    !/^\d{13}$/.test(time) ||
    Math.abs(now - Number(time)) > timeWindow ||
    !/^[A-Za-z0-9+/]{86}==$/.test(signature)
  )
    return;
  try {
    const key = await crypto.subtle.importKey("spki", decode(publicKey), "Ed25519", false, ["verify"]);
    if (
      await crypto.subtle.verify("Ed25519", key, decode(signature), proofMessage(country, time, token, raw))
    )
      return country;
  } catch {
    // Invalid proof, key or platform support: keep the local assistant.
  }
}
