// A sign-in, registration or password form that browsers and password managers recognise. In the browser the fields
// sit inside a real <form> (laid out as if it were not there: display contents), so Safari and Chrome offer to save
// the password, suggest a strong one and update a saved entry after a change. A hidden username field gives the saved
// entry its phone when the form asks only for passwords. On the phone it renders its children as they are.
import React, { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { Platform } from "react-native";

const Submit = createContext<(() => void) | null>(null);

// No accessible name on purpose: the form is not a landmark, and a name would repeat the primary button's.
type Props = {
  onSubmit: () => void; username?: string; children: React.ReactNode;
  /** The form's submit, for a primary button outside it (a sheet's footer, which rides on the on-screen keyboard). */
  submitRef?: React.RefObject<(() => void) | null>;
};

export function WebForm({ onSubmit, username, children, submitRef }: Props) {
  const form = useRef<{ requestSubmit?: () => void } | null>(null);
  const latest = useRef(onSubmit);
  useEffect(() => { latest.current = onSubmit; });
  // The primary button goes through the form in the browser, so the submission is the browser's own event.
  const submit = useCallback(() => {
    const element = form.current;
    if (Platform.OS === "web" && element?.requestSubmit) element.requestSubmit();
    else latest.current();
  }, []);
  useEffect(() => {
    if (!submitRef) return;
    submitRef.current = submit;
    return () => { submitRef.current = null; };
  }, [submitRef, submit]);
  if (Platform.OS !== "web") return <Submit.Provider value={submit}>{children}</Submit.Provider>;
  const h = React.createElement as (type: string, props: Record<string, unknown>, ...children: React.ReactNode[]) => React.ReactElement;
  return <Submit.Provider value={submit}>{h("form", {
    ref: form, noValidate: true, autoComplete: "on", style: { display: "contents" },
    onSubmit: (event: { preventDefault: () => void }) => { event.preventDefault(); latest.current(); },
  },
  username !== undefined ? h("input", { type: "text", name: "username", autoComplete: "username", value: username, readOnly: true,
    tabIndex: -1, "aria-hidden": true, style: { position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" } }) : null,
  // No hidden submit button: Enter keeps each field's own behaviour (onSubmitEditing), which calls this form's submit.
  children)}</Submit.Provider>;
}

/** The submit of the nearest WebForm (through the browser's form in the browser), or the given fallback. */
export function useWebFormSubmit(fallback: () => void) {
  return useContext(Submit) ?? fallback;
}

/** The same, for a screen that renders its WebForm and its fields in one component. */
export function WebFormSubmit({ fallback, children }: { fallback: () => void; children: (submit: () => void) => React.ReactNode }) {
  return <>{children(useWebFormSubmit(fallback))}</>;
}
