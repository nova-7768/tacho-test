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
  $("queries").textContent = n ? n + " day(s) marked ? in the calendar need an answer. Tap each one." : "";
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
  store.set("week", normalWeek);
  $("weekSetup").close(); renderPay();
};
$("weekLater").onclick = () => $("weekSetup").close();
$("changeWeek").onclick = openWeekSetup;

/* ---------- Tax year (6 April to 5 April, by pay date) ---------- */
const FIRST_PAY_MONTH = "2026-09";   // first payslip on the 23 August rates

function renderYtd(shifts, paidLeave) {
  const today = Pay.localDate(Date.now()), y = Number(today.slice(0, 4)) - (today.slice(5) < "04-06" ? 1 : 0);
  const c = cfg(), now = Pay.periodOf(today, c.settings);
  // Average overtime hours per worked week since the 23 August rates, from the card only.
  const real = Pay.calculate(card.periods, c, paidLeave.filter(l => l.date <= today), otDays)
    .filter(x => x.date >= "2026-08-23" && x.date <= today);
  const weeks = new Set(real.map(x => x.week)).size;
  const average = weeks ? real.filter(x => !x.otShift).reduce((n, x) => n + x.overtimeHours, 0) / weeks : 0;
  const saturday = c.settings.ot_rate === "week_night" && usualDays(today)?.includes(6);
  let slips = 0, estimated = 0, projected = 0;
  for (let i = 0; i < 12; i++) {
    const m = new Date(Date.UTC(y, 3 + i, 1)).toISOString().slice(0, 7);
    if (m < FIRST_PAY_MONTH) continue;
    if (payslips[m]?.gross != null) slips += payslips[m].gross;
    else if (m < now) estimated += Pay.month(shifts, paidLeave, m, c, adjust[m] || 0).expected;
    else if (m === now) projected += Pay.month(shifts, paidLeave, m, c, adjust[m] || 0).expected;   // not paid yet
    else {
      const salary = Pay.salaryFor(m, c), end = Pay.periodRange(m, c.settings).to;
      const rates = c.rates[Object.keys(c.rates).sort().filter(f => f <= end).pop()];
      const rate = Number(rates?.[saturday ? "ot_weekend_night" : "ot_weekday_night"] || 0);
      projected += salary.total + average * salary.count * rate;
    }
  }
  $("ytdTitle").textContent = "Tax year " + y + "/" + String(y + 1).slice(2) + (y === 2026 ? ", since 23 August" : "");
  $("ytd").replaceChildren();
  row($("ytd"), ["Payslips entered (gross)", gbp(slips)]);
  row($("ytd"), ["Estimated, no payslip entered", gbp(estimated)]);
  row($("ytd"), ["Year to date", gbp(slips + estimated)]).className = "total";
  row($("ytd"), ["Projected, rest of tax year", gbp(projected)]);
  row($("ytd"), ["Projected total", gbp(slips + estimated + projected)]).className = "total";
  $("ytdNote").textContent = "Projection uses an average of " + average.toFixed(2) + " overtime hours a week.";
}
