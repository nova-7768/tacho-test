// Guesses the rest of the current month from the recent working pattern.
(function (root) {
  const Pay = root.Pay || require("./pay.js");
  const DAY = 86400000, MIN = 60000;
  const num = date => Math.round(Date.parse(date + "T12:00Z") / DAY - .5);
  const str = n => new Date(n * DAY).toISOString().slice(0, 10);
  const clock = new Intl.DateTimeFormat("en-GB", {timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  const minuteOfDay = t => { const [h, m] = clock.format(t).split(":").map(Number); return h * 60 + m; };

  // UK clock time on a date -> UTC milliseconds.
  function fromLocal(date, minutes) {
    const guess = Date.parse(date + "T00:00Z") + minutes * MIN;
    let diff = minuteOfDay(guess) - minutes;
    diff = ((diff + 720) % 1440 + 1440) % 1440 - 720;
    return guess - diff * MIN;
  }

  // Median start time, measured from midday so that starts either side of midnight agree.
  function typical(minutes) {
    const list = minutes.map(m => (m + 720) % 1440).sort((a, b) => a - b);
    return (Math.round(list[Math.floor(list.length / 2)] / 15) * 15 + 720) % 1440;
  }

  // Cycle length (in days) that best repeats the last 8 weeks. 7 wins a tie.
  function findCycle(worked, first, last, skip) {
    let best = 7, bestScore = -1;
    for (const n of [7, ...Array.from({length: 27}, (_, i) => i + 2).filter(n => n !== 7)]) {
      if (last - first + 1 < n * 2) continue;
      let same = 0, total = 0;
      for (let d = first + n; d <= last; d++) {
        if (skip.has(d) || skip.has(d - n)) continue;
        total++;
        if (worked.has(d) === worked.has(d - n)) same++;
      }
      if (total && same / total > bestScore + 1e-9) { best = n; bestScore = same / total; }
    }
    return best;
  }

  // Length of a projected shift: the average recorded this month, so long and short days balance out.
  // Early in the month (under 4 shifts) last month is included. Never below the standard day.
  function typicalHours(periods, cfg, otDates, month) {
    const s = cfg.settings, plain = {hours: s.standard_hours, count: 0, from: "standard"};
    if (!(s.projection_average ?? true)) return plain;
    const list = Pay.calculate(periods, cfg, [], otDates).filter(x => !x.otShift);
    let used = list.filter(x => x.month === month), from = "this month";
    if (used.length < 4) {
      const before = Pay.previousMonth(month);
      used = list.filter(x => x.month === month || x.month === before);
      from = "this month and last";
    }
    if (!used.length) return plain;
    const mean = used.reduce((n, x) => n + x.hours, 0) / used.length;
    return {hours: Math.max(s.standard_hours, Math.round(mean * 4) / 4), count: used.length, from};
  }

  // plans = {date: "off" | "work"} chosen by the user for days not yet on the card.
  function build(periods, cfg, leave, otDates, plans, today) {
    const none = {periods: [], dates: new Set(), from: null, cycle: null};
    const s = cfg.settings, shifts = Pay.buildShifts(periods, s);
    if (!(s.projection ?? true) || !shifts.length) return none;
    const dataDay = num(Pay.localDate(periods.at(-1).end - MIN)), now = num(today);
    if (now - dataDay > 28) return none;                  // too old to guess from
    const month = today.slice(0, 7);
    const lastShift = shifts.at(-1), lastStart = num(Pay.localDate(lastShift.rawStart));
    const from = Math.max(dataDay, lastStart + 1, num(month + "-01"));

    const worked = new Map(shifts.map(x => [num(Pay.localDate(x.rawStart)), minuteOfDay(x.rawStart)]));
    const away = new Set(leave.map(l => num(l.date)));
    const historyEnd = from - 1;
    const first = Math.max(num(Pay.localDate(periods[0].start)), historyEnd - 55);
    const cycle = findCycle(worked, first, historyEnd, away);

    const length = typicalHours(periods, cfg, otDates, month);
    const out = {periods: [], dates: new Set(), from: str(from), cycle, length};
    let previousEnd = lastShift.rawEnd;
    for (let d = from; str(d).slice(0, 7) === month; d++) {
      const date = str(d), plan = plans[date], votes = [];
      for (let back = d - cycle; back >= first && votes.length < 4; back -= cycle)
        if (back <= historyEnd && !away.has(back)) votes.push(back);
      const hits = votes.filter(v => worked.has(v));
      const predicted = votes.length > 0 && hits.length * 2 >= votes.length;
      const works = otDates.includes(date) || plan === "work" || (predicted && plan !== "off" && !away.has(d));
      if (!works) continue;
      const times = hits.length ? hits.map(v => worked.get(v)) : [...worked.values()].slice(-10);
      const start = fromLocal(date, typical(times));
      if (start - previousEnd < s.daily_rest_hours * 3600000) continue;
      const end = start + (length.hours * 60 + s.break_minutes) * MIN;
      out.periods.push({start, end, kind: "Work", manual: false, open: false});
      out.dates.add(date);
      previousEnd = end;
    }
    return out;
  }

  const api = {build};
  root.Project = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
