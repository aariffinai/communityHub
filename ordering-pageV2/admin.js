const $ = (id) => document.getElementById(id);

let me = null;          // signed-in user
let isAdmin = false;
let stores = [];        // admin: all stores; seller: just their own
let store = null;       // the store currently being edited
let items = [];
let editing = null;     // item being edited, or null

function msg(id, text, ok) {
  const el = $(id);
  el.textContent = text || "";
  el.className = "msg " + (ok ? "ok" : "err");
}

/* ---------- Auth ---------- */
async function init() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  if (data.session) await enter(data.session.user);
  sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") location.reload(); });
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!sb) return;
  msg("loginMsg", "");
  const { data, error } = await sb.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value,
  });
  if (error) return msg("loginMsg", error.message);
  await enter(data.user);
});

$("logout").addEventListener("click", async () => { await sb.auth.signOut(); });

async function enter(user) {
  me = user;
  $("login").hidden = true;
  $("panel").hidden = false;
  $("logout").hidden = false;

  const a = await sb.from("admins").select("user_id").eq("user_id", me.id).maybeSingle();
  isAdmin = !!a.data;
  $("adminArea").hidden = !isAdmin;

  await loadStores();
}

async function loadStores(selectId) {
  let q = sb.from("stores").select("*").order("created_at");
  if (!isAdmin) q = q.eq("owner_id", me.id);
  const { data, error } = await q;
  if (error) return showBanner("Could not load stores: " + error.message);
  stores = data || [];

  $("noStore").hidden = stores.length > 0 || isAdmin;
  if (isAdmin) renderSellers();

  // Pick which store to edit: requested one, else the one already open, else the admin's own, else the first
  store =
    stores.find((s) => s.id === selectId) ||
    stores.find((s) => store && s.id === store.id) ||
    stores.find((s) => s.owner_id === me.id) ||
    stores[0] || null;

  renderStoreBar();
  await openStore();
}

/* ---------- Admin: sellers ---------- */
function renderSellers() {
  $("sellerCount").textContent = `(${stores.length})`;
  $("sellerList").innerHTML = stores.length
    ? stores.map((s) => `
      <div class="arow" data-store="${esc(s.id)}">
        <div class="info">
          <div class="name">${esc(s.name)}${s.active ? "" : '<span class="badge">Disabled</span>'}</div>
          <div class="price">${s.whatsapp ? "WhatsApp " + esc(s.whatsapp) : "No WhatsApp number yet"}</div>
        </div>
        <div class="btns">
          <button class="mini" data-act="manage">Manage</button>
          <button class="mini" data-act="link">Copy link</button>
          <button class="mini ${s.active ? "del" : ""}" data-act="toggle">${s.active ? "Disable" : "Enable"}</button>
        </div>
      </div>`).join("")
    : '<div class="empty">No sellers yet.</div>';
}

$("sellerList").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const id = b.closest(".arow").dataset.store;
  const s = stores.find((x) => x.id === id);
  if (!s) return;

  if (b.dataset.act === "manage") {
    store = s;
    $("storeSelect").value = s.id;
    await openStore();
    $("storeArea").scrollIntoView({ behavior: "smooth" });
  } else if (b.dataset.act === "link") {
    const url = new URL("index.html", location.href);
    url.searchParams.set("store", s.id);
    try { await navigator.clipboard.writeText(url.href); b.textContent = "Copied"; }
    catch { prompt("Copy this link:", url.href); }
  } else if (b.dataset.act === "toggle") {
    const next = !s.active;
    if (!next && !confirm(`Disable "${s.name}"? Its items will be hidden from buyers and the seller cannot sign in to edit.`)) return;
    const { error } = await sb.from("stores").update({ active: next }).eq("id", s.id);
    if (error) return alert(error.message);
    await loadStores(store && store.id);
  }
});

$("sellerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg("sellerMsg", "");
  const btn = $("sellerBtn");
  btn.disabled = true;
  const { data, error } = await sb.functions.invoke("create-seller", {
    body: {
      store_name: $("sStore").value.trim(),
      whatsapp: $("sWhatsapp").value.trim(),
      email: $("sEmail").value.trim(),
      password: $("sPassword").value,
    },
  });
  btn.disabled = false;

  // Edge function errors arrive as an HTTP error whose body holds the reason
  let reason = data && data.error;
  if (error && !reason) {
    try { reason = (await error.context.json()).error; } catch { reason = error.message; }
  }
  if (reason) return msg("sellerMsg", reason);

  msg("sellerMsg", `Seller created. Share the email and password with them so they can sign in here.`, true);
  $("sellerForm").reset();
  await loadStores(data.store.id);
});

/* ---------- Store picker + settings ---------- */
function renderStoreBar() {
  $("storeBar").hidden = !(isAdmin && stores.length);
  $("storeSelect").innerHTML = stores
    .map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.active ? "" : " (disabled)"}</option>`)
    .join("");
  if (store) $("storeSelect").value = store.id;
}

$("storeSelect").addEventListener("change", async (e) => {
  store = stores.find((s) => s.id === e.target.value) || null;
  await openStore();
});

async function openStore() {
  resetForm();
  const has = !!store;
  $("storeArea").hidden = !has;
  if (!has) { items = []; return; }

  const disabled = !store.active;
  $("storeNote").hidden = !(disabled && isAdmin);
  $("storeNote").textContent = "This store is disabled. Buyers cannot see it. Enable it from the Sellers list to let the seller edit again.";

  $("storeName").value = store.name || "";
  $("whatsapp").value = store.whatsapp || "";
  $("viewLink").href = `index.html?store=${encodeURIComponent(store.id)}`;
  await loadItems();
}

$("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!store) return;
  msg("settingsMsg", "");
  const { data, error } = await sb
    .from("stores")
    .update({ name: $("storeName").value.trim(), whatsapp: $("whatsapp").value.replace(/[^\d+]/g, "") })
    .eq("id", store.id)
    .select()
    .single();
  if (error) return msg("settingsMsg", error.message);
  msg("settingsMsg", "Saved.", true);
  store = data;
  await loadStores(store.id);
});

/* ---------- Items ---------- */
async function loadItems() {
  const { data, error } = await sb
    .from("menu_items")
    .select("*")
    .eq("store_id", store.id)
    .order("sort_order")
    .order("created_at");
  if (error) return showBanner("Could not load items: " + error.message);
  items = data || [];
  renderItems();
}

function renderItems() {
  $("count").textContent = items.length ? `(${items.length})` : "";
  $("catList").innerHTML = [...new Set(items.map((i) => i.category).filter(Boolean))]
    .map((c) => `<option value="${esc(c)}">`).join("");

  $("list").innerHTML = items.length
    ? items.map((i) => `
      <div class="arow" data-id="${esc(i.id)}">
        ${i.image_url ? `<img class="thumb" src="${esc(i.image_url)}" alt="">` : '<div class="thumb">🍽️</div>'}
        <div class="info">
          <div class="name">${esc(i.name)}${i.available ? "" : '<span class="badge">Sold out</span>'}</div>
          <div class="price">${money(i.price)} · ${esc(i.category)}</div>
        </div>
        <div class="btns">
          <button class="mini" data-act="avail">${i.available ? "Sold out" : "Restock"}</button>
          <button class="mini" data-act="edit">Edit</button>
          <button class="mini del" data-act="del">Delete</button>
        </div>
      </div>`).join("")
    : '<div class="empty">No items yet. Add the first one above.</div>';
}

function resetForm() {
  editing = null;
  $("itemForm").reset();
  $("available").checked = true;
  $("preview").hidden = true;
  $("preview").removeAttribute("src");
  $("formTitle").textContent = "Add menu item";
  $("saveBtn").textContent = "Add item";
  $("cancelEdit").hidden = true;
  msg("itemMsg", "");
}

$("cancelEdit").addEventListener("click", resetForm);

$("image").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  $("preview").src = URL.createObjectURL(f);
  $("preview").hidden = false;
});

// Shrink photos in the browser so uploads are fast on mobile data
function compress(file, maxSide = 1200, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process image"))), "image/jpeg", quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a readable image")); };
    img.src = url;
  });
}

$("itemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!store) return;
  msg("itemMsg", "");
  const btn = $("saveBtn");
  btn.disabled = true;

  try {
    const row = {
      store_id: store.id,
      name: $("name").value.trim(),
      description: $("description").value.trim(),
      price: Number($("price").value),
      category: $("category").value.trim() || "Others",
      available: $("available").checked,
    };

    const file = $("image").files[0];
    let oldPath = null;
    if (file) {
      const blob = await compress(file);
      const path = `${store.id}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from(C.BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
      if (up.error) throw up.error;
      row.image_path = path;
      row.image_url = sb.storage.from(C.BUCKET).getPublicUrl(path).data.publicUrl;
      if (editing) oldPath = editing.image_path;
    }

    const res = editing
      ? await sb.from("menu_items").update(row).eq("id", editing.id)
      : await sb.from("menu_items").insert(row);
    if (res.error) {
      if (row.image_path) await sb.storage.from(C.BUCKET).remove([row.image_path]); // don't leave an orphan upload
      throw res.error;
    }
    if (oldPath) await sb.storage.from(C.BUCKET).remove([oldPath]);

    const wasEditing = !!editing;
    resetForm();
    msg("itemMsg", wasEditing ? "Item updated." : "Item added.", true);
    await loadItems();
  } catch (err) {
    msg("itemMsg", err.message || "Something went wrong.");
  } finally {
    btn.disabled = false;
  }
});

$("list").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const item = items.find((i) => i.id === b.closest(".arow").dataset.id);
  if (!item) return;

  if (b.dataset.act === "avail") {
    const { error } = await sb.from("menu_items").update({ available: !item.available }).eq("id", item.id);
    if (error) return alert(error.message);
    await loadItems();
  } else if (b.dataset.act === "edit") {
    editing = item;
    $("name").value = item.name;
    $("description").value = item.description || "";
    $("price").value = item.price;
    $("category").value = item.category || "";
    $("available").checked = item.available;
    $("image").value = "";
    if (item.image_url) { $("preview").src = item.image_url; $("preview").hidden = false; } else { $("preview").hidden = true; }
    $("formTitle").textContent = "Edit menu item";
    $("saveBtn").textContent = "Save changes";
    $("cancelEdit").hidden = false;
    msg("itemMsg", "");
    $("itemForm").scrollIntoView({ behavior: "smooth" });
  } else if (b.dataset.act === "del") {
    if (!confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    const { error } = await sb.from("menu_items").delete().eq("id", item.id);
    if (error) return alert(error.message);
    if (item.image_path) await sb.storage.from(C.BUCKET).remove([item.image_path]);
    if (editing && editing.id === item.id) resetForm();
    await loadItems();
  }
});

init();
