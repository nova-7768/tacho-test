// Backup and restore, payslip log, query report, download reminder and startup.
// Shares the page's variables: shared, mine, leave, otDays, saved, payslips.
const APP_VERSION = "7";
const REMINDER_DAYS = 28;
const ukDate = d => d.split("-").reverse().join("/");

function download(name, text, type) {
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([text], {type}));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/* ---------- Backup and restore ---------- */
function makeBackup() {
  return {app: "tachograph-pay-estimator", format: 1, made: new Date().toISOString(),
    history: saved, leave, otDays, plans, payslips, mine};
}

// Throws unless the file looks like one of our backups.
function checkBackup(b) {
  const bad = () => { throw new Error("This isn't a valid backup file."); };
  const obj = v => v && typeof v === "object" && !Array.isArray(v);
  const date = v => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v);
  const money = v => Number.isFinite(v) && v >= 0;
  const kinds = ["Rest", "Availability", "Work", "Driving", "Unknown"];
  if (!obj(b) || b.app !== "tachograph-pay-estimator" || b.format !== 1) bad();
  const h = b.history;
  if (h !== null && !(obj(h) && typeof h.card === "string" && Number.isFinite(h.end) && obj(h.days) &&
      Object.entries(h.days).every(([day, list]) => /^\d+$/.test(day) && Array.isArray(list) && list.every(p =>
        Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[1] <= 1440 &&
        p[0] < p[1] && kinds.includes(p[2]))))) bad();
  if (!Array.isArray(b.leave) || !b.leave.every(l => obj(l) && date(l.date) && l.type in LEAVE_KEY &&
      (l.amount === null || money(l.amount)))) bad();
  if (!Array.isArray(b.otDays) || !b.otDays.every(date)) bad();
  if (!obj(b.payslips) || !Object.entries(b.payslips).every(([m, p]) =>
      /^\d{4}-\d\d$/.test(m) && obj(p) && money(p.gross) && money(p.estimate))) bad();
  if (!obj(b.mine) || !obj(b.mine.settings) || !obj(b.mine.rates)) bad();
  b.plans ??= {};   // backups made before version 6
  if (!obj(b.plans) || !Object.entries(b.plans).every(([d, v]) => date(d) && (v === "off" || v === "work"))) bad();
  return b;
}

$("backup").onclick = () => download("tacho-pay-backup-" + Pay.localDate(Date.now()) + ".json",
  JSON.stringify(makeBackup()), "application/json");

$("restore").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const b = checkBackup(JSON.parse(await file.text()));
    if (!confirm("Replace everything stored on this phone with this backup?")) return;
    saved = b.history; leave = b.leave; otDays = b.otDays; payslips = b.payslips; plans = b.plans; mine = b.mine;
    for (const [key, value] of [["history", saved], ["leave", leave], ["otDays", otDays],
      ["payslips", payslips], ["plans", plans], ["mine2", mine]]) store.set(key, value);
    renderSettings(); $("month").replaceChildren(); showData(); renderLog();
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
  if (value === "") delete payslips[current.month];
  else payslips[current.month] = {gross: Number(value), estimate: current.result.expected};
  store.set("payslips", payslips);
  renderLog();
};

function renderLog() {
  const months = Object.keys(payslips).sort().reverse();
  $("logCard").hidden = !months.length;
  $("log").textContent = "";
  let total = 0;
  for (const m of months) {
    const p = payslips[m], diff = p.gross - p.estimate;
    total += diff;
    const tr = row($("log"), [m.slice(5) + "/" + m.slice(0, 4), gbp(p.estimate), gbp(p.gross), (diff >= 0 ? "+" : "−") + gbp(Math.abs(diff))]);
    const b = el("button", "×");
    b.setAttribute("aria-label", "Remove " + m);
    b.onclick = () => {
      delete payslips[m]; store.set("payslips", payslips);
      if (current?.month === m) $("gross").value = "";
      renderLog(); renderPay();
    };
    tr.insertCell().append(b);
  }
  $("logTotal").textContent = "Total difference: " + (total >= 0 ? "+" : "−") + gbp(Math.abs(total))
    + (total < 0 ? " (paid less than estimated)" : "");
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

/* ---------- Query report ---------- */
function buildReport() {
  const {month, actual: result, shifts, leave: marked} = current;
  const doc = document.implementation.createHTMLDocument("Pay query " + month);
  const add = (parent, tag, text) => { const e = doc.createElement(tag); if (text !== undefined) e.textContent = text; parent.append(e); return e; };
  const table = (head, rows) => {
    const t = add(doc.body, "table"), tr = add(t, "tr");
    for (const h of head) add(tr, "th", h);
    for (const cells of rows) { const r = add(t, "tr"); for (const c of cells) add(r, "td", String(c)); }
  };
  add(doc.head, "meta").setAttribute("charset", "utf-8");
  add(doc.head, "style", "body{font:12px system-ui,sans-serif;margin:16px;color:#111}table{border-collapse:collapse;width:100%;margin-bottom:16px}" +
    "td,th{border:1px solid #999;padding:3px 5px;text-align:left}h1{font-size:18px}h2{font-size:14px}");
  const when = t => ukDate(Pay.localDate(t)).slice(0, 5) + " " + clock.format(t);
  add(doc.body, "h1", "Pay query: " + month.slice(5) + "/" + month.slice(0, 4));
  add(doc.body, "p", "Unofficial estimate from driver card records. Made " + ukDate(Pay.localDate(Date.now())) + ". Amounts are before tax.");
  const logged = payslips[month];
  const prev = Pay.previousMonth(month);
  table(["Item", "Hours", "Amount"], [
    ...["basic_day", "basic_night"].map(k => [BAND_NAMES[k], result.split[k].h.toFixed(2), gbp(result.split[k].p)]),
    ...["ot_day", "ot_night"].map(k => [BAND_NAMES[k] + " (worked " + prev + ")", result.broughtSplit[k].h.toFixed(2), gbp(result.broughtSplit[k].p)]),
        ["Leave", "", gbp(result.leave)], ["Estimated gross (card records only)", "", gbp(result.expected)],
    ...(logged ? [["Payslip gross", "", gbp(logged.gross)], ["Payslip minus estimate", "", gbp(logged.gross - result.expected)]] : [])]);
  add(doc.body, "p", "Day rate " + String(cfg().settings.night_end).padStart(2, "0") + ":00 to " + cfg().settings.night_start + ":00, night rate otherwise.");

  for (const [title, m] of [["Shifts this month", month], ["Previous month (its overtime is paid this month)", Pay.previousMonth(month)]]) {
    add(doc.body, "h2", title);
    const list = shifts.filter(x => x.month === m);
    if (!list.length) { add(doc.body, "p", "No shifts stored."); continue; }
    const cell = (x, k) => x.noRates ? "no rate" : x.split[k].h
      ? x.split[k].h.toFixed(2) + " h × £" + x.split[k].rate.toFixed(2) + " = £" + x.split[k].p.toFixed(2) : "";
    table(["Recorded", "Paid as", "Week type", "Paid h", ...Object.values(BAND_NAMES), "Note"], list.map(x => [
      when(x.rawStart) + " to " + when(x.rawEnd), clock.format(x.start) + " to " + clock.format(x.end),
      x.dayType === "weekend" ? "Weekend" : "Weekday", x.hours.toFixed(2),
      ...Object.keys(BAND_NAMES).map(k => cell(x, k)),
      [x.toppedUp ? "Includes " + x.toppedUp.toFixed(2) + " h top-up" : "", x.otShift ? "Overtime shift" : "",
        x.borderline ? "Near rounding point" : ""].filter(Boolean).join(", ")]));
  }
  const days = marked.filter(l => l.date.startsWith(month));
  if (days.length) { add(doc.body, "h2", "Leave"); table(["Date", "Type", "Pay"], days.map(l => [ukDate(l.date), l.type, gbp(l.amount)])); }

  const c = cfg();
  add(doc.body, "h2", "Rates used (£ per hour)");
  const froms = Object.keys(c.rates).sort();
  table(["Rate", ...froms.map(f => "From " + ukDate(f))],
    Object.entries(RATE_NAMES).map(([k, name]) => [name, ...froms.map(f => c.rates[f][k] ?? "")]));
  add(doc.body, "h2", "Rules used");
  table(["Rule", "Value"], Object.entries(RULES).map(([k, name]) => [name, CHOICES[k]?.[c.settings[k]] ?? c.settings[k]]));
  return "<!doctype html>" + doc.documentElement.outerHTML;
}

$("report").onclick = () => {
  if (current) download("pay-query-" + current.month + ".html", buildReport(), "text/html");
};

/* ---------- Download reminder ---------- */
function renderReminder() {
  const days = saved ? Math.floor((Date.now() - saved.end) / 86400000) : 0;
  $("reminder").textContent = days > REMINDER_DAYS
    ? "Your newest card record is " + days + " days old. Download your card and open the file here." : "";
}

/* ---------- Startup ---------- */
$("versionNo").textContent = "Version " + APP_VERSION;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

fetch("defaults.json", {cache: "no-store"}).then(r => { if (!r.ok) throw new Error(); return r.json(); })
  .then(d => { shared = d; mine.settings ??= {}; mine.rates ??= {}; renderSettings(); showData(); renderLog(); })
  .catch(() => { $("msg").textContent = "Couldn't load defaults.json. Check it was uploaded."; $("pick").disabled = true; });
