// Normal working week, queries for days outside it, and tax year pay. Shares the page's variables.
const weekdayOf = d => new Date(d + "T12:00Z").getUTCDay();
const shiftDay = (d, n) => new Date(Date.parse(d + "T12:00Z") + n * 86400000).toISOString().slice(0, 10);
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const usualDays = d => ([...normalWeek].reverse().find(w => w.from <= d) || normalWeek[0])?.days;
const saveKinds = () => { store.set("swaps", swaps); store.set("extras", extras); };
const workedDates = () => new Set(card ? Pay.buildShifts(card.periods, cfg().settings).map(x => Pay.localDate(x.rawStart)) : []);

// "?" means the app needs to know something about this day.
function needsAnswer(d, worked) {
  const days = usualDays(d);
  if (!days || !card || otDays.includes(d) || leave.some(l => l.date === d)) return false;
  if (worked.has(d)) return !days.includes(weekdayOf(d)) && !swaps[d] && !extras.includes(d);
  return days.includes(weekdayOf(d)) && !Object.values(swaps).includes(d)
    && d >= Pay.localDate(card.periods[0].start) && d < Pay.localDate(card.periods.at(-1).start);
}
const queryMark = d => needsAnswer(d, workedDates()) ? "?" : swaps[d] ? "⇄" : extras.includes(d) ? "+" : "";

function renderQueryCount(m) {
  const worked = workedDates();
  let n = 0;
  for (let d = m + "-01"; d.startsWith(m); d = shiftDay(d, 1)) if (needsAnswer(d, worked)) n++;
  const box = $("queries");
  let firstDay = null;
  for (let d = m + "-01"; !firstDay && d.startsWith(m); d = shiftDay(d, 1)) if (needsAnswer(d, worked)) firstDay = d;
  box.hidden = !n;
  box.textContent = n ? "Next: " + n + (n === 1 ? " day needs an answer ›" : " days need an answer ›") : "";
  box.onclick = () => openDayMenu(firstDay);
}

function renderQuery(date) {
  const box = $("dayQuery"), days = usualDays(date), worked = workedDates();
  box.replaceChildren();
  if (!days) return;
  const usual = days.includes(weekdayOf(date));
  const button = (text, on, act) => {
    const b = el("button", text); b.type = "button"; b.setAttribute("aria-pressed", on);
    b.onclick = () => { act(); saveKinds(); renderPay(); renderQuery(date); };
    box.append(b);
  };
  if (usual) {
    if (needsAnswer(date, worked)) box.append(el("p", "Nothing recorded on a usual day. Mark it as leave above, or if you swapped it, open the day you worked."));
    return;
  }
  if (!worked.has(date)) return;
  box.append(el("p", "Outside your normal week. What was this shift?"));
  const clear = () => { delete swaps[date]; extras = extras.filter(d => d !== date);
    if (otDays.includes(date)) { otDays = otDays.filter(d => d !== date); store.set("otDays", otDays); } };
  const pick = el("select");
  pick.add(new Option("Shift swap: which day did it replace?", ""));
  for (let n = -7; n <= 7; n++) {
    const d = shiftDay(date, n), taken = Object.entries(swaps).some(([w, r]) => r === d && w !== date);
    if (n && days.includes(weekdayOf(d)) && !worked.has(d) && !taken) pick.add(new Option(DAY_NAMES[weekdayOf(d)] + " " + dm(d), d));
  }
  pick.value = swaps[date] || "";
  pick.onchange = () => { const r = pick.value; clear(); if (r) swaps[date] = r; saveKinds(); renderPay(); renderQuery(date); };
  box.append(pick);
  button("Extra shift (unconfirmed pay)", extras.includes(date), () => { clear(); extras.push(date); });
  button("Overtime shift", otDays.includes(date), () => { clear(); otDays.push(date); store.set("otDays", otDays); });
}

/* ---------- Normal week setup ---------- */
function openWeekSetup() {
  const days = normalWeek.at(-1)?.days ?? [];
  $("weekDays").replaceChildren(...DAY_NAMES.map((name, i) => {
    const label = el("label"), box = el("input");
    box.type = "checkbox"; box.value = i; box.checked = days.includes(i);
    label.append(box, " " + name);
    return label;
  }));
  $("weekFromRow").hidden = !normalWeek.length;
  $("weekFrom").value = Pay.localDate(Date.now());
  $("weekSetup").showModal();
}
$("weekSave").onclick = () => {
  const days = [...$("weekDays").querySelectorAll("input:checked")].map(x => Number(x.value));
  if (!days.length) return;
  const from = normalWeek.length ? $("weekFrom").value || Pay.localDate(Date.now()) : "2000-01-01";
  normalWeek = normalWeek.filter(w => w.from < from).concat({from, days});
  store.set("week", normalWeek); setTimeout(toast);
  $("weekSetup").close(); renderPay();
};
$("weekLater").onclick = () => $("weekSetup").close();
$("changeWeek").onclick = openWeekSetup;

/* ---------- Tax year (6 April to 5 April, by pay date) ---------- */
const FIRST_PAY_MONTH = "2026-09";   // first payslip on the 23 August rates

// England, Wales and Northern Ireland, 2026/27. No pension or student loan.
function deductions(gross) {
  const allowance = Math.max(0, 12570 - Math.max(0, gross - 100000) / 2), taxable = Math.max(0, gross - allowance);
  const tax = 0.2 * Math.min(taxable, 37700) + 0.4 * Math.max(0, Math.min(taxable, 125140) - 37700) + 0.45 * Math.max(0, taxable - 125140);
  const ni = 0.08 * Math.max(0, Math.min(gross, 50270) - 12570) + 0.02 * Math.max(0, gross - 50270);
  return {tax, ni};
}

// Tap a total to open its before and after tax figures underneath. They stay open and can be copied.
const openRows = new Set();
function taxRow(tr, title, gross, overtime, taxed, extra = []) {
  const detail = tr.parentNode.insertRow(tr.sectionRowIndex + 1), cell = detail.insertCell(), box = el("div");
  detail.className = "detail"; cell.colSpan = 2; cell.append(box);
  const lines = ["Salary: " + gbp(gross - overtime), "Overtime: " + gbp(overtime), "Before tax: " + gbp(gross),
    "Income tax: about " + gbp(taxed.tax), "National Insurance: about " + gbp(taxed.ni), "After tax: about " + gbp(gross - taxed.tax - taxed.ni), ...extra];
  for (const text of lines) { const d = el("div", text); if (text.startsWith("After tax")) d.className = "total"; box.append(d); }
  box.append(copyButton([title, ...lines].join("\n")));
  const show = () => {
    const open = openRows.has(title);
    detail.hidden = !open; tr.setAttribute("aria-expanded", open);
  };
  const toggle = () => {
    if (!openRows.delete(title)) openRows.add(title);
    box.classList.add("opening");
    show();
  };
  tr.classList.add("expands"); tr.tabIndex = 0; tr.setAttribute("role", "button");
  tr.onclick = toggle;
  tr.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
  show();
}

function renderYtd(shifts, paidLeave) {
  const today = Pay.localDate(Date.now()), y = Number(today.slice(0, 4)) - (today.slice(5) < "04-06" ? 1 : 0);
  const c = cfg(), now = Pay.periodOf(today, c.settings);
  // Average overtime hours per worked week: since 23 August in the first year, then since 6 April.
  // In April there is too little to go on, so January to March is used.
  let from = y === 2026 ? "2026-08-23" : y + "-04-06", to = today;
  if (y > 2026 && today < y + "-05-01") { from = y + "-01-01"; to = y + "-04-05"; }
  const real = Pay.calculate(card.periods, c, paidLeave.filter(l => l.date <= today), otDays)
    .filter(x => x.date >= from && x.date <= to);
  const weeks = new Set(real.map(x => x.week)).size;
  const average = weeks ? real.filter(x => !x.otShift).reduce((n, x) => n + x.overtimeHours, 0) / weeks : 0;
  const saturday = c.settings.ot_rate === "week_night" && usualDays(today)?.includes(6);
  const ratesOn = d => c.rates[Object.keys(c.rates).sort().filter(f => f <= d).pop()];
  const otRate = d => Number(ratesOn(d)?.[saturday ? "ot_weekend_night" : "ot_weekday_night"] || 0);
  let slips = 0, estimated = 0, projected = 0, otSoFar = 0, otLater = 0;
  for (let i = 0; i < 12; i++) {
    const m = new Date(Date.UTC(y, 3 + i, 1)).toISOString().slice(0, 7);
    if (m < FIRST_PAY_MONTH) continue;
    const month = () => Pay.month(shifts, paidLeave, m, c, adjust[m] || 0);
    if (payslips[m]?.gross != null) { slips += payslips[m].gross; otSoFar += payslips[m].ot ?? month().brought; }
    else if (m < now) { const r = month(); estimated += r.expected; otSoFar += r.brought; }
    else if (m === now) { const r = month(); projected += r.expected; otLater += r.brought; }   // not paid yet
    else {
      const salary = Pay.salaryFor(m, c), ot = average * salary.count * otRate(Pay.periodRange(m, c.settings).to);
      projected += salary.total + ot; otLater += ot;
    }
  }
  // Twelve months on today's rates and the same average overtime.
  const yearSalary = 52 * Number(ratesOn(today)?.salary || 0), yearOt = 52 * average * otRate(today);
  const year = yearSalary + yearOt, full = deductions(year);
  // Part-year figures take the same share of tax as the full year.
  const share = g => year ? {tax: full.tax * g / year, ni: full.ni * g / year} : {tax: 0, ni: 0};
  const partNote = ["Taxed at the full-year average share."];
  $("ytdTitle").textContent = "Tax year " + y + "/" + String(y + 1).slice(2) + (y === 2026 ? ", since 23 August" : "");
  $("ytd").replaceChildren();
  row($("ytd"), ["Payslips entered (gross)", gbp(slips)]);
  row($("ytd"), ["Estimated, no payslip entered", gbp(estimated)]);
  const sofar = row($("ytd"), ["Year to date", gbp(slips + estimated)]);
  row($("ytd"), ["Projected, rest of tax year", gbp(projected)]);
  const total = slips + estimated + projected, end = row($("ytd"), ["Projected total", gbp(total)]);
  sofar.className = end.className = "total";
  taxRow(sofar, "Year to date", slips + estimated, otSoFar, share(slips + estimated), partNote);
  taxRow(end, "Projected total", total, otSoFar + otLater, share(total), partNote);
  if (yearSalary) {
    const tr = row($("ytd"), ["Full year at current pay", gbp(year)]);
    tr.className = "total";
    const keep = year > 100000 ? null : otRate(today) * (year > 50270 ? 0.58 : 0.72);
    taxRow(tr, "Full year at current pay", year, yearOt, full,
      ["About " + gbp((year - full.tax - full.ni) / 12) + " a month on average. 4-week pay months are lower."]
        .concat(keep ? ["Each extra overtime hour: about " + gbp(keep) + " after tax."] : []));
  }
  $("ytdNote").textContent = "Projection uses an average of " + average.toFixed(2) + " overtime hours a week. Tap a blue total for tax and take-home. "
    + "Tax is a guide: 2026/27 rates, not Scotland, no pension or student loan.";
}
