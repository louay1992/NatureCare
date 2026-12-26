import React from "react";
import { stageStep, stageTag, type OrderCard } from "../orders";
import { Art } from "./OrderArt";

const steps = ["الاستلام", "التحضير", "الطريق", "التسليم"];
const icons = ["orders", "parcel", "van", "tick", "x"];
const stepOf = (order: OrderCard) => order.tab === "cancelled" ? 4 : (stageStep(order) ?? 4) - 1;

export function OrderTag({ order, testID }: { order: OrderCard; testID?: string }) {
  const stage = stepOf(order);
  return <strong className={`ord-tag st-${stage}`} data-testid={testID}>
    <Art name={icons[stage]} size={17} />{stageTag(order)}
  </strong>;
}

export function OrderProgress({ order, testID }: { order: OrderCard; testID?: string }) {
  const stage = stepOf(order);
  if (stage === 4) return null;
  return <ol className="ord-route" data-stop={stage} data-testid={testID} aria-label="مراحل الطلب">
    <li className="ord-trail" aria-hidden="true"><i /></li>
    {steps.map((s, i) => <li key={s} className={`ord-node ${i === stage ? "is-now" : i < stage ? "is-done" : "is-next"}`}
      aria-current={i === stage ? "step" : undefined}>
      <span><Art name={i < stage ? "tick" : icons[i]} size={18} /></span>{s}
    </li>)}
  </ol>;
}
