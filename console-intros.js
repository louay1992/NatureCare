import {longDateTime,fieldStamp} from './console-format.js';
import { working as atWork } from "./console-feedback.js";
const names = {
  marketer: "المسوّقة",
  supervisor: "المشرفة",
  captain: "كابتن التوصيل",
};
const slots = { base: "أساسية", season: "موسمية", trial: "تجربة ليوم واحد" };
const freq = {
  daily: "مرّة يوميًا",
  film: "مرّة لكل مقدّمة",
  always: "عند كل تشغيل جديد",
  install: "مرّة عند التثبيت",
};
const mb = (b) => (b / 1048576).toFixed(2) + " م.ب";
const esc = (t) =>
  String(t)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const opts = (map) =>
  Object.entries(map)
    .map(([v, n]) => `<option value="${v}">${n}</option>`)
    .join("");
const invalid = (message) => {
  throw new RangeError(message);
};
async function digest(blob) {
  const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
async function inspect(blob) {
  if (blob.size < 1024 || blob.size > 41943040)
    invalid("يلزم اختيار ملف بحجم لا يتجاوز 40 م.ب.");
  if ((await blob.slice(4, 8).text()) !== "ftyp")
    invalid("صيغة الملف غير صالحة. يلزم استخدام MP4 بصيغة H.264.");
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  try {
    await new Promise((ok, no) => {
      const id = setTimeout(no, 10000);
      v.onloadeddata = () => {
        clearTimeout(id);
        ok();
      };
      v.onerror = () => {
        clearTimeout(id);
        no();
      };
      v.src = url;
      v.load();
    }).catch(() =>
      invalid("تعذّر فك الفيديو. يلزم استخدام MP4 بصيغة H.264 وصوت AAC."),
    );
    if (
      !v.videoWidth ||
      !v.videoHeight ||
      !(v.duration >= 0.2 && v.duration <= 60)
    )
      invalid("مدّة الفيديو المقبولة من 0.2 إلى 60 ثانية.");
    return {
      duration: Math.round(v.duration * 1000),
      width: v.videoWidth,
      height: v.videoHeight,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
// Re-encode locally only where the browser supports MP4 with sound. Keep the original on failure.
async function lighter(blob, meta, signal) {
  const mimeType = "video/mp4;codecs=avc1.42E01F,mp4a.40.2";
  if (
    (blob.size * 8000) / meta.duration < 2700000 ||
    !window.MediaRecorder?.isTypeSupported(mimeType) ||
    !window.AudioContext
  )
    return blob;
  const url = URL.createObjectURL(blob),
    v = document.createElement("video"),
    canvas = document.createElement("canvas");
  const ratio = Math.min(
    1,
    1280 / Math.max(meta.width, meta.height),
    720 / Math.min(meta.width, meta.height),
  );
  canvas.width = Math.round((meta.width * ratio) / 2) * 2;
  canvas.height = Math.round((meta.height * ratio) / 2) * 2;
  const ctx = canvas.getContext("2d"),
    audio = new AudioContext(),
    stream = canvas.captureStream(30);
  let timer, timeout, rec;
  try {
    await audio.resume();
    if (audio.state !== "running") return blob;
    const audioOut = audio.createMediaStreamDestination();
    audio.createMediaElementSource(v).connect(audioOut);
    stream.addTrack(audioOut.stream.getAudioTracks()[0]);
    const chunks = [];
    rec = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2300000,
      audioBitsPerSecond: 128000,
    });
    v.playsInline = true;
    v.src = url;
    await new Promise((ok, no) => {
      timeout = setTimeout(no, meta.duration + 8000);
      signal.addEventListener("abort", no, { once: true });
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = ok;
      rec.onerror = no;
      v.onerror = no;
      v.onended = () => rec.stop();
      v.onplaying = () => {
        if (rec.state === "inactive") {
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          rec.start();
        }
      };
      timer = setInterval(
        () => ctx.drawImage(v, 0, 0, canvas.width, canvas.height),
        1000 / 30,
      );
      v.play().catch(no);
    });
    const result = new Blob(chunks, { type: "video/mp4" });
    if (
      result.size < blob.size &&
      Math.abs((await inspect(result)).duration - meta.duration) < 350
    )
      return result;
    return blob;
  } finally {
    if (rec?.state === "recording") rec.stop();
    clearInterval(timer);
    clearTimeout(timeout);
    v.pause();
    stream.getTracks().forEach((t) => t.stop());
    URL.revokeObjectURL(url);
    void audio.close();
  }
}

export function createIntroCenter({ client, confirm, verifyOwner }) {
  const root = document.createElement("section");
  root.className = "nc-intros";
  root.dir = "rtl";
  const bucket = client.storage.from("app-intros"),
    controller = new AbortController();
  let dead = false,
    working = false,
    data,
    selected = "",
    local = "",
    draft,
    reviewed = false,
    primary = "marketer";
  root.innerHTML = `<header><div><h2>مقدّمات التطبيقات</h2><p>تجهيز الفيلم ومعاينته، ثم تحديد أين ومتى يظهر.</p></div><button data-ic="refresh">تحديث</button></header>
 <p role="status" aria-live="polite"></p>
 <fieldset disabled>
 <div class="ic-grid">
 <article class="ic-player"><video controls playsinline preload="metadata" aria-label="معاينة المقدّمة"></video>
 <h3 id="ic-film">تفتّح الفجر</h3><span id="ic-info"></span>
 <div class="ic-tools"><button data-ic="sample">فيلم الفجر المعتمد</button><button data-ic="upload">اختيار MP4</button></div>
 <input hidden type="file" accept="video/mp4,.mp4">
 <div id="ic-draft" hidden><label>اسم المقدّمة<input maxlength="90" id="ic-title"></label><button data-ic="save">حفظ في المكتبة</button></div></article>
 <article><h3>إعدادات العرض</h3><div class="ic-tabs">${Object.entries(names)
   .map(([k, v]) => `<button data-ic="app" data-key="${k}">${v}</button>`)
   .join("")}</div>
 <div id="ic-current"></div>
 <div class="ic-fields"><label>نوع العرض<select id="ic-slot">${opts(slots)}</select></label>
 <label>التكرار<select id="ic-freq">${opts(freq)}</select></label></div>
 <div class="ic-fields" id="ic-dates" hidden><label>البداية بتوقيت دمشق<input type="datetime-local" id="ic-start"></label><label>النهاية بتوقيت دمشق<input type="datetime-local" id="ic-end"></label></div>
 <label id="ic-trial" hidden>موبايل حساب التجربة في التطبيق المحدّد<input id="ic-phone" inputmode="tel" autocomplete="off" dir="ltr"></label>
 <div class="ic-tools"><label><input id="ic-sound" type="checkbox" checked> تشغيل الصوت</label><label><input id="ic-skip" type="checkbox" checked> السماح بالتخطّي</label></div>
 <div id="ic-extra"></div>
 <p id="ic-hint"></p>
 <div class="ic-tools"><button class="ic-publish" data-ic="set">اعتماد العرض</button><button data-ic="clear">إزالة هذا العرض</button><button data-ic="undo">تراجع</button><button data-ic="off">بدون مقدّمة</button></div></article></div>
 <article><h3>مكتبة الأفلام</h3><div id="ic-library"></div></article>
 <article><h3>أداء المقدّمات</h3><p>مؤشّرات تراكمية للأجهزة المسجّلة التي أرسلت النتائج. لا تشمل التجارب.</p><div id="ic-stats"></div></article>
 </fieldset>`;
  const $ = (q) => root.querySelector(q),
    id = (k) => $("#ic-" + k),
    video = $("video");
  function note(t) {
    $("[role=status]").textContent = t;
  }
  function clean() {
    video.pause();
    video.removeAttribute("src");
    video.load();
    if (local) URL.revokeObjectURL(local);
    local = "";
    draft = null;
    selected = "";
    reviewed = false;
    id("draft").hidden = true;
  }
  function enabled() {
    $("[data-ic=set]").disabled = !selected || !reviewed;
    $("[data-ic=save]").disabled = !draft || !reviewed;
  }
  video.addEventListener("playing", () => {
    reviewed = true;
    enabled();
  });
  video.addEventListener("error", () => {
    reviewed = false;
    enabled();
    note("تعذّر تشغيل المعاينة. يمكن إعادة اختيار الفيلم أو التحقق من الاتصال.");
  });
  async function run(job, control) {
    if (working || dead) return;
    working = true;
    const free = atWork(control, "جارٍ التجهيز…");
    $("fieldset").disabled = true;
    note("جارٍ التجهيز…");
    try {
      await job();
    } catch (err) {
      note(
        err instanceof RangeError
          ? err.message
          : err?.message?.includes("intro_conflict")
            ? "تغيّرت الإعدادات. يلزم الضغط على تحديث ثم مراجعتها مجددًا."
            : err?.code === "P0002"
              ? "لم نجد حسابًا بهذا الرقم في التطبيق المحدّد."
              : "تعذّر إتمام الطلب. يلزم التحقق من الاتصال والصلاحية ثم إعادة المحاولة.",
      );
    } finally {
      free();
      working = false;
      $("fieldset").disabled = !data;
      enabled();
    }
  }
  async function authorize() {
    if (!(await verifyOwner()) || dead)
      invalid("لم يكتمل التحقّق من حساب المالك.");
  }
  async function requestIntros(action, input = {}) {
    await authorize();
    const r = await client.rpc("owner_intros", {
      p_action: action,
      p_input: { ...input, revision: data?.revision },
    });
    if (r.error) throw r.error;
    data = r.data;
  }
  const byHash = (h) => data.library.find((a) => a.digest === h);
  const slot = () => id("slot").value;
  const find = () =>
    data.slots.find((a) => a.app === primary && a.slot === slot());
  async function signed(h) {
    const r = await bucket.createSignedUrl(h + ".mp4", 3600);
    if (r.error) throw r.error;
    return r.data.signedUrl;
  }
  async function choose(h) {
    const asset = byHash(h);
    if (!asset) return;
    const url = await signed(h);
    if (dead) return;
    clean();
    selected = h;
    video.src = url;
    id("film").textContent = asset.title;
    id("info").textContent =
      mb(asset.bytes) + " · " + (asset.duration_ms / 1000).toFixed(1) + " ث";
    root
      .querySelectorAll("[data-ic=film]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.key === h)),
      );
    note("يلزم تشغيل المعاينة ومراجعة الصورة والصوت قبل الاعتماد.");
    enabled();
  }
  function settings() {
    const cfg = find(),
      trial = slot() === "trial";
    root
      .querySelectorAll("[data-ic=app]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.key === primary)),
      );
    id("current").innerHTML =
      data.slots
        .filter((s) => s.app === primary)
        .map(
          (s) =>
            `<p><b>${slots[s.slot]} · ${esc(byHash(s.digest)?.title)}</b> · ${freq[s.frequency]} ${s.starts_at ? "من " + longDateTime(s.starts_at) : ""} ${s.ends_at ? "حتى " + longDateTime(s.ends_at) : ""}</p>`,
        )
        .join("") || "<p>بدون مقدّمة</p>";
    id("dates").hidden = slot() !== "season";
    id("trial").hidden = !trial;
    id("freq").value =
      cfg?.frequency ?? (primary === "captain" ? "film" : "daily");
    id("freq").disabled = trial;
    id("sound").checked = cfg?.sound ?? true;
    id("skip").checked = cfg?.skippable ?? true;
    id("start").value = fieldStamp(cfg?.starts_at);
    id("end").value = fieldStamp(cfg?.ends_at);
    id("phone").value = "";
    id("extra").innerHTML = trial
      ? ""
      : `<p>تطبيق الإعداد نفسه أيضًا على</p><div class="ic-tools">${Object.keys(
          names,
        )
          .filter((k) => k !== primary)
          .map(
            (k) =>
              `<label><input type="checkbox" value="${k}"> ${names[k]}</label>`,
          )
          .join("")}</div>`;
    id("hint").textContent = trial
      ? "تظهر التجربة للحساب المحدّد فقط لمدة 24 ساعة."
      : slot() === "season"
        ? "تعود المقدّمة الأساسية تلقائيًا بعد انتهاء الفترة."
        : primary === "captain"
          ? "يحتفظ الكابتن بطريقة تحديث التطبيق الحالية."
          : "تبقى شاشة الزهرة لتحديث التطبيق حتى عند إيقاف المقدّمة.";
    $("[data-ic=clear]").hidden = !cfg;
    $("[data-ic=undo]").hidden = !data.undo?.includes(primary);
  }
  function draw() {
    settings();
    id("library").innerHTML =
      data.library
        .map(
          (a) =>
            `<button data-ic="film" data-key="${a.digest}" aria-pressed="${a.digest === selected}"><video playsinline muted preload="metadata" aria-hidden="true"></video><b>${esc(a.title)}</b><span>${mb(a.bytes)} · ${(a.duration_ms / 1000).toFixed(1)} ث</span><small>${longDateTime(a.uploaded_at)}</small></button>`,
        )
        .join("") ||
      "<p>يلزم حفظ فيلم الفجر أو رفع ملف MP4 حتى 40 م.ب و60 ثانية.</p>";
    for (const b of root.querySelectorAll("[data-ic=film]")) {
      const v = b.querySelector("video");
      v.onloadedmetadata = () => {
        v.currentTime = v.duration * 0.68;
      };
      void signed(b.dataset.key)
        .then((url) => {
          if (!dead && b.isConnected) v.src = url;
        })
        .catch(() => {});
    }
    id("stats").innerHTML = data.metrics.length
      ? `<table><thead><tr>${["التطبيق", "الفيلم", "الأجهزة", "التنزيلات", "النجاح", "حجم التنزيلات المكتملة", "اكتمل العرض", "تخطّي", "فشل التنزيل", "فشل التشغيل"].map((t) => "<th>" + t + "</th>").join("")}</tr></thead><tbody>${data.metrics
          .map((m) => {
            const a = byHash(m.digest),
              total = m.downloads + m.failures;
            return (
              "<tr>" +
              [
                names[m.app],
                a.title,
                m.devices,
                m.downloads,
                total ? Math.round((m.downloads * 100) / total) + "%" : "—",
                mb(a.bytes * m.downloads),
                m.completed,
                m.skipped,
                m.failures,
                m.errors,
              ]
                .map((t) => "<td>" + esc(t) + "</td>")
                .join("") +
              "</tr>"
            );
          })
          .join("")}</tbody></table>`
      : "<p>لم تصل بيانات بعد.</p>";
  }
  async function stage(blob, title, sample = false) {
    const info = await inspect(blob);
    note("جارٍ تجهيز نسخة خفيفة محليًا…");
    const file = sample
      ? blob
      : await lighter(blob, info, controller.signal).catch(() => blob);
    if (dead) return;
    const meta = file === blob ? info : await inspect(file);
    const h = await digest(file);
    if (byHash(h)) return choose(h);
    clean();
    local = URL.createObjectURL(file);
    video.src = local;
    draft = { file, digest: h, duration: meta.duration, bytes: file.size };
    id("draft").hidden = false;
    id("title").value = title.slice(0, 90);
    id("film").textContent = title;
    id("info").textContent =
      mb(file.size) +
      " · " +
      (meta.duration / 1000).toFixed(1) +
      " ث · " +
      meta.width +
      " × " +
      meta.height;
    note(
      (file !== blob
        ? "تم تصغير الملف من " + mb(blob.size) + " إلى " + mb(file.size) + "، "
        : "سيُحفظ الملف الأصلي، ") +
        "يلزم تشغيل المعاينة لمراجعة الصورة والصوت قبل الحفظ.",
    );
  }
  async function save() {
    if (!draft || !reviewed) return;
    const title = id("title").value.trim();
    if (!title) invalid("يلزم إدخال اسم الفيلم.");
    await authorize();
    const { file, ...meta } = draft;
    note("جارٍ رفع الفيلم إلى المكتبة…");
    const { error } = await bucket.upload(meta.digest + ".mp4", file, {
      contentType: "video/mp4",
      upsert: false,
    });
    if (error && String(error.statusCode) !== "409") throw error;
    await requestIntros("register", { ...meta, title });
    draw();
    await choose(meta.digest);
    note("حُفظ الفيلم دون نشر. يلزم معاينته من المكتبة قبل الاعتماد.");
  }
  async function apply(action) {
    if (action === "set" && (!selected || !reviewed))
      invalid("يلزم تشغيل فيلم من المكتبة أولًا.");
    const apps = [primary];
    if (action === "set")
      apps.push(
        ...Array.from(
          root.querySelectorAll("#ic-extra input:checked"),
          (i) => i.value,
        ),
      );
    const input = {
      apps,
      slot: slot(),
      digest: selected,
      frequency: id("freq").value,
      sound: id("sound").checked,
      skippable: id("skip").checked,
      start: id("start").value,
      end: id("end").value,
      phone: id("phone").value,
    };
    if (
      action === "set" &&
      slot() === "season" &&
      (!input.start || input.end <= input.start)
    )
      invalid("يلزم تحديد بداية ونهاية صحيحتين بتوقيت دمشق.");
    if (action === "set" && slot() === "trial" && !input.phone.trim())
      invalid("يلزم إدخال رقم موبايل الحساب.");
    const title = {
      set: "اعتماد " + slots[slot()] + " · " + byHash(selected)?.title,
      off: "إيقاف جميع المقدّمات والتجارب",
      clear: "إزالة المقدّمة " + slots[slot()],
      undo: "استعادة إعدادات العرض السابقة",
    }[action];
    const summary =
      apps.map((a) => names[a]).join("، ") +
      (action === "set"
        ? (slot() === "trial"
            ? " · " + input.phone
            : " · " + freq[input.frequency]) +
          (slot() === "season" ? " · " + input.start + " — " + input.end : "")
        : "");
    if (!(await confirm(title, summary, "تأكيد"))) {
      note("لم يتغيّر العرض.");
      return;
    }
    await requestIntros(action, input);
    draw();
    note("حُفظت الإعدادات. تسري عند وصولها إلى التطبيق.");
  }
  const reload = () =>
    run(async () => {
      await requestIntros("read");
      draw();
      note("");
      if (!selected && !draft && find()) await choose(find().digest);
    });
  $("input[type=file]").onchange = (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) void run(() => stage(f, f.name.replace(/\.mp4$/i, "")));
  };
  id("slot").onchange = () =>
    run(async () => {
      settings();
      note("");
      if (find() && !draft) await choose(find().digest);
    });
  root.onclick = (e) => {
    const b = e.target.closest("button[data-ic]");
    if (!b || working) return;
    const { ic, key } = b.dataset;
    if (ic === "upload") return $("input[type=file]").click();
    if (ic === "refresh") return void reload();
    void run(async () => {
      if (ic === "sample")
        return stage(
          await (
            await fetch("/console-assets/dawn.mp4", {
              signal: controller.signal,
            })
          ).blob(),
          "تفتّح الفجر",
          true,
        );
      if (ic === "app") {
        primary = key;
        settings();
        note("");
        if (find() && !draft) await choose(find().digest);
        return;
      }
      if (ic === "film") return choose(key);
      if (ic === "save") return save();
      return apply(ic);
    }, ["save", "set", "clear", "undo"].includes(ic) ? b : null);
  };
  return {
    root,
    reload,
    // A film chosen here and not in the library yet.
    get draft() {
      return Boolean(draft);
    },
    destroy() {
      dead = true;
      controller.abort();
      clean();
      root.remove();
    },
  };
}
