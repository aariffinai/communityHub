const $ = (id) => document.getElementById(id);

let items = [];
let settings = { store_name: "Menu", whatsapp: "" };
const state = { q: "", cat: "all", sort: "default", avail: false };
let current = null;
let qty = 1;

async function init() {
  if (!sb) { $("menu").innerHTML = ""; return; }
  const [s, m] = await Promise.all([
    sb.from("store_settings").select("*").eq("id", 1).maybeSingle(),
    sb.from("menu_items").select("*").order("sort_order").order("created_at"),
  ]);
  if (m.error) { showBanner("Could not load menu: " + m.error.message); $("menu").innerHTML = ""; return; }
  if (s.data) settings = s.data;
  items = m.data || [];
  $("storeName").textContent = settings.store_name || "Menu";
  document.title = settings.store_name || "Menu";
  renderChips();
  render();
}

function categories() {
  return [...new Set(items.map((i) => i.category))];
}

function renderChips() {
  const cats = categories();
  if (state.cat !== "all" && !cats.includes(state.cat)) state.cat = "all";
  const all = ["all", ...cats];
  $("chips").innerHTML = all
    .map((c) => `<button class="chip ${state.cat === c ? "active" : ""}" data-cat="${esc(c)}">${c === "all" ? "All" : esc(c)}</button>`)
    .join("");
}

function visible() {
  const q = state.q.trim().toLowerCase();
  const list = items.filter(
    (i) =>
      (state.cat === "all" || i.category === state.cat) &&
      (!state.avail || i.available) &&
      (!q || (i.name + " " + (i.description || "")).toLowerCase().includes(q))
  );
  const sorters = {
    price_asc: (a, b) => a.price - b.price,
    price_desc: (a, b) => b.price - a.price,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  if (sorters[state.sort]) list.sort(sorters[state.sort]);
  return list;
}

function card(i) {
  const img = i.image_url
    ? `<img class="thumb" src="${esc(i.image_url)}" alt="" loading="lazy">`
    : `<div class="thumb">🍽️</div>`;
  return `
    <button class="item ${i.available ? "" : "off"}" data-id="${esc(i.id)}">
      ${img}
      <div class="info">
        <div class="name">${esc(i.name)}${i.available ? "" : '<span class="badge">Sold out</span>'}</div>
        ${i.description ? `<div class="desc">${esc(i.description)}</div>` : ""}
        <div class="price">${money(i.price)}</div>
      </div>
    </button>`;
}

function render() {
  const list = visible();
  if (!list.length) {
    $("menu").innerHTML = `<div class="empty">${items.length ? "No items match your filters." : "The menu is empty for now."}</div>`;
    return;
  }
  const groups = new Map();
  list.forEach((i) => {
    if (!groups.has(i.category)) groups.set(i.category, []);
    groups.get(i.category).push(i);
  });
  $("menu").innerHTML = [...groups]
    .map(([cat, arr]) => `
      <section class="group">
        <h2>${esc(cat)} <small>${arr.length} item${arr.length > 1 ? "s" : ""}</small></h2>
        <div class="grid">${arr.map(card).join("")}</div>
      </section>`)
    .join("");
}

/* ---------- Order sheet ---------- */
function openSheet(item) {
  current = item;
  qty = 1;
  $("sheet").innerHTML = `
    ${item.image_url ? `<img class="hero" src="${esc(item.image_url)}" alt="">` : ""}
    <div class="body">
      <h3>${esc(item.name)}</h3>
      ${item.description ? `<p class="muted">${esc(item.description)}</p>` : ""}
      <div class="big">${money(item.price)}</div>
      <div class="qty">
        <button id="minus" aria-label="Decrease">−</button>
        <span id="qty">1</span>
        <button id="plus" aria-label="Increase">+</button>
      </div>
      <label class="f" for="note" style="margin-top:0">Note (optional)</label>
      <textarea id="note" rows="2" placeholder="e.g. less spicy, no ice"></textarea>
      <div class="actions" style="flex-direction:column">
        <button class="btn wa" id="order">Order via WhatsApp · <span id="total">${money(item.price)}</span></button>
        <button class="btn ghost" id="cancel">Cancel</button>
      </div>
    </div>`;
  $("overlay").hidden = false;
  document.body.classList.add("lock");
}

function closeSheet() {
  $("overlay").hidden = true;
  document.body.classList.remove("lock");
  current = null;
}

function updateQty(n) {
  qty = Math.max(1, Math.min(99, n));
  $("qty").textContent = qty;
  $("total").textContent = money(current.price * qty);
}

function sendOrder() {
  const phone = cleanPhone(settings.whatsapp);
  if (!phone) { alert("The seller has not set up a WhatsApp number yet."); return; }
  const note = $("note").value.trim();
  const lines = [
    `Hi${settings.store_name ? " " + settings.store_name : ""}, I'd like to order:`,
    `• ${qty} x ${current.name} (${money(current.price)} each)`,
    note ? `Note: ${note}` : null,
    `Total: ${money(current.price * qty)}`,
  ].filter(Boolean);
  window.location.href = `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

/* ---------- Events ---------- */
$("search").addEventListener("input", (e) => { state.q = e.target.value; render(); });
$("sort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
$("avail").addEventListener("change", (e) => { state.avail = e.target.checked; render(); });
$("chips").addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  state.cat = b.dataset.cat;
  renderChips();
  render();
});
$("menu").addEventListener("click", (e) => {
  const b = e.target.closest(".item");
  if (!b) return;
  const item = items.find((i) => i.id === b.dataset.id);
  if (item && item.available) openSheet(item);
});
$("overlay").addEventListener("click", (e) => {
  if (e.target === $("overlay")) return closeSheet();
  const t = e.target.closest("button");
  if (!t) return;
  if (t.id === "minus") updateQty(qty - 1);
  else if (t.id === "plus") updateQty(qty + 1);
  else if (t.id === "cancel") closeSheet();
  else if (t.id === "order") sendOrder();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && current) closeSheet(); });

init();
