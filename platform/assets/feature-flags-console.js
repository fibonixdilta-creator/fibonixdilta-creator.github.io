/**
 * Avilton ACCC — لوحة مفاتيح الإيقاف (الميزة 29) — وحدة واجهة مستقلة.
 *
 * قراءة فقط في هذه الدفعة: تعرض حالة الأعلام لجلسة التاجر من دالة
 * `feature-flags`، ولا تكتب شيئًا (لا إيقاف ولا تفعيل من الواجهة).
 * لا تُمسّ الصفحات الحية مباشرة؛ تُدمج لاحقًا حسب INTEGRATION.md.
 *
 * الاستعمال (بعد دمجها في لوحة تحكم):
 *   import { mountFeatureFlagsConsole } from "./feature-flags-console.js";
 *   mountFeatureFlagsConsole(document.getElementById("kill-switch-panel"), {
 *     endpoint: SUPABASE_FUNCTIONS_URL + "/feature-flags",
 *     getSessionToken: () => sessionStorage.getItem("avilton_refresh_token"),
 *     features: ["checkout", "product_create", "stripe_onboard"],
 *   });
 *
 * الهوية: PINEA — زجاج سائل، أزرق جليدي، خلفية داكنة زرقاء-خضراء؛
 * الحركة transform/opacity فقط. التنسيق في feature-flags-console.css.
 */

/** مفاتيح العرض الافتراضية (من المواصفة C.3 + مفتاح المنصة العام). */
export const DEFAULT_DISPLAY_FEATURES = [
  "platform",
  "checkout",
  "product_create",
  "stripe_onboard",
  "compliance_export",
  "perf_rum",
  "deploy",
];

const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** هروب نص قبل إدراجه في HTML (مفاتيح الميزات قد تأتي من الخادم). */
export function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) => ESCAPE_MAP[ch],
  );
}

/**
 * تلخيص نقي لحمولة الدالة: عدد الموقوف وعدد الفشل-المفتوح، بلا DOM.
 * يُختبر محليًا في batches/B/tests/run-tests.mjs.
 */
export function summarizeFlags(payload) {
  const flags = payload && typeof payload.flags === "object"
    ? payload.flags
    : {};
  const names = Object.keys(flags);
  let disabled = 0;
  let failOpen = 0;
  for (const name of names) {
    if (flags[name] && flags[name].enabled === false) disabled += 1;
    if (flags[name] && flags[name].fail_open === true) failOpen += 1;
  }
  return {
    total: names.length,
    enabled: names.length - disabled,
    disabled,
    failOpen,
    globalEnabled: payload ? payload.global_enabled !== false : true,
  };
}

/** بطاقة مفتاح واحد — HTML نصي نقي (يُختبر محليًا). */
export function flagCardHtml(name, state) {
  const enabled = !state || state.enabled !== false;
  const scope = state && state.scope ? state.scope : "—";
  const retry = state && state.retry_after_seconds != null
    ? `يعاد بعد ${Math.ceil(state.retry_after_seconds / 60)} دقيقة`
    : "بلا مدة محددة";
  const badge = enabled
    ? '<span class="ff-badge ff-badge-on">مفعّلة</span>'
    : '<span class="ff-badge ff-badge-off">موقوفة</span>';
  const failOpen = state && state.fail_open === true
    ? '<span class="ff-badge ff-badge-warn">Fail-Open: تعذّرت القراءة</span>'
    : "";
  return `<article class="ff-card${enabled ? "" : " ff-card-off"}" data-feature="${escapeHtml(name)}">`
    + `<header class="ff-card-head"><code>${escapeHtml(name)}</code>${badge}${failOpen}</header>`
    + `<dl class="ff-card-meta">`
    + `<div><dt>النطاق</dt><dd>${escapeHtml(scope)}</dd></div>`
    + `<div><dt>إعادة المحاولة</dt><dd>${enabled ? "—" : escapeHtml(retry)}</dd></div>`
    + `</dl></article>`;
}

/** بطاقة الحالة العامة للمنصة. */
export function globalBannerHtml(globalEnabled) {
  return globalEnabled
    ? '<div class="ff-banner ff-banner-ok">المنصة تعمل — لا إيقاف عام فعّال.</div>'
    : '<div class="ff-banner ff-banner-alert">إيقاف عام فعّال: كل الكتابة موقوفة والقراءة باقية.</div>';
}

function renderInto(container, payload, features) {
  const summary = summarizeFlags(payload);
  const cards = features
    .map((name) => flagCardHtml(name, payload.flags ? payload.flags[name] : null))
    .join("\n");
  container.innerHTML = `<section class="ff-console" aria-label="لوحة مفاتيح الإيقاف">`
    + `<header class="ff-console-head"><h2>مفاتيح الإيقاف</h2>`
    + `<p class="ff-console-sub">قراءة فقط — ${summary.enabled} مفعّلة من ${summary.total}`
    + (summary.disabled > 0 ? ` · ${summary.disabled} موقوفة` : "")
    + (summary.failOpen > 0 ? ` · ${summary.failOpen} بقراءة متعذرة (Fail-Open)` : "")
    + `</p>`
    + `<button type="button" class="ff-refresh" data-action="refresh">تحديث</button></header>`
    + globalBannerHtml(summary.globalEnabled)
    + `<p class="ff-disclaimer">الإيقاف إجراء سلامة تشغيلي مؤقت فقط؛ لا يترتب عليه أي تعويض مالي لأي طرف.</p>`
    + `<div class="ff-grid">${cards}</div>`
    + `<p class="ff-checked">آخر فحص: ${escapeHtml(payload.checked_at || "—")}</p>`
    + `</section>`;
}

/**
 * تركيب اللوحة في عنصر DOM وجلب الحالة. يعيد { refresh, destroy }.
 * بلا جلسة صالحة يعرض رسالة خطأ عربية ولا يرمي.
 */
export function mountFeatureFlagsConsole(container, options) {
  if (!container || typeof document === "undefined") {
    throw new Error("mountFeatureFlagsConsole needs a DOM container");
  }
  const endpoint = options.endpoint;
  const features = options.features && options.features.length > 0
    ? options.features
    : DEFAULT_DISPLAY_FEATURES;
  const region = options.region || null;
  let timer = null;
  let stopped = false;

  function showError(messageAr) {
    container.innerHTML = `<section class="ff-console" aria-label="لوحة مفاتيح الإيقاف">`
      + `<p class="ff-error">${escapeHtml(messageAr)}</p>`
      + `<button type="button" class="ff-refresh" data-action="refresh">إعادة المحاولة</button>`
      + `</section>`;
  }

  async function refresh() {
    let token = null;
    try {
      token = typeof options.getSessionToken === "function"
        ? await options.getSessionToken()
        : null;
    } catch {
      token = null;
    }
    if (!token) {
      showError("انتهت جلستك أو لم تسجّل الدخول — سجّل دخولك من جديد.");
      return;
    }
    let res;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ features, region }),
      });
    } catch {
      showError("تعذّر الوصول إلى الخادم — تحقق من الاتصال وحاول مجددًا.");
      return;
    }
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    if (!res.ok || !payload || typeof payload.flags !== "object") {
      const code = payload && payload.code ? payload.code : "internal_error";
      showError(
        code === "invalid_session" || code === "missing_session"
          ? "انتهت جلستك أو لم تسجّل الدخول — سجّل دخولك من جديد."
          : "تعذّر عرض حالة المفاتيح — حاول مجددًا بعد لحظات.",
      );
      if (typeof options.onError === "function") options.onError(code);
      return;
    }
    if (stopped) return;
    renderInto(container, payload, features);
  }

  container.addEventListener("click", (event) => {
    const target = event.target && event.target.closest
      ? event.target.closest('[data-action="refresh"]')
      : null;
    if (target) refresh();
  });

  refresh();
  if (options.refreshIntervalMs && options.refreshIntervalMs > 0) {
    timer = setInterval(() => { if (!stopped) refresh(); }, options.refreshIntervalMs);
  }

  return {
    refresh,
    destroy() {
      stopped = true;
      if (timer !== null) clearInterval(timer);
    },
  };
}
