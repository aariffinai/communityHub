const $ = (id) => document.getElementById(id);
const SLOTS = [1, 2, 3, 4, 5];

let stores = [];
let items = [];
let ads = [];
let editing = null; // the slide being edited, or null when adding

const storeName = (id) => (stores.find((s) => s.id === id) || {}).name || "(removed seller)";
const itemName = (id) => (items.find((i) => i.id === id) || {}).name || "(removed product)";

function msg(text, ok) {
  const el = $("formMsg");
  el.textContent = text || "";
  el.className = "msg " + (ok ? "ok" : "err");
}

function gate(title, text) {
  $("gateTitle").textContent = title;
  $("gateText").textContent = text;
  $("gate").hidden = false;
  $("panel").hidden = true;
}

/* ---------- Access: admins only (the database enforces this too) ---------- */
async function init() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  if (!data.session) return gate("Please sign in", "Sign in on the dashboard first, then open the Slider page again.");

  const a = await sb.from("admins").select("user_id").eq("user_id", data.session.user.id).maybeSingle();
  if (!a.data) return gate("Admins only", "This page is only for admins.");

  $("panel").hidden = false;
  await load();
}

async function load() {
  const [s, m, a] = await Promise.all([
    sb.from("stores").select("id,name,active,is_open").order("name"),
    sb.from("menu_items").select("id,store_id,name,available").order("name"),
    sb.from("slider_ads").select("*").order("slot"),
  ]);
  const err = s.error || m.error || a.error;
  if (err) return showBanner("Could not load: " + err.message);
  stores = s.data || [];
  items = m.data || [];
  ads = a.data || [];
  renderSlots();
}

/* ---------- Slots ---------- */
function statusOf(ad) {
  const t = todayKL();
  const st = stores.find((s) => s.id === ad.store_id);
  const it = items.find((i) => i.id === ad.item_id);
  if (!ad.active) return ["Off", "off"];
  if (ad.start_date && ad.start_date > t) return ["Scheduled", "soon"];
  if (ad.end_date && ad.end_date < t) return ["Expired", "off"];
  if (!st || !st.active) return ["Store disabled", "off"];
  if (!it || !it.available) return ["Product sold out", "off"];
  return st.is_open ? ["Showing now", "live"] : ["Showing as Closed", "soon"];
}

function renderSlots() {
  $("count").textContent = `(${ads.length}/5 used)`;
  $("slots").innerHTML = SLOTS.map((n) => {
    const ad = ads.find((x) => x.slot === n);
    if (!ad) {
      return `
      <div class="arow" data-slot="${n}">
        <div class="slot-no">${n}</div>
        <div class="info"><div class="name muted-name">Empty slot</div></div>
        <div class="btns"><button class="mini" data-act="add">Add slide</button></div>
      </div>`;
    }
    const [label, cls] = statusOf(ad);
    return `
      <div class="arow" data-slot="${n}" data-id="${esc(ad.id)}">
        <div class="slot-no">${n}</div>
        <img class="slot-thumb" src="${esc(ad.image_url)}" alt="">
        <div class="info">
          <div class="name">${esc(storeName(ad.store_id))} <span class="pill ${cls}">${label}</span></div>
          <div class="price">${esc(itemName(ad.item_id))} · ${esc(rangeText(ad))}</div>
          ${ad.note ? `<div class="desc">${esc(ad.note)}</div>` : ""}
        </div>
        <div class="btns">
          <button class="mini" data-act="edit">Edit</button>
          <button class="mini del" data-act="del">Remove</button>
        </div>
      </div>`;
  }).join("");
}

$("slots").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const row = b.closest(".arow");
  const slot = Number(row.dataset.slot);
  const ad = ads.find((x) => x.slot === slot);

  if (b.dataset.act === "add") openForm(null, slot);
  else if (b.dataset.act === "edit") openForm(ad);
  else if (b.dataset.act === "del") {
    if (!confirm(`Remove the slide in slot ${slot} (${storeName(ad.store_id)})?`)) return;
    const { error } = await sb.from("slider_ads").delete().eq("id", ad.id);
    if (error) return alert(error.message);
    await sb.storage.from(C.BUCKET).remove([ad.image_path]);
    if (editing && editing.id === ad.id) closeForm();
    await load();
  }
});

/* ---------- Form ---------- */
function fillSlotOptions(selected) {
  $("slot").innerHTML = SLOTS.map((n) => {
    const used = ads.find((a) => a.slot === n);
    const taken = used && !(editing && used.id === editing.id);
    return `<option value="${n}" ${taken ? "disabled" : ""} ${n === selected ? "selected" : ""}>Slot ${n}${taken ? " (in use)" : ""}</option>`;
  }).join("");
}

function fillSellerOptions(selected) {
  // One slide per seller: hide sellers that already have a slide (except the one being edited)
  const usedBy = new Set(ads.filter((a) => !(editing && a.id === editing.id)).map((a) => a.store_id));
  const free = stores.filter((s) => !usedBy.has(s.id));
  $("seller").innerHTML = '<option value="">Choose a seller…</option>' +
    free.map((s) => `<option value="${esc(s.id)}" ${s.id === selected ? "selected" : ""}>${esc(s.name)}${s.active ? "" : " (disabled)"}${s.is_open ? "" : " (closed)"}</option>`).join("");
  fillProductOptions($("seller").value, editing && editing.item_id);
}

function fillProductOptions(storeId, selected) {
  const list = items.filter((i) => i.store_id === storeId);
  $("product").innerHTML = storeId
    ? (list.length
        ? list.map((i) => `<option value="${esc(i.id)}" ${i.id === selected ? "selected" : ""}>${esc(i.name)}${i.available ? "" : " (sold out)"}</option>`).join("")
        : '<option value="">This seller has no products yet</option>')
    : '<option value="">Choose a seller first</option>';
}
$("seller").addEventListener("change", (e) => fillProductOptions(e.target.value));

function openForm(ad, slot) {
  editing = ad;
  $("adForm").reset();
  msg("");
  $("formTitle").textContent = ad ? `Edit slide (slot ${ad.slot})` : `Add slide (slot ${slot})`;
  $("saveBtn").textContent = ad ? "Save changes" : "Add slide";
  fillSlotOptions(ad ? ad.slot : slot);
  fillSellerOptions(ad ? ad.store_id : "");
  $("start").value = (ad && ad.start_date) || "";
  $("end").value = (ad && ad.end_date) || "";
  $("note").value = (ad && ad.note) || "";
  document.querySelector(`input[name="active"][value="${!ad || ad.active ? "1" : "0"}"]`).checked = true;
  if (ad) { $("preview").src = ad.image_url; $("preview").hidden = false; } else { $("preview").hidden = true; $("preview").removeAttribute("src"); }
  $("adForm").hidden = false;
  $("adForm").scrollIntoView({ behavior: "smooth" });
}

function closeForm() {
  editing = null;
  $("adForm").hidden = true;
  msg("");
}
$("cancelEdit").addEventListener("click", closeForm);

$("image").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  $("preview").src = URL.createObjectURL(f);
  $("preview").hidden = false;
});

// Shrink the banner in the browser so uploads are quick and pages load fast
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
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process the image"))), "image/jpeg", quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a readable image")); };
    img.src = url;
  });
}

$("adForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg("");
  const start = $("start").value || null;
  const end = $("end").value || null;
  if (start && end && end < start) return msg("End date must be the same as or after the start date.");
  if (!$("seller").value) return msg("Please choose a seller.");
  if (!$("product").value) return msg("Please choose a product. The seller needs at least one product.");
  const file = $("image").files[0];
  if (!file && !editing) return msg("Please choose a slide image.");

  const btn = $("saveBtn");
  btn.disabled = true;
  let newPath = null;
  try {
    const row = {
      slot: Number($("slot").value),
      store_id: $("seller").value,
      item_id: $("product").value,
      active: document.querySelector('input[name="active"]:checked').value === "1",
      start_date: start,
      end_date: end,
      note: $("note").value.trim(),
      updated_at: new Date().toISOString(),
    };

    if (file) {
      const blob = await compress(file);
      newPath = `ads/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from(C.BUCKET).upload(newPath, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
      if (up.error) throw up.error;
      row.image_path = newPath;
      row.image_url = sb.storage.from(C.BUCKET).getPublicUrl(newPath).data.publicUrl;
    }

    const res = editing
      ? await sb.from("slider_ads").update(row).eq("id", editing.id)
      : await sb.from("slider_ads").insert(row);
    if (res.error) {
      if (newPath) await sb.storage.from(C.BUCKET).remove([newPath]); // don't leave an unused upload behind
      const m = res.error.message || "";
      throw new Error(/duplicate key/i.test(m) ? "That slot or that seller already has a slide." : m);
    }
    if (newPath && editing) await sb.storage.from(C.BUCKET).remove([editing.image_path]);

    closeForm();
    await load();
  } catch (err) {
    msg(err.message || "Something went wrong.");
  } finally {
    btn.disabled = false;
  }
});

init();
