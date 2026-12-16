(() => {
  const by = (id) => document.getElementById(id);
  const watching = location.hash.startsWith("#watch/");
  const token = location.hash.slice(watching ? 7 : 1);
  const stamp = (t) =>
    new Date(t).toLocaleString("ar-SY", {
      timeZone: "Asia/Damascus",
      dateStyle: "short",
      timeStyle: "short",
    });
  let marked = false,
    expiry;
  // A link preview, a hidden tab or a staff view must not mark the customer page as opened.
  function recordVisible() {
    if (
      watching ||
      marked ||
      !data ||
      document.visibilityState !== "visible" ||
      document.prerendering ||
      by("summary").hidden
    )
      return;
    const config = globalThis.DELIVERY_CONFIG;
    marked = true;
    fetch(config.supabaseUrl + "/rest/v1/rpc/express_track", {
      method: "POST",
      cache: "no-store",
      headers: {
        apikey: config.supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_token: token,
        p_action: "opened",
        p_revision: data.revision,
      }),
      signal: AbortSignal.timeout(10000),
    })
      .then((r) => {
        if (!r.ok) marked = false;
      })
      .catch(() => {
        marked = false;
      });
  }
  function displayWatch(v) {
    document.title = "متابعة الطلب · NatureCare";
    document.querySelector("footer").textContent =
      "متابعة خاصة لمدة ٣٠ دقيقة · لا تشارك رابط المتابعة";
    by("time").textContent = "";
    by("decision").textContent = "";
    by("rating").hidden = true;
    by("watch").hidden = false;
    by("watch").dataset.decision = v.approval;
    const objection =
      {
        items: "على المنتجات أو الكميات",
        price: "على المبلغ",
        both: "على المنتجات والمبلغ",
      }[v.issue] || "على الطلب";
    by("response").textContent = {
      confirmed: "أكّد الزبون المنتجات والكميات والمبلغ",
      unknown: "أفاد المستلم بأن الطلب لا يخصّه",
      dispute: "اعتراض " + objection,
      pending: v.review
        ? "بانتظار مراجعة الإدارة"
        : v.decision_at
          ? "تأكيد هاتفي موثّق من الإدارة"
          : v.first_opened
            ? "فُتحت الصفحة · بانتظار ردّ الزبون"
            : "بانتظار التأكيد · لم يُسجَّل فتح الصفحة",
    }[v.approval];
    by("visits").textContent = v.first_opened
      ? "أول فتح " +
        stamp(v.first_opened) +
        (v.last_opened && v.last_opened !== v.first_opened
          ? " · آخر فتح " + stamp(v.last_opened)
          : "")
      : "";
    by("responded").textContent = v.decision_at
      ? (v.approval === "pending" ? "وقت التوثيق " : "وقت الردّ ") +
        stamp(v.decision_at)
      : "";
    clearTimeout(expiry);
    expiry = setTimeout(
      () => {
        by("summary").hidden = true;
        by("message").textContent =
          "انتهت جلسة المتابعة. افتحها من تفاصيل الطلب.";
      },
      Math.max(0, Date.parse(v.until_at) - Date.now()),
    );
  }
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
    confirmed: "أكّدت المنتجات والكميات والمبلغ الإجمالي. شكراً لك.",
    dispute: "أوقفنا تنفيذ الطلب حتى مراجعة الاعتراض.",
    unknown: "سجّلنا أن الطلب لا يخصّك. أوقفنا التنفيذ.",
    pending: "",
  };
  let data,
    review,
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
    if (["dispute", "unknown"].includes(v.approval) && !done) {
      by("state").textContent = "الطلب موقوف للمراجعة";
      by("time").textContent = "";
    }
    review = globalThis.mountOrderReview(by("review"), v, (action, details) =>
      call(action, null, details),
    );
    if (watching) {
      displayWatch(v);
      return;
    }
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
  }
  async function call(action = "read", rating, details) {
    if (busy || (watching && action !== "read")) return;
    if (!/^[a-f0-9-]{36}$/i.test(token)) {
      by("message").textContent = "افتح الرابط الكامل الوارد في رسالة طلبك.";
      by("reload").hidden = true;
      return;
    }
    busy = true;
    if (!watching || !data) by("message").textContent = "جارٍ التحقق…";
    const config = globalThis.DELIVERY_CONFIG;
    const locked = document.querySelectorAll(
      "button:enabled,input:enabled,textarea:enabled,select:enabled",
    );
    locked.forEach((b) => (b.disabled = true));
    try {
      const r = await fetch(
        config.supabaseUrl +
          (watching
            ? "/rest/v1/rpc/express_watch"
            : "/rest/v1/rpc/express_track"),
        {
          method: "POST",
          cache: "no-store",
          headers: {
            apikey: config.supabaseAnonKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            watching
              ? { p_ticket: token }
              : {
                  p_token: token,
                  p_action: action,
                  p_revision: data?.revision ?? null,
                  p_rating: rating ?? null,
                  p_review: details ?? null,
                },
          ),
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!r.ok) throw Error();
      const next = await r.json();
      if (watching && next.readonly !== true) throw Error();
      if (
        !watching ||
        by("summary").hidden ||
        JSON.stringify(data) !== JSON.stringify(next)
      )
        render(next);
      data = next;
      if (!watching) requestAnimationFrame(recordVisible);
      if (action !== "read") by("decision").focus();
      by("message").textContent = "";
    } catch {
      if (action === "read") by("summary").hidden = true;
      by("message").textContent = watching
        ? "تعذّرت المتابعة. تحقّق من الاتصال أو افتحها مجدداً من تفاصيل الطلب."
        : action !== "read"
          ? "لم نتمكّن من تأكيد استلام ردّك. حدّث الطلب للتحقق من حالته قبل إعادة المحاولة."
          : "تعذّر التحقق من طلبك. حدّث الصفحة أو اطلب رابطاً جديداً من الشركة.";
    } finally {
      busy = false;
      locked.forEach((b) => (b.disabled = false));
    }
  }
  by("rating").onsubmit = (e) => {
    e.preventDefault();
    call("rate", Object.fromEntries(new FormData(e.target)));
  };
  by("reload").onclick = () => call();
  window.addEventListener("hashchange", () => location.reload());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      recordVisible();
      if (!review?.editing()) call();
    }
  });
  setInterval(
    () => {
      if (
        !document.hidden &&
        !review?.editing() &&
        data &&
        !["cancelled", "completed", "returned"].includes(data.phase)
      )
        call();
    },
    watching ? 12000 : 60000,
  );
  call();
})();
