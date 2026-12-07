import { ProtectionSettings, type Protection } from "./Protection";
import { GoogleAccount } from "./GoogleAccount";
import React, { useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Camera, KeyRound, PencilLine, Smartphone, UserRound } from "lucide-react-native";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { formatPhone, isolateLtr } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { avatarUrl, changePassword, changePhone, marketerAccount, updateProfile, uploadAvatar, uploadAvatarBytes, type Account } from "../account";
import { imageProblem } from "../media/imagePrep";
import { openPhoto, PhotoError, type Picked } from "../media/webImage";
import { PhotoCropSheet } from "../media/PhotoCropSheet";
import { useReducedMotionSetting } from "../../design/motion";
import { localPhone, phoneProblem, type Profile } from "../model";
import { Sheet, rtlRow } from "../storefront/controls";

type Edit = "name" | "phone" | "password";
const headings = { name: "تعديل الاسم", phone: "تغيير رقم الموبايل", password: "تغيير كلمة المرور" } as const;

function EditAccount({ field, account, close, saved }: {
  field: Edit;
  account: Account;
  close: () => void;
  saved: (account: Account, message: string) => void;
}) {
  const [value, setValue] = useState(field === "name" ? account.name : "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function submit() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      if (field === "name") {
        if (value.trim().length < 2) throw Error("اكتبي الاسم الكامل.");
        const profile = await updateProfile(value);
        saved(profile, "حُفظ الاسم.");
      } else if (field === "phone") {
        if (phoneProblem(value)) throw Error(phoneProblem(value));
        if (!password) throw Error("اكتبي كلمة المرور الحالية.");
        const phone = localPhone(value);
        await changePhone(phone, password);
        saved(await marketerAccount().catch(() => ({ ...account, phone })), "تغيّر رقم الدخول. استخدمي الرقم الجديد عند تسجيل الدخول.");
      } else {
        if (!password || value.length < 8) throw Error("اكتبي كلمة المرور الحالية وكلمة جديدة من 8 أحرف على الأقل.");
        if (value !== confirm) throw Error("كلمتا المرور غير متطابقتين.");
        if (value === password) throw Error("اختاري كلمة مرور مختلفة.");
        await changePassword(password, value);
        saved(account, "تغيّرت كلمة المرور.");
      }
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <Sheet title={headings[field]} busy={busy} onClose={() => { if (!busy) close(); }}>
      {field !== "name" && <Field label="كلمة المرور الحالية" ltr password value={password} onChangeText={setPassword} maxLength={256} />}
      {field === "name" && <Field label="الاسم الكامل" value={value} onChangeText={setValue} maxLength={120} />}
      {field === "phone" && <Field label="رقم الموبايل الجديد" value={value} onChangeText={setValue} keyboardType="phone-pad" maxLength={24} ltr />}
      {field === "password" && (
        <>
          <Field label="كلمة المرور الجديدة" ltr password value={value} onChangeText={setValue} maxLength={256} />
          <Field label="تأكيد كلمة المرور" ltr password value={confirm} onChangeText={setConfirm} maxLength={256} />
        </>
      )}
      {!!error && <Banner tone="danger" message={error} />}
      <Button title="حفظ التغيير" loading={busy} onPress={() => void submit()} />
    </Sheet>
  );
}

export function AccountSettings({ profile, onChanged, protection }: { profile: Profile; onChanged: () => void; protection: Protection }) {
  const color = usePalette();
  const styles = useStyles();
  const [account, setAccount] = useState<Account | null>(null);
  const [photo, setPhoto] = useState<string>();
  const [edit, setEdit] = useState<Edit>();
  const [target, setTarget] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const savingPhoto = useRef(false);
  const reduced = useReducedMotionSetting();
  // Web: the picked photo waiting in «ضبط الصورة الشخصية», and the short wait while the browser decodes it.
  const [cropping, setCropping] = useState<Picked | null>(null);
  const [opening, setOpening] = useState(false);
  useEffect(() => () => { if (cropping) URL.revokeObjectURL(cropping.url); }, [cropping]);
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const details = await marketerAccount();
        if (!active) return;
        setAccount(details);
        const url = await avatarUrl(details.avatar_path);
        if (active) setPhoto(url);
      } catch {
        if (active) setError("تعذّر تحميل بيانات الملف الشخصي.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [target]);

  // Web: the browser's picker returns the original file (no crop, often 2–6 MB, PNG or WebP), which the server would
  // refuse. It opens in the crop sheet instead, which makes the 512 px JPEG the phone's picker makes.
  async function pickOnWeb() {
    if (!account || opening) return;
    setError("");
    setMessage("");
    try {
      // Opened straight from the tap: the browser shows its file picker only within the tap.
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: false });
      if (result.canceled) return;
      const file = result.assets[0]?.file;
      if (!file) throw new PhotoError("تعذّرت قراءة الصورة. اختاري صورة أخرى.");
      const issue = imageProblem(file);
      if (issue) throw new PhotoError(issue);
      setOpening(true);
      setCropping(await openPhoto(file));
    } catch (problem) {
      setError(problem instanceof PhotoError ? problem.message : "تعذّر فتح الصور. أعيدي المحاولة.");
    } finally {
      setOpening(false);
    }
  }
  async function saveCropped(bytes: Uint8Array) {
    if (!account) throw Error("أعيدي فتح الملف الشخصي.");
    await uploadAvatarBytes(account.id, bytes);
    const updated = await updateProfile(undefined, true);
    const url = await avatarUrl(updated.avatar_path).catch(() => undefined);
    setAccount(updated);
    setPhoto(url);
    setMessage("حُفظت الصورة الشخصية.");
    onChanged();
  }

  async function choosePhoto() {
    if (Platform.OS === "web") { void pickOnWeb(); return; }
    if (!account || savingPhoto.current) return;
    savingPhoto.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7, base64: true });
      if (result.canceled) return;
      const picked = result.assets[0];
      if (!picked?.base64) throw Error("تعذّرت قراءة الصورة.");
      await uploadAvatar(account.id, picked.base64);
      const updated = await updateProfile(undefined, true);
      const url = await avatarUrl(updated.avatar_path).catch(() => undefined);
      setAccount(updated);
      setPhoto(url);
      setMessage("حُفظت الصورة الشخصية.");
      onChanged();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      savingPhoto.current = false;
      setBusy(false);
    }
  }

  const actions = [
    { key: "name", Icon: PencilLine, value: account?.name || profile.name },
    { key: "phone", Icon: Smartphone, value: account?.phone ? isolateLtr(formatPhone(account.phone)) : "" },
    { key: "password", Icon: KeyRound, value: "" },
  ] as const;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <View style={styles.avatar}>
          {photo ? <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" transition={reduced ? 0 : 240} accessibilityLabel="الصورة الشخصية" onError={() => setPhoto(undefined)} testID="account-avatar" /> : <UserRound size={37} color={color.brand} />}
        </View>
        <View style={styles.flex}>
          <Txt kind="title" tone="onHero">{account?.name || profile.name}</Txt>
          <Txt kind="caption" tone="onHero">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt>
        </View>
      </View>
      {loading && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">جارٍ تحديث بيانات الملف…</Txt>}
      <Pressable accessibilityRole="button" accessibilityLabel="اختيار صورة شخصية" accessibilityState={{ disabled: !account || busy || opening, busy: busy || opening }} disabled={!account || busy || opening}
        onPress={() => void choosePhoto()} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Camera size={21} color={color.brand} />
        <Txt style={styles.bold}>{busy ? "جارٍ حفظ الصورة…" : opening ? "نفتح الصورة…" : "الصورة الشخصية"}</Txt>
      </Pressable>
      {actions.map(({ key, Icon, value }) => (
        <Pressable key={key} accessibilityRole="button" accessibilityLabel={headings[key]}
          disabled={!account || busy} onPress={() => { setMessage(""); setEdit(key); }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Icon size={21} color={color.brand} />
          <View style={styles.flex}>
            <Txt style={styles.bold}>{headings[key]}</Txt>
            {!!value && <Txt kind="caption" tone="soft">{value}</Txt>}
          </View>
        </Pressable>
      ))}
      <GoogleAccount />
      <ProtectionSettings protection={protection} />
      {!!message && <Banner tone="success" message={message} />}
      {!!error && <Banner tone="danger" message={error} action={{ title: "تحديث الحساب", onPress: () => { setError(""); setTarget((count) => count + 1); } }} />}
      {cropping && <PhotoCropSheet key={cropping.url} picked={cropping} onSave={saveCropped} onPickAnother={() => void pickOnWeb()} onClose={() => setCropping(null)} />}
      {account && edit && (
        <EditAccount key={edit} field={edit} account={account} close={() => setEdit(undefined)}
          saved={(updated, feedback) => { setAccount(updated); setMessage(feedback); setEdit(undefined); onChanged(); }} />
      )}
    </ScrollView>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  pressed: { opacity: 0.75 },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  hero: { ...rtlRow, gap: space.lg, padding: space.lg, borderRadius: radius.xl, backgroundColor: color.heroFrom },
  avatar: { height: 72, width: 72, borderRadius: 36, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 10, padding: space.md, backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: radius.md },
}));
