const $ = (id) => document.getElementById(id);

let items = [];
let editing = null;
let signedIn = false;

function msg(id, text, ok) {
  const el = $(id);
  el.textContent = text || "";
  el.className = "msg " + (ok ? "ok" : "err");
}

/* ---------- Auth ---------- */
async function boot() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  setAuth(!!data.session);
  sb.auth.onAuthStateChange((_e, s) => setAuth(!!s));
}

function setAuth(on) {
  const changed = on !== signedIn;
  signedIn = on;
  $("login").hidden = on;
  $("panel").hidden = !on;
  $("logout").hidden = !on;
  if (on && changed) loadAll();
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg("loginMsg", "");
  const { error } = await sb.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
  if (error) msg("loginMsg", error.message);
});
$("logout").addEventListener("click", () => sb.auth.signOut());

/* ---------- Load ---------- */
async function loadAll() {
  const [s, m] = await Promise.all([
    sb.from("store_settings").select("*").eq("id", 1).maybeSingle(),
    sb.from("menu_items").select("*").order("sort_order").order("created_at"),
  ]);
  if (s.data) {
    $("storeName").value = s.data.store_name || "";
    $("whatsapp").value = s.data.whatsapp || "";
  }
  if (m.error) return msg("itemMsg", "Could not load items: " + m.error.message);
  items = m.data || [];
  renderList();
}

function renderList() {
  $("count").textContent = items.length ? `(${items.length})` : "";
  $("catList").innerHTML = [...new Set(items.map((i) => i.category))].map((c) => `<option value="${esc(c)}">`).join("");
  if (!items.length) { $("list").innerHTML = '<p class="hint">No items yet. Add your first one above.</p>'; return; }
  $("list").innerHTML = items
    .map((i) => `
      <div class="arow" data-id="${esc(i.id)}">
        ${i.image_url ? `<img class="thumb" src="${esc(i.image_url)}" alt="">` : '<div class="thumb">🍽️</div>'}
        <div class="info">
          <div class="name">${esc(i.name)}${i.available ? "" : '<span class="badge">Sold out</span>'}</div>
          <div class="price">${esc(i.category)} · ${money(i.price)}</div>
        </div>
        <div class="btns">
          <button class="mini" data-act="toggle">${i.available ? "Sold out" : "Restock"}</button>
          <button class="mini" data-act="edit">Edit</button>
          <button class="mini del" data-act="del">Delete</button>
        </div>
      </div>`)
    .join("");
}

/* ---------- Settings ---------- */
$("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await sb.from("store_settings").upsert({
    id: 1,
    store_name: $("storeName").value.trim(),
    whatsapp: cleanPhone($("whatsapp").value),
    updated_at: new Date().toISOString(),
  });
  if (error) return msg("settingsMsg", error.message);
  $("whatsapp").value = cleanPhone($("whatsapp").value);
  msg("settingsMsg", "Saved.", true);
});

/* ---------- Image helpers ---------- */
async function resizeImage(file, max = 1000) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, "image/jpeg", 0.82));
}

$("image").addEventListener("change", () => {
  const f = $("image").files[0];
  if (f) { $("preview").src = URL.createObjectURL(f); $("preview").hidden = false; }
});

/* ---------- Add / edit item ---------- */
function resetForm() {
  editing = null;
  $("itemForm").reset();
  $("available").checked = true;
  $("preview").hidden = true;
  $("formTitle").textContent = "Add menu item";
  $("saveBtn").textContent = "Add item";
  $("cancelEdit").hidden = true;
}

$("cancelEdit").addEventListener("click", () => { resetForm(); msg("itemMsg", ""); });

$("itemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("saveBtn");
  btn.disabled = true;
  msg("itemMsg", "Saving…", true);
  try {
    let image_url = editing?.image_url ?? null;
    let image_path = editing?.image_path ?? null;
    const oldPath = editing?.image_path;
    const file = $("image").files[0];

    if (file) {
      const blob = await resizeImage(file);
      const path = `${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from(C.BUCKET).upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      image_url = sb.storage.from(C.BUCKET).getPublicUrl(path).data.publicUrl;
      image_path = path;
    }

    const payload = {
      name: $("name").value.trim(),
      description: $("description").value.trim() || null,
      price: Number($("price").value),
      category: $("category").value.trim() || "Others",
      available: $("available").checked,
      image_url,
      image_path,
    };

    const res = editing
      ? await sb.from("menu_items").update(payload).eq("id", editing.id)
      : await sb.from("menu_items").insert(payload);
    if (res.error) throw res.error;

    if (file && oldPath) await sb.storage.from(C.BUCKET).remove([oldPath]);

    resetForm();
    msg("itemMsg", "Saved.", true);
    await loadAll();
  } catch (err) {
    msg("itemMsg", err.message || String(err));
  } finally {
    btn.disabled = false;
  }
});

/* ---------- List actions ---------- */
$("list").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const id = b.closest(".arow").dataset.id;
  const item = items.find((i) => i.id === id);
  if (!item) return;

  if (b.dataset.act === "toggle") {
    const { error } = await sb.from("menu_items").update({ available: !item.available }).eq("id", id);
    if (error) return msg("itemMsg", error.message);
    await loadAll();
  } else if (b.dataset.act === "edit") {
    editing = item;
    $("name").value = item.name;
    $("description").value = item.description || "";
    $("price").value = item.price;
    $("category").value = item.category;
    $("available").checked = item.available;
    $("image").value = "";
    if (item.image_url) { $("preview").src = item.image_url; $("preview").hidden = false; } else { $("preview").hidden = true; }
    $("formTitle").textContent = "Edit menu item";
    $("saveBtn").textContent = "Save changes";
    $("cancelEdit").hidden = false;
    msg("itemMsg", "");
    $("itemForm").scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (b.dataset.act === "del") {
    if (!confirm(`Delete "${item.name}"?`)) return;
    const { error } = await sb.from("menu_items").delete().eq("id", id);
    if (error) return msg("itemMsg", error.message);
    if (item.image_path) await sb.storage.from(C.BUCKET).remove([item.image_path]);
    if (editing?.id === id) resetForm();
    await loadAll();
  }
});

boot();
