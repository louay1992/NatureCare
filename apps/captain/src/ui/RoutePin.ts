import React from "react";
import type { Order } from "../domain/types";

// Offered only on cards within this day's route. A different captain, date,
// or a return from another main tab begins without any temporary override.
export const RoutePin = React.createContext<{
  id: string;
  toggle: (order: Order) => void;
  reason?: string;
} | null>(null);
