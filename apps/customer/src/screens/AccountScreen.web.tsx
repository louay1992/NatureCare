import React, { useState } from "react";
import { arDigits, storeTitle } from "../format";
import { NoticeBell, useNoticeDoor } from "../NoticeBell";
import { unreadText } from "../notices";
import { useNotices } from "../noticeStore";
import { PushSettingsRow } from "../PushNotice";
import { I } from "../v3/I";
import { Page } from "../v3/Page";
import type { AccountProps } from "./AccountScreen";
import { CartIcon } from "./OrderArt";

type LinkProps = {
  id: string; icon: string; title: string; note: string;
  open: (node: HTMLButtonElement) => void;
};

function Row({ id, icon, title, note, open }: LinkProps) {
  return <button className="nc-link" data-testid={`account-${id}`} onClick={e => open(e.currentTarget)}>
    <span className="nc-emblem"><I name={icon} size={22} /></span>
    <span className="grow"><b>{title}</b><small>{note}</small></span><I name="left" size={17} />
  </button>;
}

function Shortcut({ id, icon, title, count, open }: Omit<LinkProps, "note"> & { count?: number }) {
  return <button className="nc-quick" data-testid={`account-${id}`} onClick={e => open(e.currentTarget)}>
    <span><I name={icon} size={24} />{!!count && <em>{arDigits(String(count))}</em>}</span>{title}
  </button>;
}

export function AccountScreen({ store, account, marks, area, openOrders, openSaved, openArea, chat, install,
  signIn, signOut, otherStore, restore, page, openAddresses, addressText, openCart, openRecent, cartCount, shop }: AccountProps) {
  const [leaving, setLeaving] = useState(false);
  const notices = useNotices(), door = useNoticeDoor();
  const me = account.phase === "ready" ? account.session.me : null;
  const linked = account.phase === "ready" ? account.session.link : null;
  const shopName = linked?.display_name || storeTitle(store.store.display_name);
  const failed = account.phase === "failed";
  const chosen = area.chosen;
  return <Page name="account" restore={restore} page={page} scrollKey={`${store.store.code}|account`}>
    <div className="nc-account">
      <div className="bar"><h1>حسابي</h1><NoticeBell /><CartIcon open={openCart} count={cartCount} /></div>
      {account.phase === "checking" ? <section className="nc-member" aria-busy="true"><div>نفتح حسابك…</div></section>
        : me ? <section className="nc-member" data-testid="account-me"><div>
          <h2>{me.name ? `أهلاً، ${me.name}` : "أهلاً بك"}</h2>
          {!!me.phone && <p><bdi dir="ltr">{arDigits(me.phone)}</bdi></p>}
          {shop ? <button className="nc-entry nc-shop-name" onClick={() => shop(linked?.code || store.store.code)}
            aria-label={`تسوّق من ${shopName}`} data-testid="account-shop"><I name="store" size={17} />{shopName}</button>
            : <span className="nc-entry nc-shop-name"><I name="store" size={17} />{shopName}</span>}
        </div></section>
        : <section data-testid="account-guest" className="nc-member"><div>
          <h2>{failed ? "تعذّرت قراءة حسابك الآن" : "أهلاً بك"}</h2>
          <p>{failed ? "سلتك ومحفوظاتك على هذا الجهاز كما هي." : "تتصفّح كضيف"}</p>
          {account.phase !== "off" && <button className="nc-entry" onClick={signIn} data-testid="account-sign-in">
            {failed ? "حاول مجدداً" : "تسجيل الدخول"}
          </button>}
        </div></section>}
      <div className="nc-quickrow">
        <Shortcut id="orders" icon="orders" title="طلباتي" open={openOrders} />
        <Shortcut id="saved" icon="heart" title="المفضّلة" count={marks.saved.length} open={openSaved} />
        {openRecent && <Shortcut id="recent" icon="clock" title="شاهدت مؤخراً" count={marks.recent.length} open={openRecent} />}
      </div>
      <section className="nc-group"><h2>{store.store.display_name}</h2>
        {me && openAddresses
          ? <Row id="addresses" icon="pin" title="عناويني" note={addressText || "أضف عنواناً أو عدّل عناوين التوصيل"} open={openAddresses} />
          : openArea && <Row id="area" icon="pin" title="عنوان التوصيل" open={openArea}
              note={chosen ? `${chosen.provinceName}، ${chosen.name}` : "اختر المحافظة والمنطقة"} />}
        {chat && <Row id="chat" icon="chat" title="محادثة المتجر" open={chat.open}
          note={chat.unread ? `ردود جديدة · ${arDigits(String(chat.unread))}` : "اسأل عن منتج أو عن التوصيل"} />}
        <Row id="store" icon="store" title="فتح متجر آخر" open={otherStore} note="أدخل رمز المتجر" />
      </section>
      {(!!install || !!me || notices.phase !== "off") && <section className="nc-group"><h2>التفضيلات</h2>
        <PushSettingsRow key={account.phase === "ready" ? account.user : "guest"} active={!!me} chat={!!chat} />
        {notices.phase !== "off" && <Row id="notices" icon="bell" title="مركز الإشعارات" note={me ? unreadText(notices.unread) : "كل جديد عن طلباتك"} open={door} />}
        {install && <Row id="install" icon="mobile" title="تثبيت NatureCare" note="خطوات الإضافة إلى شاشة الهاتف" open={install.open} />}
      </section>}
      {!!me && <button disabled={leaving} className="nc-logout" data-testid="account-sign-out"
        onClick={() => { setLeaving(true); void signOut().finally(() => setLeaving(false)); }}>
        <I name="logout" size={18} />{leaving ? "نسجّل خروجك…" : "تسجيل الخروج"}
      </button>}
    </div>
  </Page>;
}
