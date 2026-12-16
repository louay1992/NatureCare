(() => {
  const by = (id) => document.getElementById(id);
  const token = location.hash.slice(1);
  const phases = {
    offered: "بانتظار قبول الكابتن",
    accepted: "قبل الكابتن طلبك السريع",
    moving: "طلبك في طريقه إليك",
    review: "تعذّر الاستعجال · بانتظار المراجعة",
    late: "ألغيت زيادة الاستعجال",
    completed: "تم التسليم",
    returned: "تم الإرجاع",
    cancelled: "ألغي الطلب",
  };
  const decisions = {
    confirmed: "أكّدت المبلغ، شكراً لك.",
    dispute: "سجّلنا اعتراضك على المبلغ للمراجعة.",
    unknown: "سجّلنا أن الطلب لا يخصّك. أوقفنا التنفيذ.",
    pending: "",
  };
  let data,
    pending,
    busy = false;
  for (const [key, title] of Object.entries({
    captain: "التوصيل",
    products: "المنتجات",
    seller: "خدمة المسوّقة",
  })) {
    const label = document.createElement("label"),
      select = document.createElement("select");
    label.textContent = title;
    select.name = key;
    select.required = true;
    select.add(new Option("اختر", ""));
    for (let i = 1; i <= 5; i++) select.add(new Option(i + " ★", String(i)));
    label.append(select);
    by("ratings").append(label);
  }
  function render(v) {
    const done = ["completed", "cancelled", "returned"].includes(v.phase);
    const amount = Number(v.amount).toLocaleString("ar-SY") + " ل.س";
    by("summary").hidden = false;
    by("number").textContent = "طلب رقم " + v.number;
    by("state").textContent =
      phases[v.phase] ||
      (v.status === "in_delivery" ? "طلبك في طريقه إليك" : "تم تسجيل طلبك");
    by("time").textContent =
      done || ["late", "review"].includes(v.phase)
        ? ""
        : v.due
          ? "Express · " +
            (v.phase === "offered" ? "عند القبول، " : "") +
            "التسليم بحلول " +
            new Date(v.due).toLocaleString("ar-SY", {
              timeZone: "Asia/Damascus",
              dateStyle: "short",
              timeStyle: "short",
            }) +
            " بتوقيت دمشق. يرجى التواجد للاستلام."
          : "التوصيل خلال " + v.hours + " ساعة من تسجيل الطلب";
    by("amount").textContent = amount;
    by("approve").textContent = "أؤكد الطلب بمبلغ " + amount;
    by("choices").hidden =
      done || v.phase === "review" || v.approval !== "pending";
    by("decision").textContent = decisions[v.approval] || "";
    by("rating").hidden = v.phase !== "completed" || v.rated;
    if (v.rated) by("decision").textContent = "شكراً لتقييمك";
    by("contacts").replaceChildren();
    for (const [phone, text] of [
      [v.captain, "الاتصال بكابتن التوصيل"],
      [v.support, "خدمة العملاء"],
    ]) {
      if (!/^[+0-9]{9,16}$/.test(phone)) continue;
      const a = document.createElement("a");
      a.href = "tel:" + phone;
      a.textContent = text;
      by("contacts").append(a);
    }
    pending = null;
    by("verify").hidden = true;
  }
  async function call(action = "read", rating) {
    if (busy) return;
    if (!/^[a-f0-9-]{36}$/i.test(token)) {
      by("message").textContent = "افتح الرابط الكامل الوارد في رسالة طلبك.";
      by("reload").hidden = true;
      return;
    }
    busy = true;
    by("message").textContent = "جارٍ التحقق…";
    const config = globalThis.DELIVERY_CONFIG;
    document.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try {
      const r = await fetch(config.supabaseUrl + "/rest/v1/rpc/express_track", {
        method: "POST",
        cache: "no-store",
        headers: {
          apikey: config.supabaseAnonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_token: token,
          p_action: action,
          p_revision: data?.revision ?? null,
          p_rating: rating ?? null,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw Error();
      const next = await r.json();
      render(next);
      data = next;
      by("message").textContent = "";
    } catch {
      by("summary").hidden = true;
      by("message").textContent =
        "تعذّر التحقق من طلبك. حدّث الصفحة أو اطلب رابطاً جديداً من الشركة.";
    } finally {
      busy = false;
      document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  }
  document.querySelectorAll("[data-choice]").forEach(
    (b) =>
      (b.onclick = () => {
        pending = b.dataset.choice;
        by("question").textContent = b.textContent + "؟";
        by("choices").hidden = true;
        by("verify").hidden = false;
        by("submit").focus();
      }),
  );
  by("submit").onclick = () => pending && call(pending);
  by("cancel").onclick = () => {
    render(data);
    by("approve").focus();
  };
  by("rating").onsubmit = (e) => {
    e.preventDefault();
    call("rate", Object.fromEntries(new FormData(e.target)));
  };
  by("reload").onclick = () => call();
  window.addEventListener("hashchange", () => location.reload());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !pending) call();
  });
  setInterval(() => {
    if (
      !document.hidden &&
      !pending &&
      data &&
      !["cancelled", "completed", "returned"].includes(data.phase)
    )
      call();
  }, 60000);
  call();
})();
