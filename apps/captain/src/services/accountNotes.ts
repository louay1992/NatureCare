// Small things a screen keeps for one account on this phone, encrypted: written in turn, and never for an account that signed out
// while they were on their way.
import { client } from "./api";
import { vault } from "./vault";

const keyOf = (owner: string, name: string) => `private:${owner}:${name}`;
const mine = async (owner: string) => (await client.auth.getSession()).data.session?.user.id === owner && !(await vault.get("logged-out"));
let writes: Promise<unknown> = Promise.resolve();

export const accountNotes = {
  /** What was kept, after whatever is still being written. */
  async read<T>(owner: string, name: string): Promise<T | null> {
    await writes;
    return vault.get<T>(keyOf(owner, name)).catch(() => null);
  },
  /** `null` takes it away. */
  write(owner: string, name: string, value: unknown) {
    writes = writes.then(async () => {
      if (value !== null && !(await mine(owner))) return;
      if (value !== null) await vault.set(keyOf(owner, name), value);
      // Signing out while it was being written must not leave it behind.
      if (value === null || !(await mine(owner))) await vault.remove(keyOf(owner, name));
    }).catch(() => {});
  },
};
