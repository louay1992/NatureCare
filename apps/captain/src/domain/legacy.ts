export function legacySession(
  old: { session?: string | null; signedOut?: boolean },
  supabaseUrl: string,
): string | null {
  if (old.signedOut || !old.session || old.session.length > 65536) return null;
  try {
    const s = JSON.parse(old.session);
    if (typeof s.access_token !== "string" || typeof s.refresh_token !== "string" ||
      !s.refresh_token || !/^[a-f0-9-]{36}$/i.test(s.user?.id || "")) return null;
    const part = s.access_token.split(".")[1];
    const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.iss !== supabaseUrl + "/auth/v1" || claims.sub !== s.user.id) return null;
    return old.session;
  } catch { return null; }
}
