export type DiagnosticSession = { user: { id: string }; access_token: string } | null;

type DeliveryOptions = {
  endpoint: string;
  apiKey: string;
  getSession: () => Promise<DiagnosticSession>;
  fetch: typeof fetch;
};

/** Resolve the current token for each attempt. Never attribute another account's queued event
 * to the user who is now signed in, and never put the token in the report or persistent queue. */
export function createDiagnosticDelivery(options: DeliveryOptions) {
  return async (event: unknown, actor: string | null): Promise<boolean> => {
    const session = await options.getSession();
    const headers: Record<string, string> = {
      "content-type": "application/json",
      apikey: options.apiKey,
    };
    if (actor && session?.user.id === actor && session.access_token) {
      headers.Authorization = "Bearer " + session.access_token;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await options.fetch(options.endpoint, {
        method: "POST", signal: controller.signal, headers, body: JSON.stringify(event),
      });
      if (response.status === 400 || response.status === 413) return true;
      if (!response.ok) throw Error("DIAGNOSTICS_DELIVERY");
      return true;
    } finally {
      clearTimeout(timeout);
    }
  };
}
