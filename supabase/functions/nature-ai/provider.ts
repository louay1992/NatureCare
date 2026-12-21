// Read-only health probe. Never forwards a prompt, JWT, account ID, country or body.
// The deployment's verified market and models must be narrower than any UI setting.
export function modelProbe(key: string | undefined, models: string[], send: typeof fetch = fetch) {
  return async (model: string, timeoutMs = 4500) => {
    if (!key?.trim() || !models.includes(model) || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(model)) {
      return "provider_unconfigured";
    }
    try {
      const response = await send("https://api.openai.com/v1/models/" + encodeURIComponent(model), {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(Math.min(4500, timeoutMs)),
        headers: { Authorization: "Bearer " + key.trim() },
      });
      // Even the provider's error body is private.
      await response.body?.cancel();
      if (response.status === 200) return "provider_ready";
      if ([401, 403].includes(response.status)) return "provider_denied";
      if (response.status === 404) return "model_unavailable";
      if (response.status === 429) return "provider_limited";
      return "provider_unavailable";
    } catch (error) {
      return error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name)
        ? "provider_timeout"
        : "provider_unavailable";
    }
  };
}
