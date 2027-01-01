// Warnings that can be silenced. Each has keys saying exactly what it is about,
// so something new (another day, another month) shows again.
let silenced = new Set(store.get("silenced", []));
function noticeBox(notice) {
  const box = el("div"); box.className = "notice";
  const b = el("button", "Silence");
  b.onclick = () => {
    for (const k of notice.keys) silenced.add(k);
    store.set("silenced", [...silenced]);
    box.remove();
  };
  box.append(el("span", notice.text), b);
  return box;
}
const isActive = notice => notice.keys.some(k => !silenced.has(k));
function showNotices(list, where = "notices") {
  const boxes = list.filter(isActive).map(noticeBox), target = $(where);
  if (where !== "notices" || !boxes.length) return target.replaceChildren(...boxes);
  // The main screen folds its warnings into one line.
  const fold = el("details"), open = target.querySelector("details")?.open;
  fold.open = !!open;
  fold.append(el("summary", boxes.length + (boxes.length === 1 ? " note" : " notes")), ...boxes);
  target.replaceChildren(fold);
}
