// Calendar days: hold (touch) or hover (mouse) shows that day's pay; a tap opens the mark menu.
// Shares the page's variables and helpers from index.html.
const HOLD_MS = 350;

let dayData = {};
function dayInfo(date, found, off, box = $("dayPop")) {
  box.textContent = "";
  box.append(el("b", dayName(date) + " " + dm(date)));
  const line = (text, cls) => { const d = el("div", text); if (cls) d.className = cls; box.append(d); };
  let total = 0, overtime = 0, unpriced = false;
  for (const x of found) {
    line(clock.format(x.start) + "–" + clock.format(x.end) + " · " + x.hours.toFixed(2) + "h worked"
      + (x.otShift ? " · OT shift" : "") + (x.projected ? " · guess" : ""));
    if (x.noRates) { unpriced = true; line("No pay rate for this date", "soft"); continue; }
    for (const [key, name] of Object.entries(BAND_NAMES))
      if (x.split[key].h) line(name + ": " + hp(x.split[key]));
    if (x.cancelledHours) line(x.cancelledHours.toFixed(2) + "h overtime used to make up short shifts", "soft");
    if (x.borderline && !x.projected) line("Close to a rounding point", "soft");
    if (x.toppedUp) line("Includes " + x.toppedUp.toFixed(2) + "h top-up", "soft");
    total += x.standardPay + x.overtimePay;
    overtime += x.overtimePay;
  }
  if (off) {
    line(off.type + (off.amount ? ": " + gbp(off.amount) : ": no pay amount set"));
    total += off.amount;
  }
  if (!found.length && !off) line("No pay for this day", "soft");
  else if (!unpriced) line((found.some(x => x.projected) ? "Projected: " : "Day total: ") + gbp(total), "total");
  if (overtime) line("Overtime is paid the following month", "soft");
}

// Above the day, so a finger doesn't cover it. Goes below only if there is no room above.
function showDayPop(cell, date, found, off) {
  dayInfo(date, found, off);
  placePop(cell);
}
function placePop(anchor) {
  const pop = $("dayPop");
  pop.hidden = false;
  const at = anchor.getBoundingClientRect(), size = pop.getBoundingClientRect();
  const left = Math.min(Math.max(8, at.left + at.width / 2 - size.width / 2), document.documentElement.clientWidth - size.width - 8);
  const above = at.top - size.height - 10;
  pop.style.left = left + "px";
  pop.style.top = (above >= 8 ? above : at.bottom + 10) + "px";
}
const hideDayPop = () => { $("dayPop").hidden = true; };

function openDayMenu(date) {
  hideDayPop();
  const current = markOf(date);
  $("dayTitle").textContent = dayName(date) + " " + dm(date);
  $("dayChoices").replaceChildren(...["", ...markTypes(date)].map(type => {
    const b = el("button", type || "Normal");
    b.setAttribute("aria-pressed", type === current);
    b.onclick = () => { $("dayDlg").close(); markDay(date, type); };
    return b;
  }));
  renderSheet(date);
  renderQuery(date);
  const [found, off] = dayData[date] || [[], undefined], pay = $("dayPay");
  pay.replaceChildren();
  if (found.length || off) {
    dayInfo(date, found, off, pay);
    pay.append(copyButton([...pay.children].map(x => x.textContent).join("\n")));
  }
  $("dayDlg").showModal();
}

// Press and hold (touch) or hover (mouse).
function holdEvents(cell, show) {
  let timer, held = false, startX, startY;
  const stop = () => { clearTimeout(timer); hideDayPop(); };
  cell.addEventListener("touchstart", e => {
    held = false;
    ({clientX: startX, clientY: startY} = e.touches[0]);
    clearTimeout(timer);
    timer = setTimeout(() => { held = true; show(); }, HOLD_MS);
  }, {passive: true});
  cell.addEventListener("touchmove", e => {
    const t = e.touches[0];
    if (!held && Math.hypot(t.clientX - startX, t.clientY - startY) > 10) clearTimeout(timer);   // it's a scroll
    if (held) e.preventDefault();
  }, {passive: false});
  cell.addEventListener("touchend", e => { stop(); if (held) e.preventDefault(); });   // no menu after a hold
  cell.addEventListener("touchcancel", stop);
  cell.addEventListener("contextmenu", e => e.preventDefault());

  cell.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") show(); });
  cell.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hideDayPop(); });
}

function dayEvents(cell, date, found, off) {
  holdEvents(cell, () => showDayPop(cell, date, found, off));

  cell.tabIndex = 0;
  cell.setAttribute("role", "button");
  cell.dataset.date = date;
  const said = new Intl.DateTimeFormat("en-GB", {weekday: "long", day: "numeric", month: "long", timeZone: "UTC"}).format(new Date(date + "T12:00Z"));
  const hours = found.reduce((t, x) => t + x.hours, 0);
  cell.setAttribute("aria-label", [said,
    found.length ? hours.toFixed(2) + " hours, " + (found.some(x => x.projected) ? "a guess" : otDays.includes(date) ? "" : hours > cfg().settings.standard_hours ? "over a full shift" : hours < cfg().settings.standard_hours ? "under" : "full shift").replace(/, $/, "") : "no shift",
    off?.type, otDays.includes(date) ? "overtime shift" : "", needsAnswer(date, workedDates()) ? "needs an answer" : ""].filter(Boolean).join(", "));
  cell.addEventListener("click", () => openDayMenu(date));
  cell.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDayMenu(date); } });
}

addEventListener("scroll", hideDayPop, {passive: true});
