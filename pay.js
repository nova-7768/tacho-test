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
    return from ? cfg.rates[from] : null;
  }

  const snap = (t, mode) => SLOT * (mode === "floor" ? Math.floor(t / SLOT)
    : mode === "ceil" ? Math.ceil(t / SLOT) : Math.floor(t / SLOT + 0.5));
  function borderline(t, mode) {
    const offset = (t % SLOT) / 60000;
    return (mode === "nearest" ? Math.abs(offset - 7.5) : Math.min(offset, 15 - offset)) <= 2;
  }

  // Rounding up: only flag a finish just past a quarter, not one exactly on it.
  function endBorderline(t, mode) {
    const offset = (t % SLOT) / 60000;
    return mode === "ceil" ? offset > 0 && offset <= 2 : borderline(t, mode);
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

  // Pay periods: each ends on its cut-off (3rd Friday unless overridden) and is named after that month.
  const addDays = (d, n) => new Date(Date.parse(d + "T12:00Z") + n * DAY).toISOString().slice(0, 10);
  const nextMonth = m => addDays(m + "-28", 5).slice(0, 7);
  function cutoff(m, s) {
    const day = new Date(m + "-01T12:00Z").getUTCDay();
    return s.cutoffs?.[m] || addDays(m + "-01", (5 - day + 7) % 7 + 14);
  }
  function periodOf(date, s) {
    const m = date.slice(0, 7);
    return s.pay_period === "third_friday" && date > cutoff(m, s) ? nextMonth(m) : m;
  }
  function periodRange(m, s) {
    if (s.pay_period !== "third_friday") return {from: m + "-01", to: addDays(nextMonth(m) + "-01", -1)};
    return {from: addDays(cutoff(previousMonth(m), s), 1), to: cutoff(m, s)};
  }
  // Weekly salary for each week ending in the period.
  function salaryFor(m, cfg) {
    let total = 0, count = 0;
    if (cfg.settings.pay_period !== "third_friday") return {total, count};
    const {from, to} = periodRange(m, cfg.settings);
    for (let d = to; d >= from; d = addDays(d, -7)) {
      const v = Number(ratesFor(cfg, d)?.salary || 0);
      if (v) { total += v; count++; }
    }
    return {total: pennies(total), count};
  }

  // One shift: paid 15-minute slots after the break.
  function slotShift(shift, periods, cfg) {
    const s = cfg.settings, endMode = s.end_snap_mode || "ceil";
    const start = snap(shift.rawStart, s.snap_mode), end = snap(shift.rawEnd, endMode);
    const slots = [];
    for (let t = start; t < end; t += SLOT) {
      const h = Number(hourFmt.format(t));
      slots.push({t, band: h >= s.night_end && h < s.night_start ? "day" : "night"});
    }
    // Unpaid break by shift length before the break: none up to 6h, the full break above.
    const total = slots.length / 4, fullFrom = s.full_day_from ?? 6;
    const minutes = total <= fullFrom ? 0 : s.break_minutes;
    const need = Math.min(Math.floor(minutes / 15), slots.length), out = new Set();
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
    return {...shift, start, end, date, month: periodOf(date, s),
      dayType: weekday === 6 || weekday === 0 ? "weekend" : "weekday",
      paid: slots.filter((_, i) => !out.has(i)),
      fullDay: total >= fullFrom,   // long enough to be paid as a standard day
      borderline: borderline(shift.rawStart, s.snap_mode) || endBorderline(shift.rawEnd, endMode)};
  }

  const sundayOf = date => {
    const d = new Date(date + "T12:00Z");
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    return d.toISOString().slice(0, 10);
  };

  // Runs of marked days long enough to be a whole week off. Returns {date: first date of its run}.
  function leaveBlocks(leaveDates, s) {
    const need = s.full_week_leave_days ?? 5, out = {};
    const shiftDay = (d, n) => new Date(Date.parse(d + "T12:00Z") + n * DAY).toISOString().slice(0, 10);
    for (const first of leaveDates) {
      if (leaveDates.has(shiftDay(first, -1))) continue;
      const run = [first];
      while (leaveDates.has(shiftDay(run.at(-1), 1))) run.push(shiftDay(run.at(-1), 1));
      if (s.week_mode !== "sunday" && run.length >= need) for (const d of run) out[d] = first;
    }
    return out;
  }

  // A weekly rest ends the week. Marked leave days don't count towards that rest.
  function newWeek(prev, next, leaveDates, s) {
    if (s.week_mode === "sunday") return sundayOf(prev.date) !== sundayOf(next.date);
    const between = [];
    for (let t = Date.parse(prev.date + "T12:00Z") + DAY; t < Date.parse(next.date + "T12:00Z"); t += DAY)
      between.push(new Date(t).toISOString().slice(0, 10));
    const blocks = leaveBlocks(leaveDates, s);
    if (between.some(d => blocks[d])) return true;          // a week off separates them
    if (between.some(d => leaveDates.has(d))) return between.some(d => !leaveDates.has(d));
    return next.rawStart - prev.rawEnd >= s.weekly_rest_hours * HOUR;
  }

  // Which pay week each marked leave day belongs to. weeks = arrays of shifts.
  function attach(weeks, leave, s) {
    const noon = d => Date.parse(d + "T12:00Z"), per = weeks.map(() => []), loose = {};
    const blocks = leaveBlocks(new Set(leave.map(l => l.date)), s);
    for (const l of leave) {
      const t = noon(l.date);
      if (blocks[l.date]) { (loose[blocks[l.date]] ??= []).push(l); continue; }   // a week of its own
      const gap = weeks.map(w => {
        if (s.week_mode === "sunday") return sundayOf(w[0].anchor || w[0].date) === sundayOf(l.date) ? 0 : Infinity;
        const a = noon(w[0].date), b = noon(w.at(-1).date);
        return t < a ? a - t : t > b ? t - b : 0;
      });
      const best = gap.indexOf(Math.min(...gap));
      if (best >= 0 && gap[best] <= 3 * DAY) per[best].push(l);
      else (loose[sundayOf(l.date)] ??= []).push(l);
    }
    return {per, loose};
  }

  // Weekly hours, less a standard day for each day of leave that isn't also a worked day.
  const REDUCES = {"Holiday": ["reduce_holiday", true], "Bank holiday": ["reduce_bank", true], "Sick": ["reduce_sick", false]};
  function weekTarget(shifts, leave, s) {
    const worked = new Set(shifts.map(x => x.date));
    const days = new Set(leave.filter(l => {
      const [key, fallback] = REDUCES[l.type] || [];
      return key && (s[key] ?? fallback) && !worked.has(l.date);
    }).map(l => l.date)).size;
    return {days, hours: Math.max(0, s.weekly_hours - days * s.standard_hours)};
  }

  function calculate(periods, cfg, leave, otDates = []) {
    const s = cfg.settings, leaveDates = new Set(leave.map(l => l.date));
    const std = Math.round(s.standard_hours * 4);
    const weekly = s.ot_mode === "weekly";
    const shifts = buildShifts(periods, s).map(x => slotShift(x, periods, cfg)).filter(x => x.paid.length);
    for (const x of shifts) x.otShift = otDates.includes(x.date);
    for (const x of shifts) {
      x.anchor = s.swaps?.[x.date] || x.date;   // a swapped shift belongs where the day it replaced was
      x.month = periodOf(x.anchor, s);
      x.extra = !!s.extras?.includes(x.date);
    }
    let weeks = [];
    if (s.week_mode === "sunday") {
      const byWeek = new Map();
      for (const x of shifts) {
        const key = addDays(x.anchor, -new Date(x.anchor + "T12:00Z").getUTCDay());
        if (!byWeek.has(key)) byWeek.set(key, []);
        byWeek.get(key).push(x);
      }
      weeks = [...byWeek.values()];
    } else for (const sh of shifts) {
      const week = weeks[weeks.length - 1];
      if (week && !newWeek(week[week.length - 1], sh, leaveDates, s)) week.push(sh); else weeks.push([sh]);
    }
    const attached = attach(weeks, leave, s).per;
    weeks.forEach((week, number) => {
      const weekLimit = Math.round(weekTarget(week, attached[number], s).hours * 4);
      // Overtime shifts stand apart: they don't count towards the week or get topped up.
      const normalShifts = week.filter(x => !x.otShift);
      const worked = normalShifts.reduce((n, x) => n + x.paid.length, 0);
      const short = normalShifts.reduce((n, x) => n + Math.max(0, std - x.paid.length), 0);
      const topUps = normalShifts.reduce((n, x) => n + (x.fullDay ? Math.max(0, std - x.paid.length) : 0), 0);
      // Weekly: top up only if the week as a whole is short of a standard day per shift.
      let topUpLeft = !s.guarantee ? 0 : !weekly ? topUps
        : worked > weekLimit ? 0 : Math.max(0, normalShifts.length * std - worked);
      // Daily: time short of a standard day is taken out of the week's earliest overtime.
      let absorb = !weekly && s.guarantee ? short : 0;
      let soFar = 0;
      // Short time cancels the overtime earned latest in the week, working backwards.
      const cancelled = new Map();
      for (const sh of [...normalShifts].reverse()) {
        const n = Math.min(absorb, Math.max(0, sh.paid.length - std));
        cancelled.set(sh, n);
        absorb -= n;
      }
      const saturday = normalShifts.some(x => new Date(x.date + "T12:00Z").getUTCDay() === 6);
      for (const sh of week) {
        const rates = ratesFor(cfg, sh.date);
        const rate = (band, ot, type = sh.dayType) => {
          if (!rates) return 0;
          const v = Number(rates[(ot ? "ot_" : "") + type + "_" + band]);
          if (!(v >= 0)) throw new Error("A pay rate is missing. Check Settings.");
          return v;
        };
        const cut = sh.otShift ? 0 : weekly ? Math.max(0, weekLimit - soFar) : std;
        if (!sh.otShift) soFar += sh.paid.length;
        const normal = sh.paid.slice(0, cut);
        const used = cancelled.get(sh) || 0;
        const over = sh.paid.slice(cut, sh.paid.length - used);
        const topUp = sh.otShift || !sh.fullDay ? 0 : Math.min(topUpLeft, Math.max(0, std - sh.paid.length));
        topUpLeft -= topUp;
        const main = sh.paid.filter(x => x.band === "night").length * 2 >= sh.paid.length ? "night" : "day";
        const standardPay = normal.reduce((n, x) => n + rate(x.band) / 4, 0)
          + topUp * rate(s.topup_band === "shift" ? main : s.topup_band) / 4;
        // Hours and money by basic/overtime and day/night. A top-up counts in the band it is paid at.
        const split = emptySplit();
        const put = (key, hours, value) => { split[key].h += hours; split[key].p += hours * value; split[key].rate = value; };
        for (const x of normal) put("basic_" + x.band, .25, rate(x.band));
        // Overtime from a normal shift can be priced at the week's night rate, as the payslips show.
        const weekNight = s.ot_rate === "week_night" && !sh.otShift;
        const otBand = x => weekNight ? "night" : x.band;
        const otRate = x => weekNight ? rate("night", true, saturday ? "weekend" : "weekday") : rate(x.band, true);
        for (const x of over) put("ot_" + otBand(x), .25, otRate(x));
        const topBand = s.topup_band === "shift" ? main : s.topup_band;
        if (topUp) put("basic_" + topBand, topUp / 4, rate(topBand));
        Object.assign(sh, {split, week: number, noRates: !rates, hours: sh.paid.length / 4,
          standardHours: (normal.length + topUp) / 4, overtimeHours: over.length / 4,
          toppedUp: topUp / 4, cancelledHours: used / 4, standardPay,
          overtimePay: over.reduce((n, x) => n + otRate(x) / 4, 0)});
      }
    });
    return shifts;
  }

  const BANDS = ["basic_day", "basic_night", "ot_day", "ot_night"];
  const emptySplit = () => Object.fromEntries(BANDS.map(k => [k, {h: 0, p: 0, rate: 0}]));
  function addSplits(shifts) {
    const total = emptySplit();
    for (const x of shifts) for (const k of BANDS) { total[k].h += x.split[k].h; total[k].p += x.split[k].p; }
    return total;
  }

  const previousMonth = m => new Date(Date.parse(m + "-01T12:00Z") - DAY).toISOString().slice(0, 7);
  const pennies = x => Math.round((x + 1e-9) * 100) / 100;

  function month(shifts, leave, m, cfg, adjust = 0) {
    const s = cfg?.settings || {}, salary = cfg ? salaryFor(m, cfg) : {total: 0, count: 0};
    const mine = shifts.filter(x => x.month === m), before = shifts.filter(x => x.month === previousMonth(m));
    const sum = (list, key) => list.reduce((n, x) => n + Number(x[key] || 0), 0);
    const standard = salary.total ? salary.total + sum(mine.filter(x => x.extra), "standardPay") : sum(mine, "standardPay"), brought = sum(before, "overtimePay");
    // Holiday is inside a salary, so marked days add nothing to it.
    const leavePay = salary.total ? 0 : sum(leave.filter(l => periodOf(l.date, s) === m), "amount");
    return {shifts: mine, split: addSplits(mine), broughtSplit: addSplits(before), standard: pennies(standard), brought: pennies(brought), leave: pennies(leavePay),
      salary: salary.total, extraPay: pennies(salary.total ? sum(mine.filter(x => x.extra), "standardPay") : 0), salaryWeeks: salary.count, adjust, expected: pennies(standard + brought + leavePay + adjust), carried: pennies(sum(mine, "overtimePay"))};
  }

  // Pay weeks for display: the same grouping used for overtime, with marked leave attached.
  function weeks(shifts, leave, cfg) {
    const s = cfg.settings, grouped = [];
    for (const x of shifts) (grouped[x.week] ??= []).push(x);
    const {per, loose} = attach(grouped, leave, s);
    const list = grouped.map((w, i) => ({shifts: w, leave: per[i]}))
      .concat(Object.values(loose).map(l => ({shifts: [], leave: l})));
    const sum = (a, k) => a.reduce((n, x) => n + Number(x[k] || 0), 0);
    return list.map(w => {
      const dates = [...w.shifts, ...w.leave].map(x => x.date).sort();
      const basicPay = pennies(sum(w.shifts, "standardPay")), otPay = pennies(sum(w.shifts, "overtimePay"));
      const leavePay = pennies(sum(w.leave, "amount"));
      // Counted day by day, the week's threshold is a standard day for each shift worked (so an extra shift raises it).
      const target = s.ot_mode === "daily" ? {days: 0, hours: s.standard_hours * w.shifts.filter(x => !x.otShift).length}
        : weekTarget(w.shifts, w.leave, s);
      return {...w, split: addSplits(w.shifts), dates, target: target.hours, leaveDays: target.days, first: dates[0], last: dates.at(-1),
        worked: sum(w.shifts, "hours"), counted: sum(w.shifts.filter(x => !x.otShift), "hours"),
        otShiftHours: sum(w.shifts.filter(x => x.otShift), "hours"),
        basicHours: sum(w.shifts, "standardHours"), otHours: sum(w.shifts, "overtimeHours"),
        toppedUp: sum(w.shifts, "toppedUp"), basicPay, otPay, leavePay,
        earned: pennies(basicPay + otPay + leavePay), noRates: w.shifts.some(x => x.noRates)};
    }).sort((a, b) => a.first.localeCompare(b.first));
  }

  const api = {periodOf, periodRange, salaryFor, cutoff, buildShifts, weeks, merge, calculate, month, previousMonth, localDate};
  root.Pay = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
