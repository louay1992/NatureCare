/* One revision of the customer-facing order. All order text enters the DOM via textContent. */
globalThis.mountOrderReview = function mountOrderReview(root, view, respond) {
  const format = (n) =>
    Number(n).toLocaleString("ar-EG", { maximumFractionDigits: 2 }) + " ل.س";
  const products = view.products || [];
  const active =
    !view.readonly && (view.approval === "pending" || view.can_reconfirm) &&
    !["review", "cancelled", "returned", "completed"].includes(view.phase);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const button = (cls, text) => {
    const node = el("button", cls, text);
    node.type = "button";
    return node;
  };
  const label = (title, input) => {
    const node = el("label", "review-label");
    node.append(el("span", "", title), input);
    return node;
  };
  const checkbox = (id, text) => {
    const field = el("input", "");
    field.type = "checkbox";
    field.id = id;
    const row = el("label", "review-check");
    row.append(field, el("span", "", text));
    return row;
  };
  const lines = el("ul", "review-lines");
  const panel = el("section", "order-review");
  panel.append(el("h2", "", "المنتجات والكميات"), lines);
  root.replaceChildren(panel);
  const magnifier = el("dialog", "review-photo");
  const close = button("secondary", "إغلاق الصورة");
  close.onclick = () => magnifier.close();
  const validImage = (value) => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && !u.username && !u.password
        ? u.href
        : null;
    } catch {
      return null;
    }
  };
  for (const product of products) {
    const row = el("li", "review-line");
    const original = validImage(product.image),
      thumbnail = validImage(product.thumb);
    const fallback = () => el("span", "review-placeholder", "الصورة غير متاحة");
    if (original || thumbnail) {
      const zoom = button("review-thumb", ""),
        img = el("img", "");
      zoom.setAttribute("aria-label", "تكبير صورة " + product.name);
      img.alt = product.name;
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.onerror = () => {
        if (original && img.src !== original) {
          img.src = original;
          return;
        }
        zoom.replaceWith(fallback());
      };
      zoom.append(img);
      img.src = thumbnail || original;
      zoom.onclick = () => {
        const photo = el("img", "");
        photo.alt = product.name;
        photo.referrerPolicy = "no-referrer";
        photo.onerror = () => {
          if (photo.src !== img.src) photo.src = img.src;
          else photo.replaceWith(fallback());
        };
        photo.src = original || thumbnail;
        magnifier.setAttribute("aria-label", product.name);
        magnifier.replaceChildren(photo, el("p", "", product.name), close);
        magnifier.showModal();
      };
      row.append(zoom);
    } else row.append(fallback());
    const detail = el("div", "review-product");
    detail.append(
      el("strong", "", product.name),
      el(
        "span",
        "",
        "الكمية " +
          Number(product.qty).toLocaleString("ar-EG") +
          (product.gift ? " · هدية" : ""),
      ),
    );
    row.append(detail);
    lines.append(row);
  }
  panel.append(magnifier);
  if (!products.length)
    panel.append(
      el(
        "p",
        "review-error",
        "لم نتمكّن من عرض المنتجات. حدّث الطلب قبل التأكيد.",
      ),
    );
  const amount = el("div", "review-price");
  amount.append(
    el(
      "span",
      "",
      view.paid || view.prepaid || !active
        ? "إجمالي الطلب"
        : "المطلوب عند الاستلام",
    ),
    el("strong", "", format(view.amount)),
    el("span", "", "شامل التوصيل"),
  );
  if (view.paid)
    amount.append(el("div", "", "تم الدفع مسبقاً. لا تدفع عند الاستلام."));
  else if (view.prepaid)
    amount.append(el("div", "", "بانتظار تثبيت الدفع المسبق."));
  const checkItems = checkbox(
    "products-confirmed",
    "أؤكّد أن المنتجات والكميات تطابق طلبي.",
  );
  // Optional, said before she is asked to tick anything: nothing waits on her answer.
  if (active)
    panel.append(
      el("p", "review-optional", "التأكيد اختياري: راجع المنتجات والمبلغ، وأكّدها إن طابقت طلبك، أو أخبرنا بأي اختلاف."),
      checkItems,
    );
  panel.append(amount);
  if (!active) {
    if (view.dispute) {
      const d = view.dispute;
      const receipt = el("div", "review-receipt");
      receipt.append(
        el(
          "strong",
          "",
          ["cancelled", "returned"].includes(view.phase)
            ? "تفاصيل اعتراضك"
            : "اعتراضك قيد المراجعة",
        ),
      );
      if (d.shown !== view.amount)
        receipt.append(el("p", "", "الإجمالي عند الاعتراض " + format(d.shown)));
      if (d.agreed != null)
        receipt.append(
          el("p", "", "المبلغ الذي ذكرته " + format(d.agreed)),
          el("p", "", difference(d.shown, d.agreed)),
        );
      for (const i of d.issues)
        receipt.append(el("p", "", i.name + " · " + reason(i.reason)));
      panel.append(receipt);
    }
    return { editing: () => magnifier.open };
  }
  const normal = el("div", "review-options");
  const checkAmount = checkbox(
    "amount-confirmed",
    "أؤكّد أن المبلغ المتفق عليه هو " + format(view.amount) + " شامل التوصيل.",
  );
  const approve = button("review-primary", "تأكيد المنتجات والمبلغ");
  approve.id = "approve";
  const dispute = button("secondary", "المبلغ مختلف عن المتفق عليه");
  dispute.dataset.choice = "dispute";
  const mismatch = button("secondary", "منتج أو كمية غير مطابقة");
  mismatch.dataset.choice = "products";
  const unknown = button("danger", "لم أطلب هذا الطلب");
  unknown.dataset.choice = "unknown";
  const selected = () =>
    checkItems.firstChild.checked &&
    checkAmount.firstChild.checked &&
    products.length > 0;
  const sync = () => {
    approve.disabled = !selected();
  };
  checkAmount.onchange = checkItems.onchange = sync;
  const reset = () => {
    checkItems.firstChild.checked = checkAmount.firstChild.checked = false;
    sync();
  };
  sync();
  approve.onclick = () => {
    if (selected())
      respond("confirmed", {
        shown: view.amount,
        products_confirmed: true,
        amount_confirmed: true,
      });
  };
  normal.append(checkAmount, approve);
  if (!view.can_reconfirm) normal.append(dispute, mismatch, unknown);
  const form = el("form", "review-form");
  const title = el("h2", "", "مراجعة الاعتراض");
  const agreed = el("input", "review-field");
  agreed.id = "agreed";
  agreed.type = "text";
  agreed.inputMode = "decimal";
  agreed.autocomplete = "off";
  agreed.dir = "ltr";
  agreed.maxLength = 20;
  agreed.placeholder = "مثلاً ٥٢٠٠";
  const preview = el("p", "review-difference");
  preview.id = "difference";
  preview.setAttribute("aria-live", "polite");
  const issueList = el("fieldset", "review-issues");
  issueList.append(el("legend", "", "أيّ منتج يختلف عن طلبك؟"));
  const fields = products.map((item) => {
    const select = el("select", "review-field");
    select.add(new Option("مطابق لطلبي", ""));
    for (const key of ["unrequested", "wrong", "quantity"])
      select.add(new Option(reason(key), key));
    issueList.append(label(item.name + " × " + item.qty, select));
    return select;
  });
  const note = el("textarea", "review-field");
  note.id = "review-note";
  note.rows = 2;
  note.maxLength = 240;
  note.placeholder = "اكتب ما اتفقت عليه مع المسوّقة";
  const error = el("div", "review-error");
  error.setAttribute("role", "alert");
  error.id = "review-error";
  const send = button("review-primary", "إرسال الاعتراض للمراجعة");
  send.type = "submit";
  send.id = "submit";
  const back = button("secondary", "عودة إلى الطلب");
  function reason(code) {
    return {
      unrequested: "لم أطلبه",
      wrong: "طلبت منتجاً مختلفاً",
      quantity: "الكمية مختلفة",
    }[code];
  }
  function difference(shown, stated) {
    const delta = Math.round(shown * 100) - Math.round(stated * 100);
    return delta === 0
      ? "المبلغ يطابق المعروض."
      : "المبلغ المعروض " +
          (delta > 0 ? "أعلى" : "أقل") +
          " من المتفق عليه بمقدار " +
          format(Math.abs(delta) / 100);
  }
  function parse() {
    const raw = agreed.value
      .trim()
      .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
      .replace(/٫/g, ".");
    if (!raw) return null;
    if (!/^(?:\d{1,10}|\d{1,3}(?:[,٬ ]\d{3}){1,3})(?:\.\d{1,2})?$/.test(raw))
      return NaN;
    const n = Number(raw.replace(/[,٬ ]/g, ""));
    return n < 1e10 ? n : NaN;
  }
  agreed.setAttribute("aria-describedby", "difference review-error");
  agreed.oninput = () => {
    const n = parse();
    error.textContent = "";
    preview.textContent =
      n === null
        ? ""
        : Number.isFinite(n)
          ? difference(view.amount, n)
          : "أدخل المبلغ بالأرقام فقط.";
  };
  const priceFields = el("div", "");
  priceFields.append(
    label("المبلغ المتفق عليه شامل التوصيل (ل.س)", agreed),
    preview,
  );
  const extra = checkbox("also-report", "");
  const more = extra.firstChild;
  const comment = label("وضّح الاختلاف (اختياري)", note);
  const help = el(
    "small",
    "",
    "سنوقف التنفيذ للمراجعة. لن يتغيّر السعر تلقائياً.",
  );
  let category = null;
  function showFields() {
    priceFields.hidden = category !== "price" && !more.checked;
    issueList.hidden = category !== "items" && !more.checked;
    error.textContent = "";
  }
  more.onchange = showFields;
  function open(type) {
    category = type;
    reset();
    normal.hidden = checkItems.hidden = true;
    form.hidden = false;
    more.checked = false;
    title.textContent =
      type === "unknown"
        ? "هل هذا الطلب لا يخصّك؟"
        : type === "price"
          ? "ما المبلغ المتفق عليه؟"
          : "ما الاختلاف في المنتجات؟";
    extra.lastChild.textContent =
      type === "price" ? "لديّ اعتراض على المنتجات أيضاً" : "المبلغ مختلف أيضاً";
    send.textContent =
      type === "unknown"
        ? "تأكيد أن الطلب لا يخصّني"
        : "إرسال الاعتراض للمراجعة";
    help.textContent =
      type === "unknown"
        ? "سنوقف التنفيذ والرسائل المتعلقة بهذا الطلب."
        : "سنوقف التنفيذ للمراجعة. لن يتغيّر السعر تلقائياً.";
    extra.hidden = comment.hidden = type === "unknown";
    form.replaceChildren(
      title,
      type === "items" ? issueList : priceFields,
      extra,
      type === "items" ? priceFields : issueList,
      comment,
      help,
      error,
      send,
      back,
    );
    showFields();
    (type === "price"
      ? agreed
      : type === "items"
        ? fields[0] || back
        : back
    ).focus();
  }
  dispute.onclick = () => open("price");
  mismatch.onclick = () => open("items");
  unknown.onclick = () => open("unknown");
  back.onclick = () => {
    form.hidden = true;
    normal.hidden = checkItems.hidden = false;
    (category === "price"
      ? dispute
      : category === "items"
        ? mismatch
        : unknown
    ).focus();
    category = null;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (category === "unknown") {
      respond("unknown");
      return;
    }
    const detail = { shown: view.amount, note: note.value.trim() };
    if (!priceFields.hidden) {
      const n = parse();
      if (
        n === null ||
        !Number.isFinite(n) ||
        Math.round(n * 100) === Math.round(view.amount * 100)
      ) {
        error.textContent =
          n === view.amount
            ? "المبلغ يطابق المعروض. راجع الرقم."
            : "أدخل المبلغ المتفق عليه بالليرة السورية.";
        agreed.focus();
        return;
      }
      detail.agreed = n;
    }
    if (!issueList.hidden) {
      detail.issues = fields.flatMap((f, i) =>
        f.value ? [{ line: products[i].line, reason: f.value }] : [],
      );
      if (!detail.issues.length) {
        error.textContent = "حدّد الاختلاف بجانب منتج واحد على الأقل.";
        fields[0]?.focus();
        return;
      }
    }
    respond("dispute", detail);
  };
  form.hidden = true;
  panel.append(normal, form);
  return {
    editing: () =>
      magnifier.open ||
      !!category ||
      checkItems.firstChild.checked ||
      checkAmount.firstChild.checked,
  };
};
