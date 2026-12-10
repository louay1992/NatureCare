/** A change can arrive after an active read started. Wait for any older read, then coalesce changes into a fresh one. */
export function createRefreshQueue() {
  let requested = false;
  let running: Promise<void> | null = null;

  return (inFlight: () => Promise<unknown> | null, refresh: () => Promise<unknown>) => {
    requested = true;
    running ??= Promise.resolve().then(async () => {
      try {
        while (requested) {
          const older = inFlight();
          if (older) await older.catch(() => {});
          requested = false;
          await refresh().catch(() => {});
        }
      } finally {
        running = null;
      }
    });
    return running;
  };
}
