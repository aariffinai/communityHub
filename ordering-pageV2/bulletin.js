const $ = (id) => document.getElementById(id);

let items = [];
let editing = null;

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
  if (!data.session) return gate("Please sign in", "Sign in on the dashboard first, then open the Bulletin Board again.");

  const a = await sb.from("admins").select("user_id").eq("user_id", data.session.user.id).maybeSingle();
  if (!a.data) return gate("Admins only", "This page is only for admins. Sellers can manage their own store from the dashboard.");

  $("panel").hidden = false;
  await load();
}

async function load() {
  const { data, error } = await sb.from("bulletins").select("*").order("created_at", { ascending: false });
  if (error) return showBanner("Could not load bulletins: " + error.message);
  items = data || [];
  render();
}

/* ---------- List ---------- */
function statusOf(b) {
  const t = todayKL();
  if (!b.active) return ["Not active", "off"];
  if (b.start_date && b.start_date > t) return ["Scheduled", "soon"];
  if (b.end_date && b.end_date < t) return ["Expired", "off"];
  return ["Showing now", "live"];
}

function render() {
  $("count").textContent = items.length ? `(${items.length})` : "";
  $("list").innerHTML = items.length
    ? items.map((b) => {
        const [label, cls] = statusOf(b);
        return `
        <div class="arow bb-row" data-id="${esc(b.id)}">
          <div class="info">
            <div class="name">${esc(b.title)} <span class="pill ${cls}">${label}</span></div>
            <div class="price">${esc(rangeText(b))}</div>
            ${b.description ? `<div class="desc">${esc(b.description)}</div>` : ""}
          </div>
          <div class="btns">
            <button class="mini" data-act="toggle">${b.active ? "Deactivate" : "Activate"}</button>
            <button class="mini" data-act="edit">Edit</button>
            <button class="mini del" data-act="del">Delete</button>
          </div>
        </div>`;
      }).join("")
    : '<div class="empty">No bulletins yet. Add the first one above.</div>';
}

/* ---------- Form ---------- */
$("description").addEventListener("input", () => { $("descCount").textContent = $("description").value.length; });

function resetForm() {
  editing = null;
  $("bbForm").reset();
  $("descCount").textContent = "0";
  $("formTitle").textContent = "Add bulletin";
  $("saveBtn").textContent = "Add bulletin";
  $("cancelEdit").hidden = true;
}
$("cancelEdit").addEventListener("click", () => { resetForm(); msg(""); });

$("bbForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg("");
  const start = $("start").value || null;
  const end = $("end").value || null;
  if (start && end && end < start) return msg("End date must be the same as or after the start date.");

  const row = {
    title: $("title").value.trim(),
    description: $("description").value.trim(),
    active: document.querySelector('input[name="active"]:checked').value === "1",
    start_date: start,
    end_date: end,
    updated_at: new Date().toISOString(),
  };
  if (!row.title) return msg("Please enter a title.");

  const btn = $("saveBtn");
  btn.disabled = true;
  const res = editing
    ? await sb.from("bulletins").update(row).eq("id", editing.id)
    : await sb.from("bulletins").insert(row);
  btn.disabled = false;
  if (res.error) return msg(res.error.message);

  const wasEditing = !!editing;
  resetForm();
  msg(wasEditing ? "Bulletin updated." : "Bulletin added.", true);
  await load();
});

/* ---------- Row actions ---------- */
$("list").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const item = items.find((i) => i.id === b.closest(".bb-row").dataset.id);
  if (!item) return;

  if (b.dataset.act === "toggle") {
    const { error } = await sb.from("bulletins").update({ active: !item.active, updated_at: new Date().toISOString() }).eq("id", item.id);
    if (error) return alert(error.message);
    await load();
  } else if (b.dataset.act === "edit") {
    editing = item;
    $("title").value = item.title;
    $("description").value = item.description || "";
    $("descCount").textContent = (item.description || "").length;
    document.querySelector(`input[name="active"][value="${item.active ? "1" : "0"}"]`).checked = true;
    $("start").value = item.start_date || "";
    $("end").value = item.end_date || "";
    $("formTitle").textContent = "Edit bulletin";
    $("saveBtn").textContent = "Save changes";
    $("cancelEdit").hidden = false;
    msg("");
    $("bbForm").scrollIntoView({ behavior: "smooth" });
  } else if (b.dataset.act === "del") {
    if (!confirm(`Delete "${item.title}"? This cannot be undone.`)) return;
    const { error } = await sb.from("bulletins").delete().eq("id", item.id);
    if (error) return alert(error.message);
    if (editing && editing.id === item.id) resetForm();
    await load();
  }
});

init();
