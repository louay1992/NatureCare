import React, { useCallback, useRef } from "react";
import { Platform, View } from "react-native";

// On web a measurement can finish after a search or a filter has moved a recycled cell
// to another index. Forward only measurements for the committed FlashList
// callback. Keep the list mounted and preserve normal measurements and refs.
// Without it FlashList throws («index out of bounds, not enough layouts»)
// when the shorter list no longer has that index.
const WebListCell = React.forwardRef<React.ComponentRef<typeof View>, React.ComponentPropsWithoutRef<typeof View>>(function WebListCell(
  { onLayout, ...props }, ref,
) {
  const committed = useRef(onLayout);
  React.useLayoutEffect(() => {
    committed.current = onLayout;
    return () => { committed.current = undefined; };
  }, [onLayout]);
  const measure = useCallback<NonNullable<typeof onLayout>>((event) => {
    if (committed.current === onLayout) onLayout?.(event);
  }, [onLayout]);
  return <View {...props} ref={ref} onLayout={measure} />;
});

/** The orders and the statement take it: `CellRendererComponent={listCell}`. The phones keep the library's own cell. */
export const listCell = Platform.OS === "web" ? WebListCell : undefined;
