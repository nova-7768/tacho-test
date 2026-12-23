// Keeps activity from earlier downloads on this device and merges new ones into it.
(function (root) {
  const DAY = 86400000, MIN = 60000;

  // history = {card, end, days: {dayNumber: [[fromMinute, toMinute, kind, manual, open], ...]}}
  const toMinutes = list => {
    const m = new Array(1440).fill(null);
    for (const [a, b, kind, manual, open] of list || []) for (let i = a; i < b; i++) m[i] = [kind, manual, open];
    return m;
  };
  const toList = m => {
    const out = [];
    m.forEach((v, i) => {
      if (!v) return;
      const last = out[out.length - 1];
      if (last && last[1] === i && last[2] === v[0] && last[3] === v[1] && last[4] === v[2]) last[1] = i + 1;
      else out.push([i, i + 1, ...v]);
    });
    return out;
  };

  const driver = number => (number || "").slice(0, 14);   // ignores renewal digits

  // Minute by minute: the newer download wins, but "Unknown" never replaces a known activity.
  function add(history, card) {
    const end = Math.max(...card.periods.map(p => p.end));
    const out = {card: driver(card.cardNumber), end: Math.max(end, history?.end || 0), days: {...history?.days}};
    const newer = !history || end >= history.end;
    const fresh = {};
    for (const p of card.periods)
      for (let t = p.start; t < p.end; t += MIN) {
        const day = Math.floor(t / DAY);
        (fresh[day] ??= new Array(1440).fill(null))[(t - day * DAY) / MIN] = [p.kind, p.manual ? 1 : 0, p.open ? 1 : 0];
      }
    for (const [day, minutes] of Object.entries(fresh)) {
      const old = toMinutes(out.days[day]);
      out.days[day] = toList(old.map((o, i) => {
        const n = minutes[i];
        if (!o || !n) return n || o;
        const [first, second] = newer ? [n, o] : [o, n];
        return first[0] === "Unknown" && second[0] !== "Unknown" ? second : first;
      }));
    }
    return out;
  }

  function periods(history) {
    const out = [];
    for (const day of Object.keys(history?.days || {}).map(Number).sort((a, b) => a - b))
      for (const [a, b, kind, manual, open] of history.days[day]) {
        const start = day * DAY + a * MIN, end = day * DAY + b * MIN, last = out[out.length - 1];
        if (last && last.end === start && last.kind === kind && last.manual === !!manual && !last.open) {
          last.end = end; last.open = !!open;
        } else out.push({start, end, kind, manual: !!manual, open: !!open});
      }
    return out;
  }

  const api = {add, periods, driver};
  root.History_ = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
