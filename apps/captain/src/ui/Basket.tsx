import { Pressable, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card, Empty, Icon, Text, useTheme } from "./primitives";
import type { Preferences } from "../domain/preferences";
import type { PickingRow } from "../domain/picking";

export function Basket({
  rows,
  ordersCount,
  remaining,
  total,
  prefs,
  disabled,
  onPick,
  error,
}: {
  rows: PickingRow[];
  ordersCount: number;
  remaining: number;
  total: number;
  prefs: Preferences;
  disabled: boolean;
  onPick: (key: string) => void;
  error: string;
}) {
  const { colors, s } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!rows.length) return <Empty title="لا توجد منتجات للتجهيز" />;
  const complete = remaining === 0;
  const tiles =
    prefs.basketView === "tiles" &&
    width - insets.left - insets.right >= 360 &&
    fontScale <= 1.2 &&
    prefs.font !== "large";
  const percent = total ? Math.round((1 - remaining / total) * 100) : 0;
  const rowView = (row: PickingRow) => {
    const done = row.remaining === 0;
    return (
      <Pressable
        key={row.key}
        accessibilityRole="checkbox"
        accessibilityLabel={row.name + "، " + row.quantity + " قطعة"}
        accessibilityState={{ checked: done, disabled }}
        aria-checked={done}
        disabled={disabled}
        onPress={() => onPick(row.key)}
        style={({ pressed }) => [
          s.card,
          tiles ? { width: "48%", padding: 11, gap: 8 } : s.row,
          {
            minHeight: 64,
            backgroundColor: done
              ? colors.successFill
              : pressed
                ? colors.soft
                : colors.card,
          },
        ]}
      >
        <View style={tiles ? s.row : { alignSelf: "flex-start" }}>
          <Icon
            name={done ? "checkc" : "box"}
            color={done ? colors.green : colors.primary}
            size={23}
          />
          {tiles && (
            <Text style={{ fontWeight: "700", color: colors.primary }}>
              ×{row.quantity}
            </Text>
          )}
        </View>
        <View style={{ flex: tiles ? undefined : 1, minWidth: 0, gap: 3 }}>
          <Text style={{ fontWeight: "700" }}>{row.name}</Text>
          <Text style={s.muted}>
            {done
              ? "تم التجهيز"
              : "باقي " + row.remaining + " من " + row.quantity}
          </Text>
        </View>
        {!tiles && (
          <Text
            style={{ fontSize: 19, fontWeight: "700", color: colors.primary }}
          >
            ×{row.quantity}
          </Text>
        )}
      </Pressable>
    );
  };
  return (
    <View testID={"basket-view-" + prefs.basketView} style={{ gap: 10 }}>
      <Card
        style={{
          gap: 8,
          backgroundColor: complete ? colors.successFill : colors.soft,
        }}
      >
        <View style={s.row}>
          <Icon
            name={complete ? "checkc" : "box"}
            color={complete ? colors.green : colors.primary}
          />
          <Text
            accessibilityLiveRegion="polite"
            style={{
              fontWeight: "700",
              flex: 1,
              color: complete ? colors.green : colors.text,
            }}
          >
            {complete
              ? "جاهز للتوصيل"
              : remaining +
                (prefs.basketCount === "kinds" ? " صنف متبقٍ" : " قطعة متبقية")}
          </Text>
          <Text style={s.muted}>{percent}%</Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={{ height: 6, borderRadius: 6, backgroundColor: colors.border }}
        >
          <View
            style={{
              height: 6,
              width: percent + "%",
              borderRadius: 6,
              alignSelf: "flex-end",
              backgroundColor: complete ? colors.green : colors.primary,
            }}
          />
        </View>
        <Text style={s.muted}>{ordersCount} طلب قيد التوصيل</Text>
      </Card>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      {prefs.basketView === "progress" ? (
        [false, true].map((done) => {
          const group = rows.filter((row) => (row.remaining === 0) === done);
          return group.length ? (
            <View key={String(done)} style={{ gap: 8 }}>
              <Text style={{ fontWeight: "700", color: colors.muted }}>
                {done ? "تم تجهيزها" : "بانتظار التجهيز"} · {group.length}
              </Text>
              {group.map(rowView)}
            </View>
          ) : null;
        })
      ) : (
        <View
          style={
            tiles
              ? [
                  s.row,
                  {
                    flexWrap: "wrap",
                    alignItems: "stretch",
                    justifyContent: "space-between",
                  },
                ]
              : { gap: 8 }
          }
        >
          {rows.map(rowView)}
        </View>
      )}
    </View>
  );
}
