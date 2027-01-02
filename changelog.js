// "What's new": shown once after an update, and from Settings.
// Add the newest version to the TOP of CHANGES with every release.
const CHANGES = [
  {version: "0.21.2",
    "Looks and feel": ["Each calendar day shows the date, hours and symbol on their own lines, centred.",
      "Bigger arrows again, and a new circle for a full shift."],
    "Fixed": ["Long pop-ups like this one now fit on the screen."]},
  {version: "0.21.1",
    "Looks and feel": ["The up and down arrows are now smaller and the same size."],
    "Fixed": ["The h after the hours is no longer cut off in the calendar.",
      "The payslip log fits inside its box."]},
  {version: "0.21",
    "New": ["This What's new list. It appears after an update, and you can open it again in Settings.",
      "Create backup lets you tick what goes into the file.",
      "A button to delete pay and photo data. It reminds you to back up first."],
    "Looks and feel": ["Days over 9 hours show ▴, so colour isn't the only sign.",
      "Overtime shift days are no longer marked as over or under.",
      "Backup and Stored data are now one Data section.",
      "Clear cache is now called Delete card data."],
    "Fixed": ["Restoring a very old backup with no photos no longer removes your photos."]}
];

// Read before the app saves anything. Versions before 0.21 didn't record a number.
const HAD_DATA = (() => { try { return Object.keys(localStorage).some(k => k.startsWith("tachopay.")); } catch { return false; } })();

function isNewer(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

function showChanges(list) {
  $("news").replaceChildren(...list.flatMap(release => [el("h3", "Version " + release.version),
    ...["New", "Looks and feel", "Fixed"].filter(k => release[k]?.length).flatMap(k => {
      const items = el("ul");
      items.append(...release[k].map(text => el("li", text)));
      return [el("b", k), items];
    })]));
  $("newsDlg").showModal();
}

// Called once the app has started.
function checkVersion() {
  const now = APP_VERSION.split(" ")[0], last = store.get("version", HAD_DATA ? "0.20" : null);
  const unseen = last ? CHANGES.filter(c => isNewer(c.version, last)) : [];
  $("showNews").onclick = () => showChanges(CHANGES);
  if (!unseen.length) return store.set("version", now);
  $("newsDlg").addEventListener("close", () => store.set("version", now), {once: true});
  showChanges(unseen);
}
