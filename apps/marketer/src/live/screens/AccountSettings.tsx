import { ProtectionSettings, type AmountsPreference, type Protection } from "./Protection";
import { ImageSettings } from "../imageCache/ImageSettings";
import { GoogleAccount } from "./GoogleAccount";
import React, { useContext, useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Camera, KeyRound, PencilLine, Smartphone, UserRound } from "lucide-react-native";
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useToast, WebForm } from "@naturecare/ui";
import { Banner, Button, Field, Skeleton, Txt } from "../../design/kit";
import { formatPhone, isolateLtr } from "../../design/format";
import { continuous, font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { useNotify } from "../../design/Feedback";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { avatarUrl, changePassword, changePhone, marketerAccount, updateProfile, uploadAvatar, uploadAvatarBytes, type Account } from "../account";
import { imageProblem } from "../media/imagePrep";
import { openPhoto, PhotoError, type Picked } from "../media/webImage";
import { PhotoCropSheet } from "../media/PhotoCropSheet";
import { motionDuration, useReducedMotionSetting } from "../../design/motion";
import { localPhone, type Profile } from "../model";
import { Sheet, rtlRow } from "../storefront/controls";
import { editProblems, firstProblem, type EditKey, type EditValues } from "./accountEdit";

type Edit = "name" | "phone" | "password";
const headings = { name: "تعديل الاسم", phone: "تغيير رقم الموبايل", password: "تغيير كلمة المرور" } as const;
/** A save that went through: the account as the server now has it, and what the toast says. */
type Saved = { account: Account; title: string; message?: string };

/** The server's refusal of a save, kept in view: inside the sheet it asks the sheet to bring it above the footer and
 *  the keyboard, as the kit Field does for its error line (it arrives after a footer press, not on a focused field). */
function Refusal({ message }: { message: string }) {
  const reveal = useContext(KeyboardFocus);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => { reveal(box); }, [message, reveal]);
  return <View ref={box}><Banner tone="danger" message={message} /></View>;
}

function EditAccount({ field, account, close, saved }: {
  field: Edit;
  account: Account;
  close: () => void;
  saved: (result: Saved) => void;
}) {
  const [values, setValues] = useState<EditValues>({ value: field === "name" ? account.name : "", password: "", confirm: "" });
  // A field's problem shows once she has typed in it and left it, or after «حفظ التغيير»; then it follows her typing.
  const [shown, setShown] = useState<Partial<Record<EditKey, boolean>>>({});
  const edited = useRef<Partial<Record<EditKey, boolean>>>({});
  // The server's answer: a wrong current password goes on its field, anything else in the banner under the form.
  const [refused, setRefused] = useState<{ key?: EditKey; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Saved | null>(null);
  const running = useRef(false);
  const notify = useNotify();
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const valueInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const problems = editProblems(field, values);
  const problemOf = (key: EditKey) => (refused?.key === key ? refused.message : shown[key] ? problems[key] : undefined);
  const change = (key: EditKey) => (text: string) => {
    edited.current[key] = true;
    setValues((now) => ({ ...now, [key]: text }));
    if (refused?.key === key) setRefused(null);
  };
  const leave = (key: EditKey) => () => { if (edited.current[key]) setShown((now) => ({ ...now, [key]: true })); };
  const bind = (key: EditKey) => ({ onChangeText: change(key), onBlur: leave(key), error: problemOf(key) });
  async function submit() {
    if (running.current || done) return;
    const first = firstProblem(editProblems(field, values));
    if (first) {
      // Every problem shows under its field, and the first one takes the focus (the sheet brings it above the keyboard).
      setShown({ value: true, password: true, confirm: true });
      notify(false);
      ({ password: passwordInput, value: valueInput, confirm: confirmInput })[first].current?.focus();
      return;
    }
    running.current = true;
    setBusy(true);
    setRefused(null);
    try {
      let result: Saved;
      if (field === "name") result = { account: await updateProfile(values.value), title: "حُفظ الاسم." };
      else if (field === "phone") {
        const phone = localPhone(values.value);
        await changePhone(phone, values.password);
        result = { account: await marketerAccount().catch(() => ({ ...account, phone })), title: "تغيّر رقم الدخول.", message: "استخدمي الرقم الجديد عند تسجيل الدخول." };
      } else {
        await changePassword(values.password, values.value);
        result = { account, title: "تغيّرت كلمة المرور." };
      }
      notify(true);
      setDone(result);
    } catch (problem) {
      const message = (problem as Error)?.message || "تعذّر حفظ التغيير. أعيدي المحاولة.";
      notify(false);
      setRefused({ key: /كلمة المرور الحالية/.test(message) ? "password" : undefined, message });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  // Saved: the sheet leaves with its own exit (it refuses to close while busy, so once busy has cleared), and the account
  // screen takes the result as it goes (the toast comes down as the sheet slides away).
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => { if (done && !busy) closeRef.current?.(); }, [done, busy]);
  // «حفظ التغيير» sits in the sheet's footer, which rides on the on-screen keyboard: reachable while typing even on a
  // 320-wide phone, where the fields and a button in the body never fit above the keyboard together. It submits the
  // browser's form (password managers still see the change).
  const send = useRef<(() => void) | null>(null);
  const sendNow = () => (send.current ? send.current() : void submit());
  // Return on the keyboard moves to the next field (the keyboard stays up), and on the last one saves.
  const next = { returnKeyType: "next" as const, submitBehavior: "submit" as const };
  const last = { returnKeyType: "done" as const, onSubmitEditing: sendNow };
  return (
    <Sheet title={headings[field]} busy={busy} closeRef={closeRef} onClose={() => (done ? saved(done) : close())}
      footer={<Button title={done ? "حُفظ التغيير" : "حفظ التغيير"} loading={busy} completed={!!done} onPress={sendNow} />}>
      {/* Password managers update the saved entry: her phone (the new one when it changes) and the new password. */}
      <WebForm onSubmit={() => void submit()} username={field === "password" ? account.phone : undefined} submitRef={send}>
      {field !== "name" && <Field label="كلمة المرور الحالية" ltr password value={values.password} {...bind("password")} inputRef={passwordInput} maxLength={256}
        autoComplete="current-password" textContentType="password" {...next} onSubmitEditing={() => valueInput.current?.focus()} />}
      {field === "name" && <Field label="الاسم الكامل" value={values.value} {...bind("value")} inputRef={valueInput} maxLength={120} autoComplete="name" {...last} />}
      {field === "phone" && <Field label="رقم الموبايل الجديد" value={values.value} {...bind("value")} inputRef={valueInput} keyboardType="phone-pad" maxLength={24} ltr
        autoComplete={Platform.OS === "web" ? "username" : "tel"} {...last} />}
      {field === "password" && (
        <>
          <Field label="كلمة المرور الجديدة" ltr password value={values.value} {...bind("value")} inputRef={valueInput} maxLength={256} autoComplete="new-password"
            textContentType="newPassword" hint="8 أحرف على الأقل، مختلفة عن الحالية." {...next} onSubmitEditing={() => confirmInput.current?.focus()} />
          <Field label="تأكيد كلمة المرور" ltr password value={values.confirm} {...bind("confirm")} inputRef={confirmInput} maxLength={256} autoComplete="new-password"
            textContentType="newPassword" {...last} />
        </>
      )}
      {!!refused && !refused.key && <Refusal message={refused.message} />}
      </WebForm>
    </Sheet>
  );
}

type SettingsProps = {
  view?: "security" | "storage";
  profile: Profile;
  onChanged: () => void;
  protection: Protection;
  amounts?: AmountsPreference;
};

export function AccountSettings(props: SettingsProps) {
  const styles = useStyles();
  // Local image preferences stay available even when the account server is offline.
  if (props.view === "storage") return (
    <ScrollView testID="account-storage" contentContainerStyle={styles.content}>
      <ImageSettings />
    </ScrollView>
  );
  return <AccountDetails {...props} />;
}

function AccountDetails({ view, profile, onChanged, protection, amounts }: SettingsProps) {
  const security = view === "security";
  const color = usePalette();
  const styles = useStyles();
  const toast = useToast();
  const notify = useNotify();
  const [account, setAccount] = useState<Account | null>(null);
  const [photo, setPhoto] = useState<string>();
  const [edit, setEdit] = useState<Edit>();
  const [target, setTarget] = useState(0);
  const [busy, setBusy] = useState(false);
  // The account could not be read (its retry sits under the hero), and a photo that could not be opened or saved (under
  // the photo row): two different problems with two different ways out.
  const [loadError, setLoadError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [loading, setLoading] = useState(true);
  const savingPhoto = useRef(false);
  const photoSaved = useRef(false);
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
        if (security) return; // Only the password form needs the verified account phone.
        const url = await avatarUrl(details.avatar_path);
        if (active) setPhoto(url);
      } catch {
        if (active) setLoadError("تعذّر تحميل بيانات الملف الشخصي.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [target, security]);
  const confirm = ({ title, message }: { title: string; message?: string }) => toast.show({ title, message, meaning: "done", durationMs: 2600 });

  // Web: the browser's picker returns the original file (no crop, often 2–6 MB, PNG or WebP), which the server would
  // refuse. It opens in the crop sheet instead, which makes the 512 px JPEG the phone's picker makes.
  async function pickOnWeb() {
    if (!account || opening) return;
    setPhotoError("");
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
      setPhotoError(problem instanceof PhotoError ? problem.message : "تعذّر فتح الصور. أعيدي المحاولة.");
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
    // Confirmed once the crop sheet has left (its onClose), so the toast is not drawn under the sheet's scrim.
    photoSaved.current = true;
    onChanged();
  }

  async function choosePhoto() {
    if (Platform.OS === "web") { void pickOnWeb(); return; }
    if (!account || savingPhoto.current) return;
    savingPhoto.current = true;
    setBusy(true);
    setPhotoError("");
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
      notify(true);
      confirm({ title: "حُفظت الصورة الشخصية." });
      onChanged();
    } catch (problem) {
      notify(false);
      setPhotoError((problem as Error)?.message || "تعذّر حفظ الصورة. أعيدي المحاولة.");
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
    <ScrollView testID={security ? "account-security" : "account-profile"} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {!security && <View style={styles.hero}>
        <View style={styles.avatar}>
          {photo ? <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" transition={reduced ? 0 : motionDuration.reveal} accessibilityLabel="الصورة الشخصية" onError={() => setPhoto(undefined)} testID="account-avatar" /> : <UserRound size={37} color={color.brand} />}
        </View>
        <View style={styles.flex}>
          <Txt kind="title" tone="onHero">{account?.name || profile.name}</Txt>
          <Txt kind="caption" tone="onHero">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt>
        </View>
      </View>}
      {/* The account could not be read: said right under the hero, with its retry, never at the foot of the page. */}
      {!!loadError && !account && <Banner tone="danger" message={security ? "تعذّر تحميل بيانات تغيير كلمة المرور." : loadError} action={{ title: "تحديث الحساب", onPress: () => { setLoadError(""); setTarget((count) => count + 1); } }} />}
      {loading && !account ? (
        // Reserve only the rows for the current section.
        <View style={styles.rows} testID="account-settings-loading">
          <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" style={styles.announce}>{security ? "جارٍ تحميل الأمان…" : "جارٍ تحديث بيانات الملف…"}</Txt>
          {(security ? [touch + 10] : [touch + 10, 70, 70]).map((height, index) => <Skeleton key={index} height={height} />)}
        </View>
      ) : account ? (
        <View style={styles.rows}>
          {!security && <Pressable accessibilityRole="button" accessibilityLabel="اختيار صورة شخصية" accessibilityState={{ disabled: busy || opening, busy: busy || opening }}
            aria-busy={busy || opening} aria-disabled={busy || opening} disabled={busy || opening}
            onPress={() => void choosePhoto()} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Camera size={21} color={color.brand} />
            <Txt style={styles.bold}>{busy ? "جارٍ حفظ الصورة…" : opening ? "نفتح الصورة…" : "الصورة الشخصية"}</Txt>
          </Pressable>}
          {!!photoError && <Banner tone="danger" message={photoError} action={{ title: "اختيار صورة أخرى", onPress: () => void choosePhoto() }} />}
          {actions.filter(({ key }) => (key === "password") === security).map(({ key, Icon, value }) => (
            <Pressable key={key} accessibilityRole="button" accessibilityLabel={headings[key]}
              disabled={busy} onPress={() => setEdit(key)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Icon size={21} color={color.brand} />
              <View style={styles.flex}>
                <Txt style={styles.bold}>{headings[key]}</Txt>
                {!!value && <Txt kind="caption" tone="soft">{value}</Txt>}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {security && <>
        <GoogleAccount />
        <ProtectionSettings protection={protection} amounts={amounts} />
      </>}
      {cropping && <PhotoCropSheet key={cropping.url} picked={cropping} onSave={saveCropped} onPickAnother={() => void pickOnWeb()}
        onClose={() => {
          setCropping(null);
          if (photoSaved.current) { photoSaved.current = false; confirm({ title: "حُفظت الصورة الشخصية." }); }
        }} />}
      {account && edit && (
        <EditAccount key={edit} field={edit} account={account} close={() => setEdit(undefined)}
          saved={(result) => { setAccount(result.account); setEdit(undefined); confirm(result); onChanged(); }} />
      )}
    </ScrollView>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  pressed: { opacity: 0.75 },
  content: { padding: space.lg, gap: space.md },
  rows: { gap: space.md },
  // Read by screen readers (a polite live region), never drawn: the placeholders show the wait.
  announce: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  hero: { ...rtlRow, gap: space.lg, padding: space.lg, borderRadius: radius.xl, ...continuous, backgroundColor: color.heroFrom },
  avatar: { height: 72, width: 72, borderRadius: 36, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 10, padding: space.md, backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: radius.md, ...continuous },
}));
