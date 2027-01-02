// Backup and restore, payslip log, download reminder and startup.
// Shares the page's variables: shared, mine, leave, otDays, saved, payslips.
const APP_VERSION = "0.21.1 BETA";
const REMINDER_DAYS = 28;
const ukDate = d => d.split("-").reverse().join("/");

// Saves a file to the phone's Downloads. Some browsers (Firefox on Android) show a blank page for files made
// inside the page, so the offline worker serves it from a real address marked as a download.
async function download(name, data, type) {
  if (navigator.serviceWorker?.controller) {
    try {
      const url = new URL("download/" + name, location.href).href;
      await caches.delete("tacho-pay-download");   // keep only the latest file
      const cache = await caches.open("tacho-pay-download");
      await cache.put(url, new Response(data, {headers: {"Content-Type": type,
        "Content-Disposition": 'attachment; filename="' + name + '"'}}));
      location.assign(url);
      return;
    } catch { /* fall back to the in-page method */ }
  }
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([data], {type}));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- Backup and restore ---------- */
const PARTS = {card: "card history and marked days", rates: "pay rates and rules", slips: "payslip log", photos: "timesheet photos"};
function makeBackup(parts) {
  const all = {card: {history: saved, leave, otDays, plans, swaps, extras},
    rates: {mine, week: normalWeek, cutoffs, silenced: [...silenced]},
    slips: {payslips, adjust}, photos: {matches, photos: {}}};
  return Object.assign({app: "tachograph-pay-estimator", format: 1, made: new Date().toISOString(), parts}, ...parts.map(p => all[p]));
}

// Throws unless the file looks like one of our backups.
function checkBackup(b) {
  const bad = () => { throw new Error("This isn't a valid backup file."); };
  const obj = v => v && typeof v === "object" && !Array.isArray(v);
  const date = v => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v);
  const money = v => Number.isFinite(v) && v >= 0;
  const kinds = ["Rest", "Availability", "Work", "Driving", "Unknown"];
  if (!obj(b) || b.app !== "tachograph-pay-estimator" || b.format !== 1) bad();
  // Backups made before 0.21 hold everything, and the oldest have no photos.
  b.parts ??= ["card", "rates", "slips", ...("photos" in b ? ["photos"] : [])];
  if (!Array.isArray(b.parts) || !b.parts.length || !b.parts.every(p => Object.hasOwn(PARTS, p))) bad();
  // Fill in the parts that were left out, so the checks below pass. They are never restored.
  if (!b.parts.includes("card")) Object.assign(b, {history: null, leave: [], otDays: [], plans: {}, swaps: {}, extras: []});
  if (!b.parts.includes("rates")) Object.assign(b, {mine: {settings: {}, rates: {}}, week: [], cutoffs: {}, silenced: []});
  if (!b.parts.includes("slips")) Object.assign(b, {payslips: {}, adjust: {}});
  if (!b.parts.includes("photos")) Object.assign(b, {photos: {}, matches: {}});
  const h = b.history;
  if (h !== null && !(obj(h) && typeof h.card === "string" && Number.isFinite(h.end) && obj(h.days) &&
      Object.entries(h.days).every(([day, list]) => /^\d+$/.test(day) && Array.isArray(list) && list.every(p =>
        Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[1] <= 1440 &&
        p[0] < p[1] && kinds.includes(p[2]))))) bad();
  if (!Array.isArray(b.leave) || !b.leave.every(l => obj(l) && date(l.date) && l.type in LEAVE_KEY &&
      (l.amount === null || money(l.amount)))) bad();
  if (!Array.isArray(b.otDays) || !b.otDays.every(date)) bad();
  if (!obj(b.payslips) || !Object.entries(b.payslips).every(([m, p]) =>
      /^\d{4}-\d\d$/.test(m) && obj(p) && (p.gross === null || money(p.gross)) && [p.salary, p.ot].every(v => v === undefined || money(v)) && money(p.estimate))) bad();
  if (!obj(b.mine) || !obj(b.mine.settings) || !obj(b.mine.rates)) bad();
  b.plans ??= {};   // backups made before version 6
  if (!obj(b.plans) || !Object.entries(b.plans).every(([d, v]) => date(d) && (v === "off" || v === "work"))) bad();
  b.matches ??= {}; b.silenced ??= []; b.photos ??= {}; b.adjust ??= {}; b.cutoffs ??= {}; b.week ??= []; b.swaps ??= {}; b.extras ??= [];   // older backups have none of these
  if (!obj(b.matches) || !Object.entries(b.matches).every(([d, v]) => date(d) && obj(v) && (v.state === "yes" || v.state === "no") && typeof v.times === "string")) bad();
  if (!Array.isArray(b.silenced) || !b.silenced.every(k => typeof k === "string")) bad();
  if (!obj(b.photos) || !Object.entries(b.photos).every(([d, v]) => date(d) && typeof v === "string" && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v))) bad();
  return b;
}

const asText = blob => new Promise((ok, fail) => {
  const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => fail(r.error); r.readAsDataURL(blob);
});
async function saveBackup(parts) {
  const backup = makeBackup(parts);
  try {
    if (parts.includes("photos")) for (const date of photoIndex.keys()) backup.photos[date] = await asText(await getPhoto(date));
  } catch { toast("Couldn't add the photos"); return; }
  download("tacho-pay-backup-" + Pay.localDate(Date.now()) + ".json", JSON.stringify(backup), "application/json");
}
$("openBackup").onclick = () => $("backupDlg").showModal();
$("backupNo").onclick = () => $("backupDlg").close();
$("backup").onclick = async () => {
  const parts = [...document.querySelectorAll("[data-part]:checked")].map(x => x.dataset.part);
  if (!parts.length) return toast("Tick at least one box");
  await saveBackup(parts);
  $("backupDlg").close();
};
$("payBackup").onclick = () => saveBackup(["rates", "slips", "photos"]);

$("restore").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const b = checkBackup(JSON.parse(await file.text()));
    if (!confirm("Replace these on this phone with the backup: " + b.parts.map(p => PARTS[p]).join(", ") + "?")) return;
    const has = p => b.parts.includes(p);
    const keep = (key, value) => store.set(key, value);
    if (has("card")) {
      saved = b.history; leave = b.leave; otDays = b.otDays; plans = b.plans; swaps = b.swaps; extras = b.extras;
      keep("history", saved); keep("leave", leave); keep("otDays", otDays); keep("plans", plans); saveKinds();
    }
    if (has("rates")) {
      mine = b.mine; normalWeek = b.week; cutoffs = b.cutoffs; silenced = new Set(b.silenced);
      keep("mine2", mine); keep("week", normalWeek); keep("cutoffs", cutoffs); keep("silenced", b.silenced);
    }
    if (has("slips")) { payslips = b.payslips; adjust = b.adjust; keep("payslips", payslips); keep("adjust", adjust); }
    if (has("photos")) {
      matches = b.matches; keep("matches", matches);
      for (const date of [...photoIndex.keys()]) await removePhoto(date);
      for (const [date, text] of Object.entries(b.photos)) {
        const [head, data] = text.split(",");
        await putPhoto(date, new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], {type: head.slice(5, head.indexOf(";"))}));
      }
    }
    renderPhotoInfo(); renderSettings(); $("month").replaceChildren(); showData(); renderLog();
    $("tabPay").click();
    $("msg").textContent = "Backup restored.";
  } catch (err) {
    $("msg").textContent = "Couldn't restore: " + err.message;
    $("tabPay").click();
  } finally { e.target.value = ""; }
};

/* ---------- Payslip log ---------- */
let current = null;   // month on screen: result includes projection; actual, shifts and leave are card only

$("gross").onchange = () => {
  if (!current) return;
  const value = $("gross").value;
  payslips[current.month] = {...payslips[current.month], gross: value === "" ? null : Number(value), estimate: current.result.expected};
  store.set("payslips", payslips);
  renderLog();
};

function renderLog() {
  const months = Object.keys(payslips).filter(m => payslips[m].gross != null).sort().reverse();
  $("logCard").hidden = !months.length;
  $("log").textContent = "";
  let total = 0;
  for (const m of months) {
    const p = payslips[m], diff = p.gross - p.estimate;
    total += diff;
    const tr = row($("log"), [m.slice(5) + "/" + m.slice(0, 4), gbp(p.estimate), gbp(p.gross), diffWords(diff)]);
    tr.cells[3].className = diff <= -0.005 ? "diff short" : "diff";
    const b = el("button", "×");
    b.setAttribute("aria-label", "Remove " + m);
    b.onclick = () => {
      delete payslips[m]; store.set("payslips", payslips);
      if (current?.month === m) $("gross").value = "";
      renderLog(); renderPay();
    };
    tr.insertCell().append(b);
  }
  $("logTotal").textContent = "Total: " + diffWords(total) + (Math.abs(total) < 0.005 ? "" : " the estimate");
  $("logTotal").className = total <= -0.005 ? "short" : "";
}

// Called by renderPay once a month has been worked out.
function renderExtras(month, result, actual, shifts, leaveSoFar) {
  current = {month, result, actual, shifts, leave: leaveSoFar};
  const logged = payslips[month];
  if (logged && logged.estimate !== result.expected) {   // keep the log in step with the latest figures
    logged.estimate = result.expected;
    store.set("payslips", payslips);
  }
  renderLog();
}

/* ---------- Download reminder ---------- */
function renderReminder() {
  const days = saved ? Math.floor((Date.now() - saved.end) / 86400000) : 0;
  showNotices(days > REMINDER_DAYS ? [{keys: ["reminder:" + saved.end],
    text: "Your newest card record is " + days + " days old. Download your card and open the file here."}] : [], "reminder");
}
$("unsilence").onclick = () => {
  silenced = new Set(); store.set("silenced", []);
  renderReminder(); renderPay(); $("tabPay").click();
};

/* ---------- Startup ---------- */
$("versionNo").textContent = "V" + APP_VERSION;
// The app opens from its saved copy. When the offline worker fetches something newer, offer to reload.
function updateReady() {
  const b = el("button", "Reload");
  b.onclick = () => location.reload();
  const box = el("div"); box.className = "notice";
  box.append(el("span", "Update ready."), b);
  $("update").replaceChildren(box);
}
if ("serviceWorker" in navigator) {
  const hadWorker = !!navigator.serviceWorker.controller;   // not on the very first visit
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadWorker) updateReady(); });
  navigator.serviceWorker.addEventListener("message", e => { if (e.data === "update") updateReady(); });
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

fetch("defaults.json").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => {
  try { shared = d; mine.settings ??= {}; mine.rates ??= {}; renderSettings(); showData(); renderLog(); if (!normalWeek.length) openWeekSetup(); checkVersion(); }
  catch (e) { $("msg").textContent = "Something went wrong showing your data: " + e.message; }
}, () => { $("msg").textContent = "Couldn't load defaults.json. Check it was uploaded."; $("pick").disabled = true; });
