// Moving between months (arrows, swipe, picker), copying, and the headline total. Shares the page's variables.
const monthLabel = (m, opts = {month: "long", year: "numeric"}) => new Intl.DateTimeFormat("en-GB", {...opts, timeZone: "UTC"}).format(new Date(m + "-01T12:00Z"));
const addMonths = (m, n) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function showMonthName() { $("monthName").textContent = monthLabel($("month").value) + " ▾"; }

function setMonth(m) {
  const old = $("month").value;
  if (![...$("month").options].some(o => o.value === m)) $("month").add(new Option(m, m));
  $("month").value = m;
  $("gross").blur();
  showMonthName();
  renderPay();
  if (m === old || calm()) return;
  const box = $("swipe");
  box.classList.remove("fromLeft", "fromRight");
  void box.offsetWidth;   // restarts the animation
  box.classList.add(m > old ? "fromRight" : "fromLeft");
}
$("prevMonth").onclick = () => setMonth(addMonths($("month").value, -1));
$("nextMonth").onclick = () => setMonth(addMonths($("month").value, 1));

/* ---------- Swipe: the calendar follows the finger, and changes month only if dragged far enough ---------- */
let drag = null;
$("swipe").addEventListener("touchstart", e => {
  drag = e.touches.length === 1 ? {x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, side: null} : null;
}, {passive: true});
$("swipe").addEventListener("touchmove", e => {
  if (!drag || !$("dayPop").hidden) return;   // holding a day is not a swipe
  const dx = e.touches[0].clientX - drag.x, dy = e.touches[0].clientY - drag.y;
  if (drag.side === null && Math.hypot(dx, dy) > 10) drag.side = Math.abs(dx) > Math.abs(dy);
  if (!drag.side) return;
  drag.dx = dx;
  $("swipe").style.transition = "none";
  $("swipe").style.transform = "translateX(" + dx + "px)";
}, {passive: true});
function endDrag(e) {
  if (!drag) return;
  const {dx, side} = drag, box = $("swipe");
  drag = null;
  if (!side) return;
  e.preventDefault();
  box.style.transition = "";
  box.style.transform = "";
  if (e.type === "touchend" && Math.abs(dx) > box.offsetWidth * 0.3) setMonth(addMonths($("month").value, dx < 0 ? 1 : -1));
}
$("swipe").addEventListener("touchend", endDrag);
$("swipe").addEventListener("touchcancel", endDrag);

/* ---------- Month picker, by tax year (April to March) ---------- */
let pickedYear;
const taxYearOf = m => Number(m.slice(0, 4)) - (Number(m.slice(5)) < 4 ? 1 : 0);
function fillPicker() {
  $("pickYear").textContent = "Tax year " + pickedYear + "/" + String(pickedYear + 1).slice(2);
  $("pickGrid").replaceChildren(...Array.from({length: 12}, (_, i) => {
    const m = addMonths(pickedYear + "-04", i), b = el("button", monthLabel(m, {month: "short", year: "2-digit"}));
    b.setAttribute("aria-pressed", m === $("month").value);
    b.onclick = () => { $("pickDlg").close(); setMonth(m); };
    return b;
  }));
}
$("monthName").onclick = () => { pickedYear = taxYearOf($("month").value); fillPicker(); $("pickDlg").showModal(); };
$("prevYear").onclick = () => { pickedYear--; fillPicker(); };
$("nextYear").onclick = () => { pickedYear++; fillPicker(); };

/* ---------- Copy ---------- */
function copyButton(text) {
  const b = el("button", "Copy");
  b.type = "button"; b.className = "copy";
  b.onclick = async e => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; }
    catch { b.textContent = "Select the text to copy"; }
    setTimeout(() => { b.textContent = "Copy"; }, 1500);
  };
  return b;
}

/* ---------- Headline total counts briefly to its new value ---------- */
let shownTotal = null, counting = 0;
function showTotal(value) {
  const from = shownTotal, out = $("headline"), start = performance.now();
  shownTotal = value;
  cancelAnimationFrame(counting);
  if (from === null || from === value || calm()) { out.textContent = gbp(value); return; }
  const step = now => {
    const t = Math.min(1, Math.max(0, (now - start) / 250));
    out.textContent = gbp(from + (value - from) * t);
    if (t < 1) counting = requestAnimationFrame(step);
  };
  counting = requestAnimationFrame(step);
}
