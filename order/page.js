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
      resolved: "تم حل الاعتراض",
      dispute: "اعتراض " + objection,
      pending: v.review
        ? "بانتظار مراجعة الإدارة"
        : v.decision_at
          ? "تأكيد هاتفي موثّق من الإدارة"
          : v.first_opened
            ? "فُتحت الصفحة · التأكيد اختياري"
            : "لم تُفتح الصفحة · التأكيد اختياري",
    }[v.approval];
    by("visits").textContent = v.first_opened
      ? "أول فتح " +
        stamp(v.first_opened) +
        (v.last_opened && v.last_opened !== v.first_opened
          ? " · آخر فتح " + stamp(v.last_opened)
          : "")
      : "";
    by("responded").textContent = v.resolved_at || v.decision_at
      ? (v.approval === "resolved" ? "وقت الحل " : v.approval === "pending" ? "وقت التوثيق " : "وقت الردّ ") +
        stamp(v.resolved_at || v.decision_at)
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
    resolved: "تم حل اعتراضك. لا يلزم تأكيد آخر.",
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
  let editingDelivery = false;
  const readiness = {
    now: "جاهز الآن",
    hour: "بعد ساعة",
    schedule: "تحديد موعد",
    call: "أريد اتصالاً من الكابتن",
    waiting: "بانتظارك",
    later: "أحتاج وقتاً إضافياً",
  };
  const labels = {
    ack: "متابعة الكابتن",
    registered: "سُجّل الطلب",
    opened: "فُتحت الصفحة",
    confirmed: "أُكّد الطلب",
    dispute: "اعتراض",
    resolved: "تم حل الاعتراض",
    unknown: "الطلب لا يخص المستلم",
    recipient: "تصحيح رقم المستلم",
    price: "تعديل الفاتورة",
    offered: "عُرض على كابتن",
    accepted: "قبل الكابتن",
    whatsapp_draft: "جهّز الكابتن رسالة",
    seller_whatsapp_draft: "جهّزت المسوّقة رسالة",
    departed: "انطلق الكابتن",
    located: "مُشاركة الموقع",
    unlocated: "إيقاف مشاركة الموقع",
    nearby: "تقدير الوصول",
    verified: "تحقّق الاستلام",
    upgrade: "ترقية إلى Express",
    door: "وصل الكابتن",
    rating: "سُجّل التسليم",
    receipt_correct: "تأكيد الاستلام",
    receipt_missing: "بلاغ عدم استلام",
    receipt_different: "اختلاف في الدفع",
  };
  function delivery(v) {
    const root = by("delivery");
    root.replaceChildren();
    editingDelivery = false;
    const add = (parent, tag, text = "", style = "") => {
      const el = document.createElement(tag);
      el.className = style;
      el.textContent = text;
      parent.append(el);
      return el;
    };
    const button = (parent, text, onClick, style = "secondary") => {
      const el = add(parent, "button", text, style);
      el.type = "button";
      el.onclick = onClick;
      return el;
    };
    const input = (parent, label, type = "text", max = 100) => {
      const el = add(add(parent, "label", label), "input");
      el.type = type;
      el.maxLength = max;
      return el;
    };
    const money = (n) => Number(n).toLocaleString("ar-SY") + " ل.س";
    const block = (title) => {
      const el = add(root, "section", "", "care");
      add(el, "h2", title);
      return el;
    };
    const send = (a, d) => call(a, null, d);
    if (watching) {
      const box = block("سجلّ المتابعة");
      for (const row of v.timeline || []) {
        const event =
          labels[row.event] ||
          readiness[row.event.replace(/^ready_/, "")] ||
          (row.event.startsWith("auto_") ? "محاولة إرسال آلي" : "");
        if (event) add(box, "p", event + " · " + stamp(row.at));
      }
      return;
    }
    if (v.phase === "completed") {
      const el = block("فاتورة الطلب رقم " + v.number);
      add(el, "strong", "الإجمالي شامل التوصيل " + money(v.amount));
      if (v.paid) add(el, "p", "مدفوع مسبقاً. لا تدفع للكابتن.");
      if (v.company_link_only) {
        add(
          el,
          "p",
          "للتأكيد أو الاعتراض، افتح رابطك المرسل مباشرةً من الشركة.",
        );
        return;
      }
      if (v.receipt) {
        add(
          el,
          "p",
          v.receipt === "correct"
            ? "شكراً لتأكيد الاستلام"
            : "استلمنا بلاغك لمراجعته مع الإدارة.",
        );
        return;
      }
      const answer = (choice, amount) =>
        send("receipt", { choice, amount, shown: v.amount });
      button(el, "استلمت ودفعت المبلغ الصحيح", () => answer("correct"), "");
      const other = add(el, "details");
      add(other, "summary", "دفعت مبلغاً مختلفاً");
      const actual = input(other, "إجمالي ما دفعته فعلياً بالليرة السورية");
      actual.inputMode = "decimal";
      button(other, "إبلاغ الإدارة", () => {
        const n = actual.value
          .trim()
          .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
          .replace("٫", ".");
        if (!/^\d{1,10}(\.\d{1,2})?$/.test(n) || Number(n) === v.amount) {
          actual.setCustomValidity("أدخل مبلغاً مختلفاً وصحيحاً");
          actual.reportValidity();
          return;
        }
        answer("different", Number(n));
      });
      const missing = add(el, "details");
      add(missing, "summary", "لم أستلم الطلب");
      button(
        missing,
        "تأكيد بلاغ عدم الاستلام",
        () => answer("missing"),
        "danger",
      );
      return;
    }
    if (["cancelled", "returned", "review"].includes(v.phase)) return;
    if (v.needs_code && v.status === "in_delivery") {
      const box = block("رمز الاستلام");
      if (v.pin) add(box, "strong", v.pin, "receipt-code");
      add(
        box,
        "p",
        v.pin
          ? "أعطِ الرمز للكابتن بعد مطابقة المنتجات والمبلغ فقط."
          : v.door
            ? "افتح الرابط المرسل مباشرةً من الشركة. إذا انتهت صلاحية الرمز تواصل مع الإدارة."
            : "ستصلك رسالة من الشركة عند وصول الكابتن.",
      );
    }
    if (v.approval !== "confirmed") return;
    const box = block(
      v.eta && !v.door
        ? "الوصول المتوقع " + stamp(v.eta)
        : "متى يناسبك الاستلام؟",
    );
    add(
      box,
      "p",
      v.ready
        ? "اختيارك · " +
            readiness[v.ready] +
            (v.ready_at ? " · " + stamp(v.ready_at) : "")
        : "جاهزيتك تساعد الكابتن على ترتيب طريقه مجاناً.",
    );
    if (v.ready_seen)
      add(
        box,
        "strong",
        v.ready === "call"
          ? "سجّل الكابتن محاولة الاتصال"
          : "وافق الكابتن على الموعد",
      );
    const list = add(box, "div", "", "choices");
    const choose = (choice, at) => send("readiness", { choice, at });
    for (const choice of v.eta
      ? ["waiting", "later", "call"]
      : ["now", "hour", "call"]) {
      const b = button(
        list,
        readiness[choice],
        () => choose(choice),
        v.ready === choice ? "" : "secondary",
      );
      b.setAttribute("aria-pressed", String(v.ready === choice));
      if (
        choice === "hour" &&
        v.due &&
        Date.parse(v.due) < Date.now() + 3600000
      )
        b.hidden = true;
    }
    const schedule = add(box, "details");
    add(schedule, "summary", "طلب موعد محدد");
    const when = input(schedule, "الموعد بتوقيت دمشق", "datetime-local");
    when.required = true;
    add(
      schedule,
      "small",
      "خلال أسبوع وضمن مهلة Express. ينتظر الموعد موافقة الكابتن.",
    );
    button(schedule, "مشاركة الموعد", () => {
      const at = when.value + "+03:00",
        time = Date.parse(at);
      when.setCustomValidity(
        !Number.isFinite(time) ||
          time < Date.now() ||
          time > Date.now() + 604800000 ||
          time > Date.parse(v.due)
          ? "اختر موعداً ضمن المهلة"
          : "",
      );
      if (when.reportValidity()) choose("schedule", at);
    });
    const loc = add(box, "details");
    add(
      loc,
      "summary",
      v.located
        ? "تمت مشاركة الموقع · تعديل أو إيقاف"
        : "تحديد موقع الاستلام اختياري",
    );
    add(
      loc,
      "p",
      "يرى الكابتن المكلّف فقط النقطة والوصف حتى انتهاء الطلب. لا تتغيّر أجورك أو منطقتك.",
    );
    if (v.located)
      button(loc, "إيقاف المشاركة", () => send("location", { clear: true }));
    const status = add(loc, "small", "");
    status.setAttribute("role", "status");
    let point = null;
    const select = (lat, lng) => {
      point = { lat, lng };
      status.textContent =
        "نقطة الاستلام · " + lat.toFixed(5) + "، " + lng.toFixed(5);
    };
    if (navigator.geolocation)
      button(loc, "استخدام موقعي الحالي", () => {
        editingDelivery = true;
        status.textContent = "جارٍ تحديد موقعك…";
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            select(coords.latitude, coords.longitude);
            if (map) showMap();
          },
          () => (status.textContent = "تعذّر الوصول للموقع. اختر النقطة يدوياً."),
          { enableHighAccuracy: true, timeout: 12000 },
        );
      });
    let map;
    function showMap() {
      if (map) map.remove();
      map = add(loc, "div");
      loc.insertBefore(map, landmark.parentNode);
      pickPoint(map, point || { lat: 33.5138, lng: 36.2765 }, select);
    }
    button(loc, "فتح خريطة OpenStreetMap لاختيار نقطة", () => {
      editingDelivery = true;
      showMap();
    });
    const landmark = input(loc, "علامة مميزة"),
      building = input(loc, "البناء", "text", 40),
      floor = input(loc, "الطابق", "text", 20);
    button(
      loc,
      "مشاركة النقطة مع الكابتن",
      () => {
        if (!point) {
          status.textContent = "حدّد موقعك أو اختر نقطة على الخريطة أولاً.";
          return;
        }
        send("location", {
          ...point,
          consent: true,
          landmark: landmark.value,
          building: building.value,
          floor: floor.value,
        });
      },
      "",
    );
    if (v.upgrade && !v.prepaid && !v.paid) {
      const q = v.upgrade,
        fast = block("توصيل Express اليوم");
      for (const [name, value] of [
        ["العادي", q.before],
        ["السريع", q.total],
      ]) {
        const row = add(fast, "div", "", "fare");
        add(row, "span", name);
        add(row, "bdi", money(value));
      }
      add(fast, "strong", "الزيادة عليك " + money(q.total - q.before));
      add(
        fast,
        "p",
        "خلال " +
          (q.minutes === 120
            ? "ساعتين"
            : q.minutes === 180
              ? "ثلاث ساعات"
              : q.minutes + " دقيقة") +
          " من طلب الترقية، بشرط قبول الكابتن وتعاونك بالاستلام. يبقى طلبك عادياً إن لم تطلب الترقية.",
      );
      const accept = add(fast, "details");
      add(accept, "summary", "مراجعة الترقية");
      add(
        accept,
        "p",
        "أؤكّد المنتجات والكميات الظاهرة وإجمالي الفاتورة الجديد شامل التوصيل.",
      );
      button(
        accept,
        "أوافق على " + money(q.total) + " وأطلب Express",
        () => send("upgrade", { quote: q, confirm: true }),
        "",
      );
    }
  }

  // Web Mercator tiles are requested only after an explicit map action. No order token or address is passed.
  function pickPoint(root, center, select) {
    const map = document.createElement("div");
    map.className = "tilemap";
    map.dir = "ltr";
    map.tabIndex = 0;
    map.setAttribute(
      "aria-label",
      "اضغط لتحديد النقطة أو حرّك المركز بالأسهم ثم اضغط إدخال",
    );
    let zoom = 14,
      lat = center.lat,
      lng = center.lng,
      chosen = false;
    const move = (dx, dy, pick) => {
      const size = 256 * 2 ** zoom;
      const x = ((lng + 180) * size) / 360 + dx,
        y =
          ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * size) /
            2 +
          dy;
      lng = Math.max(-179.99, Math.min(179.99, (x / size) * 360 - 180));
      lat = Math.max(
        -85,
        Math.min(
          85,
          (180 / Math.PI) *
            Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))),
        ),
      );
      if (pick) {
        chosen = true;
        select(lat, lng);
      }
      map.replaceChildren();
      for (
        let i = Math.floor((x - map.clientWidth / 2) / 256);
        i <= (x + map.clientWidth / 2) / 256;
        i++
      )
        for (
          let j = Math.floor((y - map.clientHeight / 2) / 256);
          j <= (y + map.clientHeight / 2) / 256;
          j++
        ) {
          const tile = new Image();
          tile.alt = "";
          tile.draggable = false;
          tile.referrerPolicy = "origin";
          tile.src =
            "https://tile.openstreetmap.org/" +
            zoom +
            "/" +
            i +
            "/" +
            j +
            ".png";
          tile.style.left = i * 256 - x + map.clientWidth / 2 + "px";
          tile.style.top = j * 256 - y + map.clientHeight / 2 + "px";
          map.append(tile);
        }
      map.classList.toggle("chosen", chosen);
    };
    root.append(map);
    map.onclick = (e) => {
      const b = map.getBoundingClientRect();
      move(
        e.clientX - b.left - b.width / 2,
        e.clientY - b.top - b.height / 2,
        true,
      );
    };
    map.onkeydown = (e) => {
      const offset = {
        ArrowUp: [0, -60],
        ArrowDown: [0, 60],
        ArrowLeft: [-60, 0],
        ArrowRight: [60, 0],
        Enter: [0, 0],
      }[e.key];
      if (offset) {
        e.preventDefault();
        move(...offset, true);
      }
    };
    const credit = document.createElement("a");
    credit.href = "https://www.openstreetmap.org/copyright";
    credit.rel = "noreferrer";
    credit.target = "_blank";
    credit.textContent = "© مساهمو OpenStreetMap";
    root.append(credit);
    const tools = document.createElement("div");
    tools.className = "choices";
    root.append(tools);
    for (const [text, change] of [
      ["تكبير", 1],
      ["تصغير", -1],
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "secondary";
      b.textContent = text;
      b.onclick = () => {
        zoom = Math.min(19, Math.max(5, zoom + change));
        move(0, 0, false);
      };
      tools.append(b);
    }
    move(0, 0, false);
  }
  by("delivery").oninput = (e) => {
    e.target.setCustomValidity("");
    editingDelivery = true;
  };
  const editing = () =>
    review?.editing() ||
    editingDelivery ||
    by("delivery").querySelector("details[open]");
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
    delivery(v);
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
        action !== "read" ||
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
      if (!editing()) call();
    }
  });
  setInterval(() => {
    if (
      !document.hidden &&
      !editing() &&
      data &&
      !["cancelled", "completed", "returned"].includes(data.phase)
    )
      call();
  }, 15000);
  call();
})();
