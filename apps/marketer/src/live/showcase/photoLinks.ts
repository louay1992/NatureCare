import { referenceScope, reuseReferences } from "../referenceReads.ts";

type Sign = (paths: string[]) => Promise<Map<string, string>>;

// Batch a team's images in one turn, then join the same path even after the batch is on the wire.
export function photoLinks(sign: Sign, scope: ReturnType<typeof referenceScope>, now = Date.now) {
  const links = new Map<string, { url: string; at: number }>();
  const pending = new Map<string, Promise<string | undefined>>();
  let batch: { paths: Set<string>; result: Promise<Map<string, string>> } | undefined;
  scope.subscribe(() => { links.clear(); pending.clear(); batch = undefined; });
  return function read(path: string | null | undefined): Promise<string | undefined> {
    if (!path || !scope.available()) return Promise.resolve(undefined);
    const at = now(), epoch = scope.current();
    const cached = links.get(path);
    if (cached && at >= cached.at && at - cached.at < 50 * 60_000) return Promise.resolve(cached.url);
    links.delete(path);
    const joined = pending.get(path);
    if (joined) return joined;
    if (!batch) {
      const paths = new Set<string>();
      batch = { paths, result: Promise.resolve().then(() => {
        if (scope.current() !== epoch) return new Map<string, string>();
        batch = undefined;
        return sign([...paths]);
      }) };
    }
    batch.paths.add(path);
    const request = batch.result.then((signed) => {
      if (scope.current() !== epoch) return undefined;
      const url = signed.get(path);
      if (url && reuseReferences && url.length <= 8192) {
        if (links.size >= 200) links.delete(links.keys().next().value!);
        links.set(path, { url, at });
      }
      return url;
    }).finally(() => { if (pending.get(path) === request) pending.delete(path); });
    pending.set(path, request);
    return request;
  };
}
