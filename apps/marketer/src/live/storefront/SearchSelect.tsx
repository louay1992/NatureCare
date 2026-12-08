import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, Check, Search, X } from "lucide-react-native";
import { Keyboard, Pressable, StyleSheet, View } from "react-native";
import { Button, Empty, Field, Txt } from "../../design/kit";
import { font, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { digits } from "../model";
import { fold } from "./catalogue";
import { IconButton, rtlRow, Sheet } from "./controls";

export type SelectOption = { id: string; name: string; detail?: string; keywords?: string };
export function SearchSelect({ label, options, value, onChange, disabled = false, error, placeholder = "اختاري", hint }: {
  label: string; options: SelectOption[]; value: string; onChange: (value: string) => void;
  disabled?: boolean; error?: string; placeholder?: string; hint?: string;
}) {
  const styles = useStyles(), color = usePalette();
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);
  const selected = options.find((option) => option.id === value);
  // A pick closes the sheet with its own exit, as ✕, the scrim and Back do; the chosen row is already marked while it
  // leaves. onClose forgets it afterwards.
  const sheet = useRef<(() => void) | null>(null);
  const rows = useMemo(() => options.filter((option) => fold(digits(option.name + " " + (option.detail ?? "") + " " + (option.keywords ?? ""))).includes(fold(digits(query)))), [options, query]);
  return <View style={styles.group}>
    <Txt kind="small" tone="soft">{label}</Txt>
    <Pressable accessibilityRole="button" accessibilityLabel={`اختاري ${label}`} accessibilityHint={hint}
      accessibilityValue={{ text: selected?.name ?? placeholder }} accessibilityState={{ disabled, expanded: open }} disabled={disabled}
      onPress={() => { Keyboard.dismiss(); setQuery(""); setLimit(50); setOpen(true); }}
      style={({ pressed }) => [styles.field, error ? styles.invalid : undefined, (pressed || disabled) && styles.dim]}>
      <Txt style={styles.flex} tone={selected ? "ink" : "soft"}>{selected?.name ?? placeholder}</Txt>
      <ChevronDown size={19} color={color.inkSoft} aria-hidden />
    </Pressable>
    {!!error && <Txt kind="small" tone="danger" accessibilityLiveRegion="polite">{error}</Txt>}
    {open && <Sheet title={label} closeRef={sheet} onClose={() => setOpen(false)}>
      <Field label={`بحث في ${label}`} icon={Search} value={query} onChangeText={(text) => { setQuery(text); setLimit(50); }} autoFocus={false}
        returnKeyType="search" autoCorrect={false} maxLength={100} />
      <View style={styles.count}><Txt kind="caption" tone="soft" style={styles.flex}>{rows.length} خيار</Txt>
        {!!query && <IconButton icon={X} label="مسح البحث" onPress={() => setQuery("")} />}</View>
      {!rows.length && <Empty title="لا توجد نتائج مطابقة" body="جرّبي اسماً آخر أو امسحي البحث." />}
      {rows.slice(0, limit).map((option) => <Pressable key={option.id} accessibilityRole="radio" accessibilityLabel={option.name}
        accessibilityState={{ checked: value === option.id }} onPress={() => { onChange(option.id); sheet.current?.(); }}
        style={({ pressed }) => [styles.option, value === option.id && styles.selected, pressed && styles.dim]}>
        <View style={styles.flex}><Txt style={value === option.id ? styles.bold : undefined}>{option.name}</Txt>
          {!!option.detail && <Txt kind="caption" tone="soft">{option.detail}</Txt>}</View>
        {value === option.id && <Check color={color.brand} size={21} aria-hidden />}
      </Pressable>)}
      {rows.length > limit && <Button title={`عرض المزيد (${rows.length - limit})`} variant="ghost" onPress={() => setLimit(limit + 50)} />}
    </Sheet>}
  </View>;
}
const useStyles = themedStyles((color, corners) => StyleSheet.create({
  group: { gap: space.xs }, flex: { flex: 1, minWidth: 0 }, bold: { fontFamily: font.bold },
  field: { ...rtlRow, minHeight: touch + space.sm, padding: space.md, gap: space.sm, backgroundColor: color.surface,
    borderWidth: 1, borderColor: color.fieldLine, borderRadius: corners.md },
  invalid: { borderColor: color.danger }, dim: { opacity: 0.65 },
  count: { ...rtlRow, minHeight: touch },
  option: { ...rtlRow, minHeight: touch + space.sm, gap: space.sm, padding: space.md, borderRadius: corners.md,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  selected: { backgroundColor: color.brandSoft, borderColor: color.brand },
}));
