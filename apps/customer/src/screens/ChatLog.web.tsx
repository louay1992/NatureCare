import { visibleImage } from "../v3/imageLoading";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CAN_RETRY, hourLabel, priceWords, quoteOf, refusalWords, rowsOf, type ChatProduct, type ChatQuote } from "@naturecare/ui/src/chat/thread";
import { nameParts } from "../catalog";
import { arDigits, money } from "../format";
import { I } from "../v3/I";
import type { ChatProps } from "./ChatScreen";
import { ChatArt } from "./OrderArt";

const motion = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
const replyMark = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l6 6-6 6m6-6h-8C6 11 4 14 3 19" /></svg>;
const readMark = <svg width="18" height="15" viewBox="0 0 22 15" fill="none" stroke="currentColor"
  strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 8l4 4 9-10M9 10l2 2 9-10" /></svg>;

export function Product({ card, open, remove, id }: { card: ChatProduct; open: ChatProps["openProduct"]; remove?: () => void; id: string }) {
  const name = nameParts(card.name);
  const price = priceWords(card, money);
  const detail = [card.option, name.size].filter(Boolean).join(" · ");
  return <div className="ncm-attach" data-testid={id}>
    <button className="ncm-open" disabled={card.now?.state === "hidden"} onClick={() => open(card.product_id, card.option_id ?? undefined)}>
      <img ref={visibleImage} loading="lazy" decoding="async" width={49} height={56} alt="" src={card.image || "/v3/logo0.webp"} onError={e => { if (!e.currentTarget.src.endsWith("/v3/logo0.webp")) e.currentTarget.src = "/v3/logo0.webp"; }} />
      <span className="grow">
        <b>{arDigits(name.short)}</b>
        {!!detail && <small><bdi>{arDigits(detail)}</bdi></small>}
        {price.now ? <small>وقت السؤال {price.then} · الآن {price.now}</small> : <strong className="price">{price.then}</strong>}
        {price.note && <small>{price.note}</small>}
      </span>
    </button>
    {remove && <button className="ico" data-testid={id + "-remove"} aria-label="إزالة المنتج المرفق" onClick={remove}><I name="x" size={18} /></button>}
  </div>;
}

export function Quotation({ quote, peer, remove }: { quote: ChatQuote; peer: string; remove?: () => void }) {
  const jump = () => {
    const target = document.getElementById("ncm-line-" + quote.id);
    target?.scrollIntoView({ block: "center", behavior: motion() });
    target?.focus({ preventScroll: true });
  };
  return <div className="ncm-quote" data-testid={remove ? "draft-reply" : "quote-" + quote.id}>
    <button className="ncm-jump" onClick={jump}><span><b>{quote.mine ? "أنت" : peer}</b>
      <span>{quote.body || quote.product || "منتج"}</span></span></button>
    {remove && <button className="ico" aria-label="إلغاء الرد" onClick={remove} data-testid="draft-reply-remove"><I name="x" size={18} /></button>}
  </div>;
}

export function ChatLog({ chat, peer, openProduct, reply, prompts }: Pick<ChatProps, "chat" | "openProduct"> & {
  peer: string; reply: (quote: ChatQuote) => void; prompts: React.ReactNode;
}) {
  const { thread, seen } = chat;
  const [opened] = useState(() => ({
    from: thread.messages.find(m => !m.mine && m.seq > (thread.room?.my_read ?? 0))?.seq ?? null,
    seq: thread.messages.at(-1)?.seq ?? 0, keys: new Set(thread.waiting.map(w => w.key)),
  }));
  const [now, setNow] = useState(Date.now);
  const rows = useMemo(() => rowsOf(thread, { now, newFrom: opened.from }), [thread, now, opened.from]);
  const list = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const bottom = useRef(true);
  const told = useRef(0);
  const before = useRef<{ id: string; top: number } | null>(null);
  const [below, setBelow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const older = async () => {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    const id = "ncm-line-" + thread.messages[0]?.id, row = document.getElementById(id);
    if (row) before.current = { id, top: row.getBoundingClientRect().top };
    try { await chat.older(); } catch { setFailed(true); before.current = null; }
    finally { setLoading(false); }
  };
  // Only a visible incoming message in a foreground tab may advance the read cursor.
  const look = useCallback(() => {
    const el = list.current;
    if (!el) return;
    bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 54;
    setBelow(!bottom.current);
    if (document.visibilityState !== "visible" || !document.hasFocus()) return;
    const rect = el.getBoundingClientRect();
    const unread = Math.max(told.current, thread.room?.my_read ?? 0);
    for (let i = thread.messages.length - 1; i >= 0; i--) {
      const m = thread.messages[i];
      if (m.seq <= unread) break;
      if (m.mine) continue;
      const bubble = document.getElementById("ncm-line-" + m.id)?.getBoundingClientRect();
      if (bubble && bubble.top < rect.bottom && bubble.bottom > rect.top) {
        told.current = m.seq;
        seen(m.seq);
        break;
      }
    }
  }, [seen, thread]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const end = rows.at(-1);
    if (before.current) {
      const spot = document.getElementById(before.current.id);
      if (spot) el.scrollTop += spot.getBoundingClientRect().top - before.current.top;
      before.current = null;
    } else if (last.current === null && opened.from !== null) {
      const mark = el.querySelector('[data-testid="chat-new-line"]');
      mark?.scrollIntoView({ block: "start" });
    } else if (bottom.current || (end && last.current !== end.key && (end.kind === "waiting" || (end.kind === "message" && end.message.mine)))) {
      el.scrollTop = el.scrollHeight;
    }
    last.current = end?.key ?? "";
    look();
  }, [rows, opened.from, look]);
  useEffect(() => {
    const el = list.current!;
    const watch = new ResizeObserver(() => { if (bottom.current) el.scrollTop = el.scrollHeight; look(); });
    watch.observe(el);
    const again = () => { setNow(Date.now()); look(); };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => { watch.disconnect(); window.removeEventListener("focus", again); document.removeEventListener("visibilitychange", again); };
  }, [look]);
  return <div className="ncm-body">
    <div id="ncm-list" ref={list} data-testid="chat-thread" tabIndex={0} aria-label={`المحادثة مع ${peer}`} onScroll={look}>
      {thread.more && <button data-testid="chat-older" className="ord-demo" onClick={() => void older()} disabled={loading}>
        {loading ? "نفتح الرسائل…" : failed ? "تعذّر فتح الرسائل الأقدم، أعد المحاولة" : "الرسائل الأقدم"}
      </button>}
      {!rows.length && <><div className="ncm-date">اليوم</div><div id="ncm-greeting">
        <div className="ncm-intro" data-testid="chat-hello"><ChatArt /><h2>أهلاً بك في {peer}</h2><p>شو حابب تعرف؟</p></div>
      </div></>}
      <div className="ncm-log" role="log" aria-live="polite" aria-relevant="additions">{rows.map(row => {
        if (row.kind === "day") return <div key={row.key} className="ncm-date">{arDigits(row.label)}</div>;
        if (row.kind === "new") return <div key={row.key} data-testid="chat-new-line" className="ncm-date">رسائل جديدة</div>;
        const m = row.kind === "message" ? row.message : null, w = row.kind === "waiting" ? row.waiting : null;
        const line = m || w!, mine = m?.mine ?? true, fresh = m ? m.seq > opened.seq : !opened.keys.has(w!.key);
        const status = row.kind === "message" ? row.status : null;
        const answer = m && thread.room?.can_send !== false ? () => reply(quoteOf(m)) : undefined;
        const TextAction = answer ? "button" : "div";
        return <div key={row.key} id={m ? "ncm-line-" + m.id : undefined} tabIndex={-1}
          data-testid={m ? "message-" + m.seq : "waiting-" + w!.key}
          className={`ncm-letter ${mine ? "ncm-own" : "ncm-store"}${fresh ? " ncm-fresh" : ""}`}>
          <div className="ncm-cloud">
            {line.reply && <Quotation quote={line.reply} peer={peer} />}
            {line.product && <Product card={line.product} open={openProduct} id={"card-of-" + (m?.id ?? row.key)} />}
            <TextAction className="ncm-text" onClick={answer}
              aria-label={answer ? [mine ? "أنت" : peer, line.body || line.product?.name, arDigits(hourLabel(line.at)), status === "read" ? "تمت القراءة" : status === "sent" ? "تم الإرسال" : "", "اضغط للرد"].filter(Boolean).join("، ") : undefined}>
              {line.body && <span className="ncm-copy" dir="auto">{line.body}</span>}
              <span className="ncm-stamp"><time>{arDigits(hourLabel(line.at))}</time>
                {status && <span className="ncm-check" data-testid={"state-" + m?.seq}>{status === "read" ? <>{readMark} تمت القراءة</> : <><I name="tick" size={15} /> تم الإرسال</>}</span>}
                {w?.state === "sending" && <span data-testid="chat-sending">جارٍ الإرسال</span>}
              </span>
            </TextAction>
            {w && w.state !== "sending" && <div role="alert">
              <small>{w.state === "unsure" ? "لم يصلنا تأكيد الإرسال." : refusalWords(w.code)}</small>
              {(w.state === "unsure" || CAN_RETRY.has(w.code || "")) && <button className="ncm-shortcut" data-testid={"retry-" + w.key} onClick={() => void chat.retry(w.key)}>أعد الإرسال</button>}
              <button className="ncm-shortcut" data-testid={"drop-" + w.key} onClick={() => chat.drop(w.key)}>{w.state === "unsure" ? "إخفاء" : "عدّل الرسالة"}</button>
            </div>}
          </div>
          {answer && <button className="ncm-reply" onClick={answer} data-testid={"reply-" + m!.seq} aria-label={`رد باقتباس على ${line.body || line.product?.name || "الرسالة"}`}>{replyMark}</button>}
        </div>;
      })}</div>
      <div id="ncm-options">{prompts}</div>
    </div>
    {below && <button className="ncm-last" aria-label="الانتقال إلى آخر رسالة" data-testid="chat-below"
      onClick={() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: motion() })}><I name="down" size={21} /></button>}
  </div>;
}
