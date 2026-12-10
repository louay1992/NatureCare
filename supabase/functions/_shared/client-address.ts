export function clientAddress(headers: Headers): string {
  // The platform edge supplies CF-Connecting-IP. Preserve forwarding fallbacks for deployments outside that edge.
  return headers.get("cf-connecting-ip")?.trim() || headers.get("x-real-ip")?.trim()
    || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

// Keep a salted source key for the OTP and registration limits without storing the address itself.
export async function hashedClientKey(request: Request, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + "|" + clientAddress(request.headers)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
