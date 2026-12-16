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
