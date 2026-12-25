// The top of the store. The first row says whose store it is and opens the conversation with her; it scrolls away. The
// second, the search, stays. On a list the first row becomes the list's own: back, its title and how many it holds.
import React from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { ChevronRight, MapPin, MessageCircle, SlidersHorizontal } from "lucide-react-native";
import { CountBadge } from "@naturecare/ui/src/CountBadge";
import { AnimatedLogo } from "@naturecare/ui/src/AnimatedLogo";
import { useUITheme } from "@naturecare/ui/src/theme";
import { productsText, storeTitle } from "./format";
import { leaf, wordmark } from "./identity";
import { NoticeBell } from "./NoticeBell";
import { Photo } from "./Photo";
import { Column, IconButton, Press, SearchField, T, rtlRow } from "./ui";

export const HEAD = 60, SEARCH = 60;

/** The logo opens leaf by leaf on the first store of a visit, once; after that it simply stands there.
 *  Beside the conversation's button there is room for the store's name alone; its hours stand at the conversation's own head. */
export function BrandRow({ name, photo, hours, chat }: { name: string; photo?: string; hours?: string; chat?: { open: () => void; unread: number } }) {
  const theme = useUITheme();
  // With the bell beside it, the conversation keeps its word only where the store's name still has room.
  const worded = useWindowDimensions().width >= 430;
  return (
    <Column style={{ height: HEAD, justifyContent: "center" }}>
      <View style={[rtlRow, { gap: 10 }]} testID="store-cover">
        {photo ? <Photo uri={photo} fit="cover" style={{ width: 40, height: 40, ...leaf(14) }} first /> : <AnimatedLogo size={38} label="" once="customer-store" />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={18} color={theme.brand} numberOfLines={1} fixed style={{ fontFamily: wordmark, lineHeight: 22 }}>NatureCare</T>
          <T size={13} color={theme.inkSoft} numberOfLines={1} accessibilityRole="header" style={{ lineHeight: 18 }}>{[storeTitle(name), chat ? null : hours].filter(Boolean).join(" · ")}</T>
        </View>
        {!!chat && <Press onPress={chat.open} label={chat.unread ? `محادثة ${name}، ${chat.unread} رسائل جديدة` : `محادثة ${name}`} testID="open-chat"
          style={{ height: 44, minWidth: 44, alignItems: "center", paddingHorizontal: worded ? 14 : 0, backgroundColor: theme.brandSoft, ...leaf(16) }}>
          <View style={[rtlRow, { gap: 6 }]}>
            <MessageCircle size={worded ? 18 : 22} color={theme.brand} strokeWidth={2.2} />
            {worded && <T size={14} bold color={theme.brand}>محادثة</T>}
          </View>
          <CountBadge count={chat.unread} numerals="arabic" testID="chat-unread" style={{ top: -6, left: -4 }} />
        </Press>}
        <NoticeBell />
      </View>
    </Column>
  );
}

export function ListRow({ title, count, back, right }: { title: string; count?: number; back: () => void; right?: React.ReactNode }) {
  const theme = useUITheme();
  return (
    <Column style={{ height: HEAD, justifyContent: "center" }}>
      <View style={[rtlRow, { gap: 10 }]}>
        <IconButton label="رجوع" onPress={back} testID="list-back"><ChevronRight size={24} color={theme.ink} /></IconButton>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={18} bold numberOfLines={1} accessibilityRole="header" testID="list-title" style={{ lineHeight: 24 }}>{title}</T>
          {count != null && <T size={13} color={theme.inkSoft} accessibilityLiveRegion="polite" testID="list-count" style={{ lineHeight: 18 }}>{count ? productsText(count) : "لا نتائج"}</T>}
        </View>
        {right}
      </View>
    </Column>
  );
}

/** Stays at the top. `area`: on the home. `filters`: on a list. */
export function SearchRow({ value, onChange, submit, take, area, filters }: {
  value: string; onChange: (q: string) => void; submit?: () => void; take?: boolean; area?: { name: string | null; open: () => void }; filters?: { count: number; open: () => void };
}) {
  const theme = useUITheme();
  const { width } = useWindowDimensions();
  return (
    <View style={{ backgroundColor: theme.surface, height: SEARCH, justifyContent: "center" }}>
      <Column>
        <View style={[rtlRow, { gap: 8 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <SearchField value={value} onChange={onChange} submit={submit} take={take} placeholder={width < 350 ? "ابحث عن منتج" : "ابحث عن منتج أو علامة"} testID="store-search" />
          </View>
          {filters ? <Press onPress={filters.open} label={filters.count ? `تصفية وترتيب، ${filters.count} مفعّلة` : "تصفية وترتيب"} testID="open-filters"
            style={{ width: 48, height: 48, alignItems: "center", borderWidth: 1, borderColor: filters.count ? theme.brand : theme.line, backgroundColor: filters.count ? theme.brandSoft : theme.surface, ...leaf(16) }}>
            <SlidersHorizontal size={20} color={theme.brand} />
            <CountBadge count={filters.count} numerals="arabic" style={{ top: -6, left: -6 }} />
          </Press> : area ? <Pressable onPress={area.open} accessibilityRole="button" testID="open-area" accessibilityLabel={area.name ? `منطقتك: ${area.name}. تغييرها` : "حدّد منطقتك لتعرف رسوم التوصيل"}
            style={({ pressed }) => [rtlRow, { gap: 4, height: 48, maxWidth: 118, paddingHorizontal: 6, opacity: pressed ? 0.6 : 1 }]}>
            <MapPin size={18} color={theme.brand} />
            <T size={13} bold color={theme.brand} numberOfLines={1} style={{ flexShrink: 1 }}>{area.name ?? "منطقتك"}</T>
          </Pressable> : null}
        </View>
      </Column>
    </View>
  );
}
