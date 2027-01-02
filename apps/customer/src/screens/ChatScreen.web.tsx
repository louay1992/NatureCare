import { forgetPhoto } from "../api";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useHoldKeyboardRoom, useWebKeyboard } from "@naturecare/ui/src/webKeyboard";
import { isEmptyDraft } from "@naturecare/ui/src/chat/ChatComposer";
import { MAX_BODY } from "@naturecare/ui/src/chat/thread";
import { catalogOf, fold, type Entry } from "../catalog";
import { visibleImage } from "../v3/imageLoading";
import { questionCard, suggestionsFor } from "../chat";
import { arDigits, money, storeTitle } from "../format";
import { replyHoursText, type OpenStore } from "../model";
import { orderLabel, orderPrompts, peekOrder, takeOrder } from "../orderChat";
import { stageTag } from "../orders";
import { useStorePhoto } from "../ui";
import { NextBatch } from "../v3/NextBatch";
import { I } from "../v3/I";
import { CartIcon } from "./OrderArt";
import { ChatLog, Product, Quotation } from "./ChatLog.web";
import type { ChatProps } from "./ChatScreen";

function Picker({ store, select, close }: { store: OpenStore; select: (entry: Entry, id?: string) => void; close: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<Entry | null>(null);
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(18);
  const term = fold(query);
  const matches = catalogOf(store.products).entries.filter(e => !term || Object.values(e.hay).some(s => s.includes(term)));
  useLayoutEffect(() => {
    const node = panel.current!;
    const from = document.activeElement;
    node.showModal();
    return () => { node.close(); if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  return <dialog className="ncm-picker" ref={panel} onCancel={close} aria-labelledby="ncm-title"
    onClick={e => { if (e.target === e.currentTarget && e.clientY < e.currentTarget.getBoundingClientRect().top) close(); }}>
    <div className="bar"><h2 id="ncm-title" className="grow">{picked ? "اختيار " + (picked.product.option_name || "الخيار") : "إرفاق منتج"}</h2>
      <button className="ico" aria-label="إغلاق" onClick={close}><I name="x" /></button>
    </div>
    {picked ? <>
      <h3>{picked.parts.short}</h3>
      <div className="pills pad">{picked.product.options.map(o =>
        <button key={o.id} className="choice" onClick={() => select(picked, o.id)}>{arDigits(o.value)}{o.available ? "" : " · نفد"}</button>)}</div>
      <button className="subtle wide" onClick={() => select(picked)}>السؤال عن المنتج دون تحديد خيار</button>
      <button className="textlink wide" onClick={() => setPicked(null)}>تغيير المنتج</button>
    </> : <>
      <label className="searchbox"><I name="search" size={20} />
        <input type="search" aria-label="بحث عن منتج" placeholder="ابحث عن منتج أو علامة" maxLength={80}
          value={query} onChange={e => { setSize(18); setQuery(e.currentTarget.value); panel.current!.scrollTop = 0; }} />
      </label>
      <div id="ncm-matches">{matches.slice(0, size).map(entry => {
        const card = questionCard(store, entry);
        return <button key={card.product_id} className="ncm-option" data-testid={"chat-pick-" + card.product_id}
          onClick={() => entry.product.options.length ? setPicked(entry) : select(entry)}>
          <img ref={visibleImage} loading="lazy" decoding="async" width={49} height={56} alt="" src={card.image || "/v3/logo0.webp"} /><span className="grow">
            <b>{arDigits(entry.parts.short)}</b><small>{[entry.brand, entry.parts.size].filter(Boolean).join(" · ")}</small></span>
          {card.price != null && <span className="price">{card.from && "من "}{money(card.price)}</span>}
        </button>;
      })}</div>
      {!matches.length && <p>لم نجد منتجاً بهذا الاسم.</p>}
      {size < matches.length && <NextBatch remaining={matches.length - size} reveal={() => setSize(n => n + 18)} />}
    </>}
  </dialog>;
}

function Panel({ id, title, body, open, label }: { id: string; title: string; body: string; open: () => void; label: string }) {
  return <section className="ord-empty nc-chat-panel" data-testid={id}><I name="chat" size={36} /><h2>{title}</h2>
    <p>{body}</p><button className="primary" data-testid={id + "-action"} onClick={open}>{label}</button></section>;
}

export function ChatScreen(props: ChatProps) {
  return <Conversation key={props.store.store.code + "|" + (props.chat.user ?? "guest")} {...props} />;
}

function Conversation({ store, chat, ask, asked, back, openProduct, signIn, openStore, openCart, cartCount }: ChatProps) {
  const { phase, user, thread, draft, change, draftReady } = chat;
  const { display_name: peer, code } = store.store;
  const photo = useStorePhoto(store.store.photo);
  const { byId } = catalogOf(store.products);
  const [picked, setPicked] = useState(false);
  const [context, setContext] = useState(() => user && !ask ? peekOrder(code, user) : null);
  if (ask && context) setContext(null);
  const [question, setQuestion] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const keyboard = useWebKeyboard();
  useHoldKeyboardRoom(frame, true);
  const order = !ask && phase === "ready" ? context : null;
  const { product } = draft;
  const [quoted, setQuoted] = useState<typeof draft.reply>(null);
  const reply = order ? quoted : draft.reply;
  const about = product ? byId.get(product.product_id) : undefined;
  const body = order ? question : draft.body;
  const prefix = order ? orderLabel(order) + " · " : "";
  const left = MAX_BODY - body.length - prefix.length;
  const guest = phase === "guest";
  const canWrite = guest || (phase === "ready" && thread.room?.can_send !== false);
  const canSend = canWrite && draftReady && left >= 0 && (order ? !!body.trim() : !isEmptyDraft(draft));
  const writing = (text: string) => order ? setQuestion(text) : change({ ...draft, body: text });
  const attach = (entry: Entry, option?: string | null) => {
    const next = questionCard(store, entry, option);
    const previous = product ? suggestionsFor(product, about?.product.option_name, !!about?.product.options.length).indexOf(draft.body) : -1;
    // Keep an untouched ready question in step with her colour/size. Never rewrite a question she edited.
    const text = previous < 0 ? draft.body : suggestionsFor(next, entry.product.option_name, !!entry.product.options.length)[previous];
    change({ ...draft, product: next, body: text });
  };
  const replyTo = (q: NonNullable<typeof reply>) => {
    if (order) setQuoted(q);
    else change({ ...draft, reply: q });
    field.current?.focus();
  };
  const send = () => {
    if (!canSend) return;
    if (guest) { signIn(); return; }
    if (order) {
      void chat.sendQuestion(prefix + question.trim(), quoted);
      setQuoted(null);
      setContext(null);
      setQuestion("");
    } else void chat.send();
    field.current?.focus();
  };
  useEffect(() => {
    if (user) takeOrder(code, user);
  }, [code, user]);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!ask) { handled.current = null; return; }
    if (!draftReady) return;
    const key = ask.product + ":" + (ask.option || "");
    if (handled.current === key) return;
    handled.current = key;
    const entry = byId.get(ask.product);
    if (entry) change({ ...draft, product: questionCard(store, entry, ask.option) });
    asked();
  }, [ask, asked, draftReady, byId, change, draft, store]);
  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = node.scrollHeight + "px";
  }, [body, phase, keyboard.open]);
  const strip = phase !== "ready" || !thread.room ? null
    : chat.live === "paused" ? "لا يوجد اتصال. تصل الرسائل عند عودته."
    : chat.live === "fallback" ? "الاتصال بطيء. نحدّث المحادثة كل نصف دقيقة." : null;
  const notify = chat.restored && !order ? `تم الدخول. راجع رسالتك إلى ${peer} ثم اضغط إرسال.`
    : guest && !isEmptyDraft(draft) ? "عند الإرسال نطلب رقم موبايلك مرة واحدة، ليصلك الرد."
    : order ? "لن يُرفق عنوانك. يُرسل رقم الطلب مع سؤالك فقط." : null;
  const prompts = order ? orderPrompts(order) : suggestionsFor(product, about?.product.option_name, !!about?.product.options.length);
  const questions = canWrite && !body && (!!order || (!reply && (!!product || (!thread.messages.length && !thread.waiting.length)))) &&
    <div className="ncm-prompts" data-testid="chat-suggestions" aria-label="أسئلة جاهزة تعبّئ الحقل">
      {!order && !product && <button onClick={() => setPicked(true)}><I name="bag" size={18} />اسأل عن منتج</button>}
      {prompts.slice(0, order || product ? 3 : 2).map((text, i) => <button key={text} onClick={() => { writing(text); field.current?.focus(); }}>
        <I name={(order ? ["orders", "clock", "chat"] : product ? ["tick", "tag", "truck"] : ["truck", "orders"])[i]} size={18} />{text}
      </button>)}
    </div>;
  const unavailable = phase === "off" ? <Panel id="chat-off" title="المحادثة غير متاحة الآن" body="يمكنك متابعة التسوّق والطلب كالمعتاد." open={back} label="العودة إلى المعرض" />
    : phase === "elsewhere" ? <Panel id="chat-elsewhere" title={chat.elsewhere ? `حسابك مع ${storeTitle(chat.elsewhere.display_name)}` : "حسابك مع معرض آخر"}
      body={`رسائلك تصل إلى صاحب المعرض الذي يتبعه حسابك. لم نرسل شيئاً إلى ${peer}.`}
      label={chat.elsewhere ? `افتح ${storeTitle(chat.elsewhere.display_name)}` : "العودة إلى المعرض"} open={() => chat.elsewhere ? openStore(chat.elsewhere.code) : back()} />
    : phase === "failed" ? <Panel id="chat-failed" title="تعذّر فتح المحادثة" body="تحقّق من الإنترنت. ما كتبته محفوظ على هذا الجهاز." label="أعد المحاولة" open={chat.again} />
    : phase === "reading" ? <div data-testid="chat-reading" className="ncm-writing" aria-busy="true" aria-label="جارٍ فتح المحادثة">
      <span className="ncm-dots"><i /><i /><i /></span></div> : null;
  return <div dir="rtl" data-page="chat" data-testid="chat" ref={frame} className={`v3 nc-chat${keyboard.top > 0 && keyboard.top < 500 ? " ncm-short" : ""}`}
    style={{ paddingBottom: keyboard.inset }}>
    <main id="screen">
      <header className="ncm-head">
        <button className="ico" data-testid="chat-back" aria-label="رجوع" onClick={back}><I name="right" /></button>
        <img src={photo || "/v3/logo0.webp"} width="40" height="40" alt=""
          onError={e => { void forgetPhoto(photo); if (!e.currentTarget.src.endsWith("/v3/logo0.webp")) e.currentTarget.src = "/v3/logo0.webp"; }} />
        <div className="grow">
          <h1 data-testid="chat-peer">{peer}</h1>
          <span id="ncm-state">{replyHoursText(store.store.reply_hours) || "الرد من صاحب المعرض مباشرة"}</span>
        </div>
        <CartIcon open={openCart} count={cartCount} />
      </header>
      {strip && <div role="status" data-testid="chat-connection" className="ord-note">{strip}</div>}
      {unavailable || <ChatLog key={user ?? "guest"} chat={chat} peer={peer} openProduct={openProduct} reply={replyTo} prompts={questions} />}
    </main>
    {(canWrite || phase === "reading" || phase === "failed") && <div id="foot">
      <section className="ncm-editor" data-testid="chat-composer">
        <div id="ncm-context">
          {order && <div className="ncm-attach" data-testid="draft-order">
            <I name="orders" /><div className="grow"><b>{orderLabel(order)}</b><small>{stageTag({ stage: order.stage, stage_label: "" })}</small></div>
            <button className="ico" aria-label="إزالة الطلب" onClick={() => { setQuestion(""); setQuoted(null); setContext(null); }}><I name="x" size={18} /></button>
          </div>}
          {reply && <Quotation peer={peer} quote={reply} remove={() => order ? setQuoted(null) : change({ ...draft, reply: null })} />}
          {!order && product && <Product id="draft-product" card={product} open={openProduct} remove={() => change({ ...draft, product: null })} />}
          {!order && about && about.product.options.length > 0 && <div className="pills" data-testid="draft-options" role="group" aria-label={about.product.option_name || "الخيار"}>
            {about.product.options.map(o => <button key={o.id} data-testid={"ask-option-" + o.id} className="choice"
              aria-pressed={product?.option_id === o.id} onClick={() => attach(about, product?.option_id === o.id ? null : o.id)}>
              {arDigits(o.value)}{o.available ? "" : " · نفد"}
            </button>)}
          </div>}
        </div>
        <div className="ncm-input">
          {!order && <button data-testid="chat-attach" className="ico ncm-add" aria-label="إرفاق منتج" onClick={() => setPicked(true)} disabled={!draftReady}><I name="plus" /></button>}
          <div className="ncm-field"><textarea ref={field} id="ncm-draft" dir="auto" rows={1} enterKeyHint="send" maxLength={MAX_BODY + 200}
            autoComplete="off" disabled={!draftReady} placeholder="اكتب رسالتك…" aria-label={`رسالة إلى ${peer}`} data-testid="chat-field"
            value={body} onChange={e => writing(e.currentTarget.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(hover: hover) and (pointer: fine)").matches) { e.preventDefault(); send(); } }} /></div>
          <button className="ncm-send" data-testid="chat-send" aria-label={guest ? "الدخول ثم الإرسال" : "إرسال"} onMouseDown={e => e.preventDefault()} onClick={send} disabled={!canSend}>
            <I name="send" size={21} />
          </button>
        </div>
        {notify && <small className="ncm-note" data-testid="chat-notice">{notify}</small>}
        {left < 100 && <small role="status" className="ncm-note">{left < 0 ? `أطول من المسموح بـ ${arDigits(String(-left))} حرفاً` : `بقي ${arDigits(String(left))} حرفاً`}</small>}
      </section>
    </div>}
    {phase === "ready" && thread.room?.can_send === false && <div id="foot" data-testid="chat-closed">هذه المحادثة للقراءة فقط الآن.</div>}
    {picked && <Picker store={store} close={() => setPicked(false)} select={(entry, id) => {
      attach(entry, id); setPicked(false);
    }} />}
  </div>;
}
