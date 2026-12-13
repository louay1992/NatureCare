const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Expo Router may pass the external URL, its custom-scheme equivalent or a path.
function captainPath(url: URL) {
  const name = url.hostname && url.protocol.startsWith("naturecare-captain") && !url.pathname
    ? "/" + url.hostname : url.pathname;
  return name === "/captain" || name === "/captain.html" ? name : null;
}

export function handledNotice(path: string) {
  try {
    const url = new URL(path, "https://local.invalid");
    const route = captainPath(url);
    return route === "/captain.html" || (route === "/captain" &&
      (url.searchParams.has("exchange") || url.searchParams.has("notification")));
  } catch { return false; }
}

export function orderLink(link: string, origin: string, quickPreview = false): string | null {
  try {
    const url = new URL(link, origin);
    const scheme = quickPreview ? "naturecare-captain-preview:" : "naturecare-captain:";
    const allowed = url.protocol === scheme
      ? !url.hostname || (!url.pathname && ["captain", "captain.html"].includes(url.hostname))
      : url.origin === new URL(origin).origin || (!quickPreview && url.origin === "https://applications.nature-care.net");
    const params = url.searchParams;
    if (!allowed || !captainPath(url) || url.username || url.password || url.hash ||
        params.has("exchange") || params.has("event") || params.getAll("order").length !== 1) return null;
    const id = params.get("order")!;
    return uuid.test(id) ? id.toLowerCase() : null;
  } catch { return null; }
}
