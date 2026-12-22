// Reads the card number and daily activities from a raw driver card download (.DDD).
// Runs entirely on the device. Does not verify digital signatures.
(function (root) {
  const KINDS = ["Rest", "Availability", "Work", "Driving"];
  const u16 = (b, i) => (b[i] << 8) | b[i + 1];
  const u32 = (b, i) => u16(b, i) * 65536 + u16(b, i + 2);

  // File = repeated [file id: 2][type: 1][length: 2][data]. Type 0 = Gen1 data, 2 = Gen2 data.
  function sections(b) {
    const out = {};
    let i = 0;
    while (i < b.length) {
      if (i + 5 > b.length) throw new Error("File ends in the middle of a section header.");
      const id = u16(b, i), type = b[i + 2], len = u16(b, i + 3);
      if (i + 5 + len > b.length) throw new Error("A section runs past the end of the file.");
      out[id + ":" + type] = b.subarray(i + 5, i + 5 + len);
      i += 5 + len;
    }
    return out;
  }

  // Activity data = [oldest pointer: 2][newest pointer: 2][circular buffer of day records].
  function dayRecords(data) {
    const ring = data.subarray(4), n = ring.length;
    let pos = u16(data, 0);
    const newest = u16(data, 2), records = [];
    if (pos >= n || newest >= n) throw new Error("Activity pointers are out of range.");
    const at = (o) => ring[(pos + o) % n];
    for (let guard = 0; guard < 2000; guard++) {
      const length = (at(2) << 8) | at(3);
      if (length === 0 && records.length === 0) return records;   // unused area
      if (length < 12 || length > n || length % 2) throw new Error("Bad day record length: " + length);
      const time = ((at(4) << 8 | at(5)) * 65536) + (at(6) << 8 | at(7));
      const changes = [];
      for (let o = 12; o < length; o += 2) {
        const w = (at(o) << 8) | at(o + 1);
        changes.push({ minute: w & 0x7ff, activity: (w >> 11) & 3,
                       cardOut: (w >> 13) & 1, known: (w >> 14) & 1 });
      }
      records.push({ day: Math.floor(time / 86400), changes });
      if (pos === newest) return records;
      pos = (pos + length) % n;
    }
    throw new Error("Never reached the newest day record.");
  }

  function read(bytes) {
    const s = sections(bytes);
    const ident = s[0x0520 + ":0"] || s[0x0520 + ":2"];
    const cardNumber = ident ? String.fromCharCode(...ident.subarray(1, 17)).trim() : "";

    const found = [], records = [];
    for (const [type, name] of [[0, "Gen1"], [2, "Gen2"]]) {
      const data = s[0x0504 + ":" + type];
      if (!data) continue;
      const list = dayRecords(data);
      found.push(name + ": " + list.length + " days");
      records.push(...list);
    }
    if (!found.length) throw new Error("No activity data found. Is this a driver card download?");
    if (!records.length) throw new Error("The activity data is empty.");

    // A day can be split between the Gen1 and Gen2 areas, depending on the vehicle used.
    // Overlay them minute by minute: card inserted beats manual entry beats unknown.
    const newestDay = Math.max(...records.map(r => r.day));
    const days = new Map();
    for (const r of records) {
      if (!days.has(r.day)) days.set(r.day, new Array(1440).fill(null));
      const minutes = days.get(r.day);
      const list = [...r.changes].sort((a, b) => a.minute - b.minute);
      list.forEach((c, i) => {
        // On the newest day the final activity has no known end, so it is kept as a marker only.
        const end = i + 1 < list.length ? list[i + 1].minute : (r.day === newestDay ? c.minute + 1 : 1440);
        const rank = !c.cardOut ? 3 : c.known ? 2 : 1;
        const kind = rank === 1 ? "Unknown" : KINDS[c.activity];
        for (let m = c.minute; m < Math.min(end, 1440); m++)
          if (!minutes[m] || rank > minutes[m].rank)
            minutes[m] = { rank, kind, manual: rank === 2,
                           open: r.day === newestDay && i === list.length - 1 };
      });
    }

    const periods = [];   // start/end are UTC milliseconds
    for (const day of [...days.keys()].sort((a, b) => a - b)) {
      days.get(day).forEach((v, m) => {
        if (!v) return;
        const start = (day * 1440 + m) * 60000, last = periods[periods.length - 1];
        if (last && last.end === start && last.kind === v.kind && last.manual === v.manual) {
          last.end = start + 60000;
          last.open = v.open;
        } else periods.push({ start, end: start + 60000, kind: v.kind, manual: v.manual, open: v.open });
      });
    }
    return { cardNumber, found, periods };
  }

  root.readCard = read;
  if (typeof module !== "undefined") module.exports = read;
})(typeof window !== "undefined" ? window : globalThis);
