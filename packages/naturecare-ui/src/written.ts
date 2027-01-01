import type { TextInputProps } from "react-native";

type Focus = NonNullable<TextInputProps["onFocus"]>;
type Box = { setSelection?: (from: number, to: number) => void; select?: () => void };

/** The number in a field is selected when he touches it, so the first figure replaces it.
 *
 *  Use this and never `selectTextOnFocus`: on Android React Native keeps that wish until the field is next laid out, which
 *  can be after the first figure. That figure was then selected and lost to the second, and 35 became 5. Asked for here, it
 *  comes at once, and the phone drops it by itself if he has already written. */
export const selectWritten = (then?: Focus): { onFocus: Focus } => ({
  onFocus: (event) => {
    const box = event.currentTarget as unknown as Box;
    if (box.setSelection) box.setSelection(0, 99);
    else if (box.select) setTimeout(() => box.select?.(), 0); // A browser puts the cursor after it gives the focus.
    then?.(event);
  },
});
