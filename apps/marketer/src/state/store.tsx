import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createDemoOrder,
  validateLine,
  type Customer,
  type Line,
  type Order,
} from "../domain/orders";
import { initialOrders, regions } from "../data/demo";
const KEY = "naturecare.marketer.demo.v1";
type State = {
  cart: Line[];
  orders: Order[];
  entered: boolean;
  readNotifications: boolean;
  favorites: string[];
};
type API = State & {
  ready: boolean;
  error: string;
  putLine: (line: Line) => void;
  remove: (id: string) => void;
  quantity: (id: string, n: number) => void;
  enter: () => void;
  leave: () => void;
  read: () => void;
  submit: (customer: Customer, requestId: string) => Promise<Order>;
  clearError: () => void;
  toggleFavorite: (id: string) => void;
};
const Context = createContext<API | null>(null);
export function Provider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({
    cart: [],
    orders: initialOrders,
    entered: false,
    readNotifications: false,
    favorites: [],
  });
  const current = useRef(state),
    queue = useRef(Promise.resolve());
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  const commit = (next: State) => {
    current.current = next;
    setState(next);
  };
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw && mounted) {
          const saved = JSON.parse(raw) as State;
          if (
            !Array.isArray(saved.cart) ||
            !Array.isArray(saved.orders) ||
            typeof saved.entered !== "boolean"
          )
            throw Error("invalid");
          saved.cart.forEach(validateLine);
          commit({
            ...saved,
            favorites: Array.isArray(saved.favorites)
              ? saved.favorites.filter((x) => typeof x === "string")
              : [],
          });
        }
      })
      .catch(() =>
        setError("تعذر استعادة التجربة المحفوظة. يمكنك البدء من جديد."),
      )
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const copy = JSON.stringify(state);
    queue.current = queue.current
      .catch(() => {})
      .then(() => AsyncStorage.setItem(KEY, copy))
      .catch(() =>
        setError(
          "تعذر الحفظ على هذا الجهاز. أبقي التطبيق مفتوحًا لحين المحاولة مجددًا.",
        ),
      );
  }, [state, ready]);
  const update = (change: Partial<State>) =>
    commit({ ...current.current, ...change });
  const api: API = {
    ...state,
    ready,
    error,
    clearError: () => setError(""),
    toggleFavorite: (id) => {
      const currentFavorites = current.current.favorites;
      update({
        favorites: currentFavorites.includes(id)
          ? currentFavorites.filter((x) => x !== id)
          : [...currentFavorites, id],
      });
    },
    enter: () => update({ entered: true }),
    leave: () => update({ entered: false }),
    read: () => update({ readNotifications: true }),
    putLine: (line) => {
      validateLine(line);
      update({
        cart: [
          ...current.current.cart.filter((l) => l.productId !== line.productId),
          line,
        ],
      });
    },
    remove: (id) =>
      update({ cart: current.current.cart.filter((l) => l.productId !== id) }),
    quantity: (id, n) => {
      const cart = current.current.cart.map((l) =>
        l.productId === id ? { ...l, quantity: n } : l,
      );
      cart.forEach(validateLine);
      update({ cart });
    },
    submit: async (customer, requestId) => {
      const now = current.current;
      const order = createDemoOrder(
        now.orders,
        {
          requestId,
          id: `DEMO-${Date.now()}`,
          createdAt: new Date().toISOString(),
          customer,
          lines: now.cart,
        },
        regions,
      );
      if (now.orders.some((o) => o.requestId === requestId)) return order;
      const next = { ...now, cart: [], orders: [order, ...now.orders] };
      // Persist before reporting success. Serialize against outstanding cart saves.
      const write = queue.current
        .catch(() => {})
        .then(() => AsyncStorage.setItem(KEY, JSON.stringify(next)));
      queue.current = write;
      await write;
      commit(next);
      return order;
    },
  };
  return <Context.Provider value={api}>{children}</Context.Provider>;
}
export function useStore() {
  const store = useContext(Context);
  if (!store) throw Error("Missing Provider");
  return store;
}
