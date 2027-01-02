import type { SharedValue } from "react-native-reanimated";

export type RowFlow = {
  base: number;
  above: number;
  below: number;
  offset?: SharedValue<number>;
  sc?: HTMLElement;
  engage?: () => void;
  following?: () => boolean;
};
export function rowDisplacement(flow?: RowFlow) {
  return flow ? flow.base - (flow.sc?.scrollTop ?? flow.offset?.get() ?? flow.base) : 0;
}
