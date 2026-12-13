import { useCallback, useEffect, useRef, useState } from "react";
import { message } from "./parts";

/** One server read on screen: the last good answer stays while a new one is read, so a refresh never blanks the list. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  const [settled, setSettled] = useState<string>();
  const wanted = `${key}#${turn}`;
  const loader = useRef(load);
  useEffect(() => { loader.current = load; });
  useEffect(() => {
    let current = true;
    loader.current().then((value) => { if (current) { setData(value); setError(""); setSettled(wanted); } })
      .catch((problem: unknown) => { if (current) { setError(message(problem)); setSettled(wanted); } });
    return () => { current = false; };
  }, [wanted]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  return { data, error, loading: settled !== wanted, reload, setData };
}
