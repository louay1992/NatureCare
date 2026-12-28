export function createAppTiming(surface: 'sales' | 'captain' | 'customer' | 'console', platform: string, version?: string | null): {
  /** Attach once to the existing Supabase client. Guests are never measured. */
  bind(client: unknown): void;
  measure<T>(operation: 'open' | 'catalogue' | 'submit', work: () => Promise<T>, signal?: AbortSignal): Promise<T>;
};
