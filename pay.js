// Pay rules. Pure functions: activity periods + config + leave in, monthly figures out.
(function (root) {
  const SLOT = 15 * 60000, HOUR = 3600000, DAY = 86400000, TZ = "Europe/London";
  const dayFmt = new Intl.DateTimeFormat("en-CA", {timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"});
  const hourFmt = new Intl.DateTimeFormat("en-GB", {timeZone: TZ, hour: "2-digit", hourCycle: "h23"});
  const localDate = t => dayFmt.format(t);
  const onDuty = k => k === "Driving" || k === "Work" || k === "Availability";

  // Shared defaults, with this user's changes laid over the top.
  function merge(shared, mine) {
    const rates = {};
    for (const src of [shared.rates, mine.rates || {}])
      for (const [from, set] of Object.entries(src)) rates[from] = {...rates[from], ...set};
    return {settings: {...shared.settings, ...mine.settings}, rates};
  }

  function ratesFor(cfg, date) {
    const from = Object.keys(cfg.rates).filter(d => d <= date).sort().pop();
    if (!from) throw new Error("No pay rates cover " + date + ". Check Settings.");
    return cfg.rates[from];
  }

  const snap = (t, mode) => SLOT * (mode === "floor" ? Math.floor(t / SLOT)
    : mode === "ceil" ? Math.ceil(t / SLOT) : Math.floor(t / SLOT + 0.5));
  function borderline(t, mode) {
    const offset = (t % SLOT) / 60000;
    return (mode === "nearest" ? Math.abs(offset - 7.5) : Math.min(offset, 15 - offset)) <= 2;
  }

  function buildShifts(periods, s) {
    const shifts = [];
    for (const p of periods.filter(p => onDuty(p.kind) && !p.open)) {
      const last = shifts[shifts.length - 1];
      if (last && p.start - last.rawEnd < s.daily_rest_hours * HOUR) last.rawEnd = Math.max(last.rawEnd, p.end);
      else shifts.push({rawStart: p.start, rawEnd: p.end});
    }
    return shifts;
  }

  // One shift: paid 15-minute slots after the break.
  function slotShift(shift, periods, cfg) {
    const s = cfg.settings, start = snap(shift.rawStart, s.snap_mode), end = snap(shift.rawEnd, s.snap_mode);
    const slots = [];
    for (let t = start; t < end; t += SLOT) {
      const h = Number(hourFmt.format(t));
      slots.push({t, band: h >= s.night_end && h < s.night_start ? "day" : "night"});
    }
    const need = Math.min(Math.floor(s.break_minutes / 15), slots.length), out = new Set();
    const take = list => { for (const i of list) if (out.size < need) out.add(i); };
    const all = slots.map((_, i) => i);
    if (s.break_mode === "actual_rest") {
      const rests = periods.filter(p => !onDuty(p.kind) &&
        Math.min(p.end, shift.rawEnd) - Math.max(p.start, shift.rawStart) >= SLOT)
        .sort((a, b) => (b.end - b.start) - (a.end - a.start));
      for (const r of rests) take(all.filter(i =>
        Math.min(r.end, slots[i].t + SLOT) - Math.max(r.start, slots[i].t) >= SLOT / 2));
    }
    if (s.break_mode !== "earliest") take(all.filter(i => slots[i].band === "day"));
    take(all);
    const date = localDate(shift.rawStart), weekday = new Date(date + "T12:00Z").getUTCDay();
    return {...shift, start, end, date, month: date.slice(0, 7),
      dayType: weekday === 6 ? "sat" : weekday === 0 ? "sun" : "weekday",
      paid: slots.filter((_, i) => !out.has(i)),
      borderline: borderline(shift.rawStart, s.snap_mode) || borderline(shift.rawEnd, s.snap_mode)};
  }

  // A weekly rest ends the week. Marked leave days don't count towards that rest.
  function newWeek(prev, next, leaveDates, s) {
    const between = [];
    for (let t = Date.parse(prev.date + "T12:00Z") + DAY; t < Date.parse(next.date + "T12:00Z"); t += DAY)
      between.push(new Date(t).toISOString().slice(0, 10));
    if (between.some(d => leaveDates.has(d))) return between.some(d => !leaveDates.has(d));
    return next.rawStart - prev.rawEnd >= s.weekly_rest_hours * HOUR;
  }

  function calculate(periods, cfg, leave) {
    const s = cfg.settings, leaveDates = new Set(leave.map(l => l.date));
    const std = Math.round(s.standard_hours * 4);
    const shifts = buildShifts(periods, s).map(x => slotShift(x, periods, cfg)).filter(x => x.paid.length);
    const weeks = [];
    for (const sh of shifts) {
      const week = weeks[weeks.length - 1];
      if (week && !newWeek(week[week.length - 1], sh, leaveDates, s)) week.push(sh); else weeks.push([sh]);
    }
    weeks.forEach((week, number) => {
      // Time short of the standard day is taken out of the week's earliest overtime.
      let absorb = s.guarantee ? week.reduce((n, x) => n + Math.max(0, std - x.paid.length), 0) : 0;
      for (const sh of week) {
        const rates = ratesFor(cfg, sh.date);
        const rate = band => {
          const v = Number(rates[sh.dayType + "_" + band]);
          if (!(v >= 0)) throw new Error("A pay rate is missing. Check Settings.");
          return v;
        };
        const normal = sh.paid.slice(0, std), over = sh.paid.slice(std);
        let standardPay = normal.reduce((n, x) => n + rate(x.band) / 4, 0);
        const topUp = s.guarantee ? Math.max(0, std - normal.length) : 0;
        const main = sh.paid.filter(x => x.band === "night").length * 2 >= sh.paid.length ? "night" : "day";
        standardPay += topUp * rate(s.topup_band === "shift" ? main : s.topup_band) / 4;
        const used = Math.min(absorb, over.length);
        absorb -= used;
        Object.assign(sh, {week: number, standardHours: (normal.length + topUp) / 4,
          overtimeHours: (over.length - used) / 4, absorbedHours: used / 4, standardPay,
          overtimePay: (over.length - used) / 4 * rate("night") * s.ot_multiplier});
      }
    });
    return shifts;
  }

  const previousMonth = m => new Date(Date.parse(m + "-01T12:00Z") - DAY).toISOString().slice(0, 7);
  const pennies = x => Math.round((x + 1e-9) * 100) / 100;

  function month(shifts, leave, m) {
    const mine = shifts.filter(x => x.month === m), before = shifts.filter(x => x.month === previousMonth(m));
    const sum = (list, key) => list.reduce((n, x) => n + Number(x[key] || 0), 0);
    const standard = sum(mine, "standardPay"), brought = sum(before, "overtimePay");
    const leavePay = sum(leave.filter(l => l.date.startsWith(m)), "amount");
    return {shifts: mine, standard: pennies(standard), brought: pennies(brought), leave: pennies(leavePay),
      expected: pennies(standard + brought + leavePay), carried: pennies(sum(mine, "overtimePay"))};
  }

  const api = {merge, calculate, month, previousMonth, localDate};
  root.Pay = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
