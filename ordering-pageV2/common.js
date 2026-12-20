const C = window.APP_CONFIG;

function configMissing() {
  const missing = !C.SUPABASE_URL || C.SUPABASE_URL.includes("YOUR_") ||
                  !C.SUPABASE_ANON_KEY || C.SUPABASE_ANON_KEY.includes("YOUR_");
  if (missing) {
    const el = document.getElementById("banner");
    if (el) {
      el.hidden = false;
      el.textContent = "Setup needed: open config.js and add your Supabase URL and anon key.";
    }
  }
  return missing;
}

const sb = configMissing() ? null : window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const money = (n) => `${C.CURRENCY} ${Number(n).toFixed(2)}`;

// Promotion helpers: price = regular price, promo_price = discounted price (null = none)
const hasPromo = (i) => i.promo_price != null && Number(i.promo_price) < Number(i.price);
const effectivePrice = (i) => (hasPromo(i) ? Number(i.promo_price) : Number(i.price));
// Whole-number percentage off; never shows 0% for a real discount
function discountPct(price, promo) {
  const p = Number(price), d = Number(promo);
  if (!(p > 0) || !(d >= 0) || d >= p) return 0;
  return Math.max(1, Math.round((1 - d / p) * 100));
}
const saverLabel = (i) => `${discountPct(i.price, i.promo_price)}% saver`;

function cleanPhone(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = C.DEFAULT_COUNTRY_CODE + d.slice(1);
  return d;
}

function showBanner(text) {
  const el = document.getElementById("banner");
  if (!el) return;
  el.hidden = false;
  el.textContent = text;
}
