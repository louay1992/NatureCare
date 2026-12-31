// «بطاقتي»: who he is to the administration and to the customers, and how to have it set right.
import React from "react";
import { Image, View } from "react-native";
import { Facts, L, PageScroll, PaperPage, Row, Rows, leaf, useLeaf } from "@naturecare/ui";
import type { Snapshot } from "../domain/types";
import { useBrandSource } from "../services/branding";

export function ProfilePage({ data, shipping, version, onCopy }: { data: Snapshot; shipping: boolean; version: string; onCopy: (text: string, said: string) => void }) {
  const c = useLeaf(), brand = useBrandSource(), me = data.captain, reach = me.phone || "";
  return (
    <PaperPage title="بطاقتي" titleTestID="page-title" testID="profile-screen">
      <PageScroll>
        <View testID="profile-identity" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 16, paddingTop: 8, paddingBottom: 14 }}>
          <Image source={brand} accessibilityIgnoresInvertColors accessibilityLabel={"شعار " + (data.settings.business_name || "NatureCare")} style={[{ width: 88, height: 80, backgroundColor: c.tint }, leaf("body")]} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <L size={20} weight={700}>{me.name}</L>
            <L weight={600}>{shipping ? "كابتن توصيل وشحن" : "كابتن توصيل"}</L>
            {!!me.province && <L size={14} color={c.muted}>{me.province}</L>}
            {!!(reach || me.email) && <L weight={600} style={{ writingDirection: "ltr" }}>{reach || me.email}</L>}
          </View>
        </View>
        <Facts items={[
          { label: "تعمل مع", value: data.settings.business_name || "NatureCare", words: true },
          { label: "إصدار التطبيق", value: version, words: true },
          { label: "التوقيت", value: "دمشق", words: true },
        ]} />
        <Rows style={{ marginTop: 12 }}>
          {!!reach && <Row testID="profile-copy" icon="copy" title="انسخ رقم هاتفك" onPress={() => onCopy(reach, "نُسخ رقم هاتفك")} />}
          <Row icon="edit" title="بيانات غير صحيحة؟" note="الاسم والهاتف والمحافظة تعدّلها الإدارة. اطلب منها التصحيح." />
        </Rows>
      </PageScroll>
    </PaperPage>
  );
}
