const $ = (id) => document.getElementById(id);

let stores = [];
let items = [];
const state = { q: "", store: "all", sort: "default", avail: false };
let current = null;
let qty = 1;

const storeOf = (item) => stores.find((s) => s.id === item.store_id);

async function init() {
  const siteName = C.SITE_NAME || "Menu";
  $("siteName").textContent = siteName;
  document.title = siteName;
  if (!sb) { $("menu").innerHTML = ""; return; }

  loadBulletins(); // runs alongside the menu; a problem here never blocks the menu

  const [s, m] = await Promise.all([
    // Closed stores stay listed (marked Closed); the database hides their menu items from buyers
    sb.from("stores").select("id,name,whatsapp,is_open,created_at").eq("active", true).order("created_at"),
    sb.from("menu_items").select("*").order("sort_order").order("created_at"),
  ]);
  if (s.error || m.error) {
    showBanner("Could not load menu: " + (s.error || m.error).message);
    $("menu").innerHTML = "";
    return;
  }
  stores = s.data || [];
  // Only keep items that belong to an active store (a signed-in admin can also read hidden ones)
  const ids = new Set(stores.map((x) => x.id));
  items = (m.data || []).filter((i) => ids.has(i.store_id));

  // Optional direct link to one store: index.html?store=<store id>
  const wanted = new URLSearchParams(location.search).get("store");
  if (wanted && ids.has(wanted)) state.store = wanted;

  renderChips();
  render();
  loadSlider(); // needs the products loaded above
}

/* ---------- Bulletin board ---------- */
let bbLive = [];        // live bulletins, newest first
let bbOpenAll = false;  // false: show only the newest one

// Dismissed bulletins are remembered on the buyer's own device. The key includes updated_at,
// so a bulletin the admin edits later shows up again.
const BB_KEY = "communityhub.bbDismissed";
const bbKey = (b) => `${b.id}|${b.updated_at || ""}`;
function bbDismissed() {
  try { return new Set(JSON.parse(localStorage.getItem(BB_KEY) || "[]")); } catch { return new Set(); }
}
function bbSaveDismissed(set) {
  try { localStorage.setItem(BB_KEY, JSON.stringify([...set])); } catch { /* private mode: skip */ }
}

async function loadBulletins() {
  const { data, error } = await sb
    .from("bulletins")
    .select("id,title,description,active,start_date,end_date,created_at,updated_at")
    .eq("active", true)
    .order("created_at", { ascending: false });
  if (error || !data) return;
  // The database already limits this to live bulletins; re-check the dates in case an admin is signed in
  bbLive = data.filter(isLive);
  // Forget dismissals of bulletins that no longer exist, so the stored list stays small
  const keys = new Set(bbLive.map(bbKey));
  const d = bbDismissed();
  const kept = new Set([...d].filter((k) => keys.has(k)));
  if (kept.size !== d.size) bbSaveDismissed(kept);
  renderBulletins();
}

function bbCard(b) {
  return `
    <article class="bb-card compact" data-key="${esc(bbKey(b))}">
      <button class="bb-x" data-bb="dismiss" aria-label="Dismiss this notice">✕</button>
      <h3>${esc(b.title)}</h3>
      ${b.description ? `<p class="bb-text clamp">${esc(b.description)}</p><button class="link bb-more" data-bb="more" hidden>Read more</button>` : ""}
      ${b.start_date || b.end_date ? `<div class="bb-date">${esc(rangeText(b))}</div>` : ""}
    </article>`;
}

function renderBulletins() {
  const el = $("bulletins");
  if (!bbLive.length) { el.hidden = true; return; }
  const dismissed = bbDismissed();
  const visible = bbLive.filter((b) => !dismissed.has(bbKey(b)));
  const hiddenCount = bbLive.length - visible.length;

  const restore = hiddenCount
    ? `<div class="bb-restore">${hiddenCount} dismissed · <button class="link" data-bb="restore">Show again</button></div>`
    : "";

  if (!visible.length) {
    // Every notice was dismissed: keep just one tiny line so buyers can bring them back
    el.innerHTML = `<div class="bb-restore">📌 ${hiddenCount} notice${hiddenCount > 1 ? "s" : ""} dismissed · <button class="link" data-bb="restore">Show again</button></div>`;
    el.hidden = false;
    return;
  }

  const shown = bbOpenAll ? visible : visible.slice(0, 1);
  el.innerHTML = `
    <div class="bb-head">
      <h2>📌 Bulletin board</h2>
      ${visible.length > 1 ? `<button class="link" data-bb="toggle">${bbOpenAll ? "Show less" : `See all (${visible.length})`}</button>` : ""}
    </div>
    ${shown.map(bbCard).join("")}
    ${restore}`;
  el.hidden = false;

  // Only offer "Read more" where the text is really cut off after 2 lines
  el.querySelectorAll(".bb-card").forEach((card) => {
    const t = card.querySelector(".bb-text"), more = card.querySelector(".bb-more");
    if (t && more && t.scrollHeight > t.clientHeight + 1) more.hidden = false;
  });
}

$("bulletins").addEventListener("click", (e) => {
  const b = e.target.closest("[data-bb]");
  if (!b) return;
  const act = b.dataset.bb;
  if (act === "toggle") { bbOpenAll = !bbOpenAll; renderBulletins(); }
  else if (act === "restore") { bbSaveDismissed(new Set()); renderBulletins(); }
  else if (act === "dismiss") {
    const d = bbDismissed();
    d.add(b.closest(".bb-card").dataset.key);
    bbSaveDismissed(d);
    renderBulletins();
  } else if (act === "more") {
    const t = b.closest(".bb-card").querySelector(".bb-text");
    const open = t.classList.toggle("clamp") === false;
    b.textContent = open ? "Show less" : "Read more";
  }
});

/* ---------- Slider (ads of Pro sellers, set up by the admin) ---------- */
let slideTimer = null, slideIdx = 0, slideCount = 0;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function loadSlider() {
  const { data, error } = await sb
    .from("slider_ads")
    .select("id,slot,store_id,item_id,image_url,active,start_date,end_date")
    .eq("active", true);
  if (error || !data) return;

  // Only show a slide when its product can really be ordered right now
  const slides = shuffle(
    data.filter(isLive)
      .map((ad) => ({ ad, item: items.find((i) => i.id === ad.item_id) }))
      .filter(({ item }) => item && item.available && storeOf(item) && storeOf(item).is_open)
  ).slice(0, 5); // random order each visit, so no seller is always first
  if (!slides.length) return;

  $("slides").innerHTML = slides.map(({ ad, item }, n) => `
    <button class="slide" data-item="${esc(item.id)}" aria-label="Ad: ${esc(item.name)} from ${esc(storeOf(item).name)}">
      <img src="${esc(ad.image_url)}" alt="" ${n ? 'loading="lazy"' : ""}>
      <span class="ad-tag">Ad</span>
    </button>`).join("");
  $("dots").innerHTML = slides.length > 1
    ? slides.map((_, n) => `<button class="dot ${n ? "" : "on"}" data-i="${n}" aria-label="Go to slide ${n + 1}"></button>`).join("")
    : "";
  slideCount = slides.length;
  slideIdx = 0;
  $("slider").hidden = false;
  startAutoplay();
}

function markDot() {
  document.querySelectorAll("#dots .dot").forEach((d, n) => d.classList.toggle("on", n === slideIdx));
}
function goTo(n) {
  const el = $("slides");
  slideIdx = (n + slideCount) % slideCount;
  el.scrollTo({ left: slideIdx * el.clientWidth, behavior: "smooth" });
  markDot();
}
function stopAutoplay() { clearInterval(slideTimer); slideTimer = null; }
function startAutoplay() {
  stopAutoplay();
  if (slideCount < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // Moves on by itself every few seconds, but never while the tab is hidden or an order sheet is open
  slideTimer = setInterval(() => { if (!document.hidden && $("overlay").hidden) goTo(slideIdx + 1); }, 4500);
}

$("slides").addEventListener("scroll", () => {
  const el = $("slides");
  const n = Math.round(el.scrollLeft / el.clientWidth);
  if (n !== slideIdx && n >= 0 && n < slideCount) { slideIdx = n; markDot(); }
}, { passive: true });
["pointerdown", "touchstart", "mouseenter", "focusin"].forEach((ev) => $("slider").addEventListener(ev, stopAutoplay, { passive: true }));
["touchend", "mouseleave", "focusout"].forEach((ev) => $("slider").addEventListener(ev, startAutoplay, { passive: true }));

$("dots").addEventListener("click", (e) => {
  const d = e.target.closest(".dot");
  if (d) goTo(Number(d.dataset.i));
});
// Tapping a slide opens that product's order sheet, marked as coming from the slider
$("slides").addEventListener("click", (e) => {
  const s = e.target.closest(".slide");
  if (!s) return;
  const item = items.find((i) => i.id === s.dataset.item);
  if (item && item.available) openSheet(item, "slider");
});

function renderChips() {
  // Open stores with items, plus closed stores (so buyers can see they exist)
  const shown = stores.filter((s) => !s.is_open || items.some((i) => i.store_id === s.id));
  if (state.store !== "all" && !shown.some((s) => s.id === state.store)) state.store = "all";
  const all = [{ id: "all", name: "All stores", is_open: true }, ...shown];
  $("chips").innerHTML = all
    .map((s) => `<button class="chip ${state.store === s.id ? "active" : ""} ${s.is_open ? "" : "closed"}" data-store="${esc(s.id)}">${esc(s.name)}${s.is_open ? "" : " · Closed"}</button>`)
    .join("");
}

function visible() {
  const q = state.q.trim().toLowerCase();
  const list = items.filter((i) => {
    if (state.store !== "all" && i.store_id !== state.store) return false;
    if (state.avail && !i.available) return false;
    if (!q) return true;
    const st = storeOf(i);
    return (i.name + " " + (i.description || "") + " " + (i.category || "") + " " + (st ? st.name : "")).toLowerCase().includes(q);
  });
  const sorters = {
    price_asc: (a, b) => effectivePrice(a) - effectivePrice(b),
    price_desc: (a, b) => effectivePrice(b) - effectivePrice(a),
    name: (a, b) => a.name.localeCompare(b.name),
  };
  if (sorters[state.sort]) list.sort(sorters[state.sort]);
  return list;
}

// Regular price alone, or: crossed-out regular price, promo price and the "% saver" badge
function priceHtml(i) {
  return hasPromo(i)
    ? `<span class="old">${money(i.price)}</span><span class="now">${money(i.promo_price)}</span><span class="save">${saverLabel(i)}</span>`
    : money(i.price);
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
        ${i.category ? `<div class="cat">${esc(i.category)}</div>` : ""}
        ${i.description ? `<div class="desc">${esc(i.description)}</div>` : ""}
        <div class="price">${priceHtml(i)}</div>
      </div>
    </button>`;
}

function render() {
  const list = visible();
  const q = state.q.trim().toLowerCase();
  // Closed stores show a notice instead of items (hidden when filtering for available items only)
  const closed = stores.filter((s) =>
    !s.is_open && !state.avail &&
    (state.store === "all" || state.store === s.id) &&
    (!q || s.name.toLowerCase().includes(q)));

  // One section per store, in the order stores were added
  const sections = stores
    .map((s) => {
      if (!s.is_open) {
        return closed.includes(s)
          ? `<section class="group">
               <h2>${esc(s.name)} <span class="badge">Closed</span></h2>
               <div class="closed-note">This store is closed right now. Please check back later.</div>
             </section>`
          : "";
      }
      const arr = list.filter((i) => i.store_id === s.id);
      return arr.length
        ? `<section class="group">
             <h2>${esc(s.name)} <small>${arr.length} item${arr.length > 1 ? "s" : ""}</small></h2>
             <div class="grid">${arr.map(card).join("")}</div>
           </section>`
        : "";
    })
    .filter(Boolean);

  $("menu").innerHTML = sections.length
    ? sections.join("")
    : `<div class="empty">${items.length ? "No items match your filters." : "The menu is empty for now."}</div>`;
}

/* ---------- Order sheet ---------- */
let orderSource = null; // "slider" when the buyer came from a slider ad

function openSheet(item, source = null) {
  current = item;
  orderSource = source;
  qty = 1;
  const st = storeOf(item);
  $("sheet").innerHTML = `
    ${item.image_url ? `<img class="hero" src="${esc(item.image_url)}" alt="">` : ""}
    <div class="body">
      <h3>${esc(item.name)}</h3>
      ${st ? `<p class="muted">from ${esc(st.name)}</p>` : ""}
      ${item.description ? `<p class="muted">${esc(item.description)}</p>` : ""}
      <div class="big">${priceHtml(item)}</div>
      <div class="qty">
        <button id="minus" aria-label="Decrease">−</button>
        <span id="qty">1</span>
        <button id="plus" aria-label="Increase">+</button>
      </div>
      <label class="f">Delivery or pickup?</label>
      <div class="radios">
        <label class="radio"><input type="radio" name="method" value="delivery" checked> Delivery</label>
        <label class="radio"><input type="radio" name="method" value="pickup"> Self-pickup</label>
      </div>
      <div id="addrBox">
        <label class="f" for="addr">Delivery to <span class="req">*</span></label>
        <input id="addr" type="text" maxlength="200" autocomplete="street-address"
               placeholder="Unit no. / where to deliver" value="${esc(savedAddr())}">
        <div id="addrErr" class="msg err"></div>
      </div>
      <label class="f" for="note">Note (optional)</label>
      <textarea id="note" rows="2" placeholder="e.g. less spicy, no ice"></textarea>
      <div class="actions" style="flex-direction:column">
        <button class="btn wa" id="order">Order via WhatsApp · <span id="total">${money(effectivePrice(item))}</span></button>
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
  orderSource = null;
}

function updateQty(n) {
  qty = Math.max(1, Math.min(99, n));
  $("qty").textContent = qty;
  $("total").textContent = money(effectivePrice(current) * qty);
}

// The address is remembered only on the buyer's own device, never sent to our database
const ADDR_KEY = "communityhub.deliveryTo";
function savedAddr() { try { return localStorage.getItem(ADDR_KEY) || ""; } catch { return ""; } }
function saveAddr(v) { try { localStorage.setItem(ADDR_KEY, v); } catch { /* private mode: just skip */ } }

function sendOrder() {
  const st = storeOf(current);
  const phone = cleanPhone(st && st.whatsapp);
  if (!phone) { alert("This seller has not set up a WhatsApp number yet."); return; }

  const delivery = document.querySelector('input[name="method"]:checked').value === "delivery";
  let addr = "";
  if (delivery) {
    addr = $("addr").value.trim();
    if (!addr) {
      $("addrErr").textContent = "Please enter where to deliver (e.g. your unit no.).";
      $("addr").focus();
      return;
    }
    saveAddr(addr);
  }

  const note = $("note").value.trim();
  const lines = [
    `Hi${st.name ? " " + st.name : ""}, I'd like to order:`,
    `• ${qty} x ${current.name} (${money(effectivePrice(current))} each${hasPromo(current) ? `, promo ${saverLabel(current)}, was ${money(current.price)}` : ""})`,
    delivery ? `Delivery to: ${addr}` : "Self-pickup (I will collect it)",
    note ? `Note: ${note}` : null,
    `Total: ${money(effectivePrice(current) * qty)}`,
    orderSource === "slider" ? "Source: Slider ad" : null, // lets the seller see the ad worked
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
  state.store = b.dataset.store;
  // Keep the address bar in sync so a store's link can be copied and shared
  const url = new URL(location.href);
  if (state.store === "all") url.searchParams.delete("store"); else url.searchParams.set("store", state.store);
  history.replaceState(null, "", url);
  renderChips();
  render();
});
$("menu").addEventListener("click", (e) => {
  const b = e.target.closest(".item");
  if (!b) return;
  const item = items.find((i) => i.id === b.dataset.id);
  if (item && item.available) openSheet(item);
});
// Pickup hides the address box; typing clears the "required" message
$("overlay").addEventListener("change", (e) => {
  if (e.target.name === "method") $("addrBox").hidden = e.target.value === "pickup";
});
$("overlay").addEventListener("input", (e) => {
  if (e.target.id === "addr") $("addrErr").textContent = "";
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
