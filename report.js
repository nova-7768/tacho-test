// Query report: shown in the app, and as a PDF written directly (no libraries). Shares the page's variables and helpers.

// A very small PDF writer: A4 landscape, Helvetica, coloured text and table lines.
function pdfDoc() {
  const W = 842, H = 595, M = 36;
  const WIDTHS = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,
    278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,
    944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,
    278,556,500,722,500,500,500,334,260,334,584];
  const EXTRA = {"–": "\x96", "—": "\x97", "−": "-", "†": "\x86", "’": "\x92"};
  const encode = t => String(t).replace(/[^\x20-\x7e\xa0-\xff]/g, c => EXTRA[c] ?? "?");
  const width = (t, size, bold) => [...encode(t)].reduce((n, c) => n + (WIDTHS[c.charCodeAt(0) - 32] ?? 556), 0) * size / 1000 * (bold ? 1.07 : 1);
  const rgb = c => c.map(v => (v / 255).toFixed(3)).join(" ");
  const pages = [];
  let y;
  const newPage = () => { pages.push([]); y = M; };
  const out = s => pages.at(-1).push(s);
  const write = (t, x, base, size, bold, colour) => out("BT /F" + (bold ? 2 : 1) + " " + size + " Tf " + rgb(colour) + " rg " +
    x.toFixed(2) + " " + (H - base).toFixed(2) + " Td (" + encode(t).replace(/[\\()]/g, "\\$&") + ") Tj ET");

  // Splits text to fit a width, keeping any line breaks already in it.
  function wrap(t, max, size, bold) {
    return String(t).split("\n").flatMap(part => {
      const lines = [""];
      for (const word of part.split(" ")) {
        const next = lines.at(-1) ? lines.at(-1) + " " + word : word;
        if (lines.at(-1) && width(next, size, bold) > max) lines.push(word); else lines[lines.length - 1] = next;
      }
      return lines;
    });
  }

  newPage();
  return {
    inner: W - 2 * M,
    room: h => y + h <= H - M - 14,
    page: newPage,
    space: h => { y += h; },
    text(t, {size = 9, bold = false, colour = [20, 20, 25], after = 3} = {}) {
      for (const line of wrap(t, W - 2 * M, size, bold)) {
        if (!this.room(size + after)) newPage();
        y += size; write(line, M, y, size, bold, colour); y += after;
      }
    },
    // cells: text, or {t, colour, bold}. Returns the row height without drawing when measure is true.
    row(widths, cells, {head = false, fill = null, measure = false} = {}) {
      const size = 8, lead = 10;
      const done = cells.map((c, i) => {
        const cell = c && typeof c === "object" ? c : {t: c};
        const bold = head || cell.bold;
        return {bold, colour: cell.colour || [20, 20, 25], lines: wrap(cell.t ?? "", widths[i] - 8, size, bold)};
      });
      const height = Math.max(...done.map(c => c.lines.length)) * lead + 6;
      if (measure) return height;
      let x = M;
      const total = widths.reduce((a, b) => a + b, 0);
      if (fill) out(rgb(fill) + " rg " + M + " " + (H - y - height) + " " + total + " " + height + " re f");
      done.forEach((c, i) => {
        c.lines.forEach((line, n) => write(line, x + 4, y + 10 + n * lead, size, c.bold, c.colour));
        x += widths[i];
      });
      y += height;
      out("0.5 w " + rgb([205, 200, 218]) + " RG " + M + " " + (H - y) + " m " + (M + total) + " " + (H - y) + " l S");
      return height;
    },
    // A table with its header repeated if it runs onto another page.
    table(widths, head, rows, headFill = [238, 234, 248]) {
      const header = () => this.row(widths, head, {head: true, fill: headFill});
      if (!this.room(this.row(widths, head, {head: true, measure: true}) + (rows.length ? this.row(widths, rows[0], {measure: true}) : 0))) newPage();
      header();
      for (const cells of rows) {
        if (!this.room(this.row(widths, cells, {measure: true}))) { newPage(); header(); }
        this.row(widths, cells);
      }
      y += 8;
    },
    bytes(footer) {
      pages.forEach((p, i) => {
        const keep = pages.at(-1);
        pages[pages.length - 1] = p;
        write(footer + "   Page " + (i + 1) + " of " + pages.length, M, H - 20, 7, false, [110, 110, 120]);
        pages[pages.length - 1] = keep;
      });
      const font = name => "<< /Type /Font /Subtype /Type1 /BaseFont /" + name + " /Encoding /WinAnsiEncoding >>";
      const objects = ["<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Count " + pages.length + " /Kids [" + pages.map((p, i) => (5 + i * 2) + " 0 R").join(" ") + "] >>",
        font("Helvetica"), font("Helvetica-Bold")];
      pages.forEach((p, i) => {
        const stream = p.join("\n");
        objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (6 + i * 2) + " 0 R >>",
          "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream");
      });
      let file = "%PDF-1.4\n";
      const at = objects.map((o, i) => { const start = file.length; file += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; return start; });
      const xref = file.length;
      file += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n" + at.map(n => String(n).padStart(10, "0") + " 00000 n \n").join("")
        + "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
      return Uint8Array.from(file, c => c.charCodeAt(0));
    }
  };
}

const GREEN = [21, 115, 60], RED = [180, 30, 40], INK = [20, 20, 25];
// Green above the target, red below, ordinary black when exactly on it.
const against = (hours, target) => hours > target ? GREEN : hours < target ? RED : INK;

// Card records only: no projected shifts.
function buildReport(pdf = pdfDoc()) {
  const {month, actual: result, shifts, leave: marked} = current;
  const c = cfg(), std = c.settings.standard_hours, prev = Pay.previousMonth(month);
  const monthName = m => m.slice(5) + "/" + m.slice(0, 4);
  const heading = t => { if (!pdf.room(60)) pdf.page(); pdf.space(6); pdf.text(t, {size: 12, bold: true, colour: [76, 40, 130], after: 6}); };

  pdf.text("Pay query: " + monthName(month), {size: 17, bold: true, colour: [76, 40, 130], after: 8});
  pdf.text("Unofficial estimate from driver card records. Made " + ukDate(Pay.localDate(Date.now())) + ". Amounts are before tax.");
  pdf.text("Day rate " + String(c.settings.night_end).padStart(2, "0") + ":00 to " + c.settings.night_start + ":00, night rate otherwise.", {after: 8});

  const logged = payslips[month]?.gross != null ? payslips[month] : null;
  const strong = t => ({t, bold: true});
  pdf.table([250, 70, 90], ["Item", "Hours", "Amount"], [
    ...(result.salary ? [["Basic salary, " + result.salaryWeeks + " weeks", "", gbp(result.salary)]]
      : ["basic_day", "basic_night"].map(k => [BAND_NAMES[k], result.split[k].h.toFixed(2), gbp(result.split[k].p)])),
    ...(result.adjust ? [["Adjustments", "", gbp(result.adjust)]] : []),
    ...["ot_day", "ot_night"].map(k => [BAND_NAMES[k] + " (worked " + monthName(prev) + ")", result.broughtSplit[k].h.toFixed(2), gbp(result.broughtSplit[k].p)]),
    ...(result.salary ? [] : [["Leave", "", gbp(result.leave)]]),
    [strong("Estimated gross (card records only)"), "", strong(gbp(result.expected))],
    ...(logged ? [["Payslip gross", "", gbp(logged.gross)], [strong("Payslip minus estimate"), "", strong(gbp(logged.gross - result.expected))]] : [])]);

  heading("Weekly breakdown");
  if (result.salary) pdf.text("Basic is paid as a weekly salary. Basic amounts below are at hourly rates, for information.");
  pdf.text("Weeks touching " + monthName(prev) + " (its overtime is paid this month) and " + monthName(month) + ". "
    + "Green: over " + std + " hours in a shift, or over the weekly target. Red: under. Black: exactly on it.", {after: 6});

  const widths = [56, 62, 62, 46, 38, 80, 80, 80, 80, 186];
  const head = ["Date", "Recorded", "Paid as", "Day type", "Paid h", ...Object.values(BAND_NAMES), "Note"];
  const cell = (x, k) => x.noRates ? "no rate" : x.split[k].h
    ? x.split[k].h.toFixed(2) + " h × £" + x.split[k].rate.toFixed(2) + "\n£" + x.split[k].p.toFixed(2) : "";
  const inRange = d => [month, prev].includes(Pay.periodOf(d, c.settings));
  const weeks = Pay.weeks(shifts, marked, c).filter(w => w.dates.some(inRange));
  if (!weeks.length) pdf.text("No shifts stored.");

  for (const w of weeks) {
    const rows = [
      ...w.shifts.map(x => ({date: x.date, cells: [dayName(x.date) + " " + dm(x.date),
        clock.format(x.rawStart) + "–" + clock.format(x.rawEnd), clock.format(x.start) + "–" + clock.format(x.end),
        x.dayType === "weekend" ? "Weekend" : "Weekday",
        {t: x.hours.toFixed(2), bold: true, colour: x.otShift ? INK : against(x.hours, std)},
        ...Object.keys(BAND_NAMES).map(k => cell(x, k)),
        [x.toppedUp ? "Includes " + x.toppedUp.toFixed(2) + " h top-up" : "", x.otShift ? "Overtime shift" : "",
          x.cancelledHours ? x.cancelledHours.toFixed(2) + " h overtime used to make up short shifts" : "",
          x.borderline ? "Near rounding point" : "", inRange(x.date) ? "" : "Other month, shown to complete the week"].filter(Boolean).join(". ")]})),
      ...w.leave.map(l => ({date: l.date, cells: [dayName(l.date) + " " + dm(l.date), l.type, "", "", "", "", "", "", "",
        "Leave pay " + gbp(Number(l.amount || 0))]}))
    ].sort((a, b) => a.date.localeCompare(b.date)).map(r => r.cells);

    // Keep a week on one page where it fits.
    const need = 34 + [head, ...rows].reduce((n, r, i) => n + pdf.row(widths, r, {head: !i, measure: true}), 0);
    if (!pdf.room(need) && need < 480) pdf.page();
    pdf.text(w.first === w.last ? "Week of " + ukDate(w.first) : "Week " + ukDate(w.first) + " to " + ukDate(w.last), {size: 10, bold: true, after: 4});
    pdf.table(widths, head, rows);
    pdf.space(-5);
    if (w.shifts.length) {
      const diff = w.counted - w.target;
      pdf.text("Hours towards the week: " + w.counted.toFixed(2) + " of " + w.target.toFixed(2)
        + (diff > 0 ? " (" + diff.toFixed(2) + " over)" : diff < 0 ? " (" + (-diff).toFixed(2) + " under)" : "")
        + (w.otShiftHours ? ". Overtime shifts: " + w.otShiftHours.toFixed(2) + " h" : ""), {bold: true, colour: against(w.counted, w.target)});
    } else pdf.text("On leave. No shifts.", {bold: true});
    const money = v => w.noRates ? "incomplete" : gbp(v);
    pdf.text("Basic " + money(w.basicPay) + "   Overtime " + money(w.otPay) + "   Leave " + gbp(w.leavePay) + "   Week total " + money(w.earned), {after: 14});
  }

  heading("Rates used (£ per hour)");
  const froms = Object.keys(c.rates).sort();
  pdf.table([220, ...froms.map(() => Math.min(100, 550 / froms.length))], ["Rate", ...froms.map(f => "From " + ukDate(f))],
    Object.entries(RATE_NAMES).map(([k, name]) => [name, ...froms.map(f => c.rates[f][k]?.toFixed(2) ?? "")]));
  heading("Rules used");
  pdf.table([260, 200], ["Rule", "Value"], Object.entries(RULES).filter(([k]) => !k.startsWith("projection") && !(c.settings.ot_mode === "daily" && (k === "weekly_hours" || k.startsWith("reduce_")))).map(([k, name]) => [name, CHOICES[k]?.[c.settings[k]] ?? c.settings[k] ?? ""]));
  return pdf.bytes("Pay query " + monthName(month) + ". Unofficial estimate.");
}

// The same report as page elements, so it can be read in the app and saved with the browser's own print or PDF option.
// It has the same methods as pdfDoc; the page-layout ones have nothing to do here.
function htmlDoc() {
  const root = el("div");
  const css = c => "rgb(" + c.join(",") + ")";
  return {
    inner: 0, room: () => true, page: () => {}, space: () => {}, row: () => 0,
    text(t, {size = 9, bold = false, colour} = {}) {
      const p = el(size >= 17 ? "h2" : size >= 10 ? "h3" : "p", t);
      if (bold) p.style.fontWeight = "700";
      if (colour) p.style.color = css(colour);
      root.append(p);
    },
    table(widths, head, rows) {
      const box = el("div"), table = el("table");
      box.className = "scroll";
      if (head.length > 4) table.className = "wide";
      const add = (cells, tag) => {
        const tr = el("tr");
        for (const c of cells) {
          const cell = c && typeof c === "object" ? c : {t: c};
          const td = el(tag, String(cell.t ?? ""));
          if (cell.bold) td.style.fontWeight = "700";
          if (cell.colour) td.style.color = css(cell.colour);
          tr.append(td);
        }
        table.append(tr);
      };
      add(head, "th");
      for (const cells of rows) add(cells, "td");
      box.append(table);
      root.append(box);
    },
    bytes: () => root
  };
}

function showReport() {
  if (!current) return;
  $("reportBody").replaceChildren(buildReport(htmlDoc()));
  // Opened from a home screen icon there is no browser menu, and Firefox can't save files.
  $("homeNote").hidden = !matchMedia("(display-mode: standalone), (display-mode: minimal-ui), (display-mode: fullscreen)").matches;
  history.pushState({report: true}, "");   // so the phone's back button closes the report
  document.body.classList.add("reporting");
  $("reportView").hidden = false;
  scrollTo(0, 0);
}
function closeReport() {
  document.body.classList.remove("reporting");
  $("reportView").hidden = true;
  $("reportBody").textContent = "";
}
addEventListener("popstate", closeReport);

$("report").onclick = showReport;
$("reportClose").onclick = () => history.back();
$("reportDownload").onclick = () => {
  if (current) download("pay-query-" + current.month + ".pdf", buildReport(), "application/pdf");
};
