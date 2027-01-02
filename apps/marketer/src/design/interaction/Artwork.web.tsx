import React from "react";
import { Asset } from "expo-asset";
import { jasmineSource, type JasmineMark } from "../JasmineIcon";
function Art({ name, size }: { name: JasmineMark; size: number }) {
  return (
    <img
      src={Asset.fromModule(jasmineSource(name)).uri}
      width={size}
      height={size}
      alt=""
      className="nIcon"
      draggable={false}
    />
  );
}
export function Capacity({ active, total, small = false }: { active: number; total: number; small?: boolean }) {
  if (!(total > 0)) return null;
  return (
    <div className={small ? "ratio102 slim102" : "ratio102"} aria-hidden="true">
      <i style={{ width: Math.max(0, Math.min(100, (100 * active) / total)) + "%" }} />
    </div>
  );
}
export function Canopy({ type }: { type: "identity" | "net" | "funds" }) {
  return (
    <div className={"canopy102 " + type} aria-hidden="true">
      <Art name={type === "identity" ? "people" : "wallet"} size={type === "net" ? 76 : 70} />
    </div>
  );
}
export function PricingFace({ help, title }: { help: boolean; title: string }) {
  return (
    <div className="choose102" dir="rtl">
      <div className="illustration102">
        <Art name={help ? "calc" : "book"} size={help ? 48 : 38} />
      </div>
      <div className="title102">
        <strong>{title}</strong>
        <span>{help ? "اختاري هدفك وراجعي الربح قبل الحفظ" : "استخدمي خطة محفوظة أو عدّليها"}</span>
      </div>
      <i aria-hidden="true" />
    </div>
  );
}
export function SendReward({ choose,testID }: { choose: () => void; testID:string }) {
  return (
    <button type="button" aria-label="إرسال مكافأة" className="cta102" data-testid={testID} onClick={choose}>
      <Art name="gift" size={46} />
      <span>
        <strong>إرسال مكافأة</strong>
        <small>مبلغ نقدي أو قسيمة شراء</small>
      </span>
      <i aria-hidden="true" />
    </button>
  );
}
