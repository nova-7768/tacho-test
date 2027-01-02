// Timesheet photos: cropped, greyscale, kept in the phone's own database, plus a "does it match the tacho" flag.
// Shares the page's variables and helpers from index.html.
const PHOTO_DAYS = 90, PHOTO_EDGE = 1600, PHOTO_QUALITY = 0.6;
let matches = store.get("matches", {});   // {date: {state: "yes" | "no", times}}
const photoIndex = new Map();             // date -> size in bytes

/* ---------- Storage ---------- */
let photoDb;
function photoStore(mode, work) {
  photoDb ??= new Promise((ok, fail) => {
    const open = indexedDB.open("tachopay", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("photos");
    open.onsuccess = () => ok(open.result);
    open.onerror = () => fail(open.error);
  });
  return photoDb.then(db => new Promise((ok, fail) => {
    const tx = db.transaction("photos", mode), request = work(tx.objectStore("photos"));
    tx.oncomplete = () => ok(request.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  }));
}
const getPhoto = date => photoStore("readonly", s => s.get(date));
async function putPhoto(date, blob) { await photoStore("readwrite", s => s.put(blob, date)); photoIndex.set(date, blob.size); }
async function removePhoto(date) { await photoStore("readwrite", s => s.delete(date)); photoIndex.delete(date); }
async function loadPhotoIndex() {
  const keys = await photoStore("readonly", s => s.getAllKeys());
  photoIndex.clear();
  for (const date of keys) photoIndex.set(date, (await getPhoto(date)).size);
}

/* ---------- Cleanup: older than 90 days, unless flagged as not matching ---------- */
function oldPhotos() {
  const today = Date.parse(Pay.localDate(Date.now()));
  return [...photoIndex.keys()].filter(d => (today - Date.parse(d)) / 86400000 > PHOTO_DAYS && matches[d]?.state !== "no");
}
async function cleanPhotos() {
  const old = oldPhotos();
  for (const date of old) await removePhoto(date);
  return old.length;
}

function renderPhotoInfo() {
  const size = [...photoIndex.values()].reduce((a, b) => a + b, 0);
  $("photoInfo").textContent = photoIndex.size + " stored, " + (size / 1048576).toFixed(1) + " MB.";
  $("photoPart").textContent = "Timesheet photos (" + (size / 1048576).toFixed(1) + " MB)";
}
function photosChanged() { renderPhotoInfo(); renderPay(); }

/* ---------- Match flag ---------- */
// The card's times for a day. A flag is only trusted while these stay the same.
const cardShifts = date => card ? Pay.buildShifts(card.periods, cfg().settings).filter(x => Pay.localDate(x.rawStart) === date) : [];
const timesOf = list => list.map(x => x.rawStart + "-" + x.rawEnd).join(",");
function matchState(date, shifts) {
  const flag = matches[date];
  if (!flag) return "";
  return flag.times === timesOf(shifts ?? cardShifts(date)) ? flag.state : "changed";
}
// Short text for a calendar box.
function sheetMark(date) {
  const state = matchState(date);
  return queryMark(date) + (photoIndex.has(date) ? "📷" : "") + (state === "yes" ? "✓" : state === "no" ? "✗" : state === "changed" ? "!" : "");
}

/* ---------- The timesheet part of a day's menu ---------- */
let viewUrl;
async function renderSheet(date) {
  const box = $("daySheet"), shifts = cardShifts(date), state = matchState(date, shifts);
  const button = (text, act) => { const b = el("button", text); b.type = "button"; b.onclick = act; return b; };
  box.replaceChildren(el("h3", "Timesheet"));
  box.append(el("p", shifts.length ? "Tacho: " + shifts.map(x => clock.format(x.rawStart) + " to " + clock.format(x.rawEnd)).join(", ")
    : "No shift on your card for this day."));
  const flags = el("div"); flags.className = "tabs";
  for (const [value, text] of [["", "Not checked"], ["yes", "Matches"], ["no", "Doesn't match"]]) {
    const b = button(text, () => {
      if (value) matches[date] = {state: value, times: timesOf(shifts)}; else delete matches[date];
      store.set("matches", matches); renderSheet(date); renderPay();
    });
    b.setAttribute("aria-pressed", value === state);
    flags.append(b);
  }
  box.append(flags);
  if (state === "changed") box.append(el("p", "The card times have changed since you checked. Please check again."));

  const input = el("input"); input.type = "file"; input.accept = "image/*";
  input.onchange = () => { if (input.files[0]) openCrop(date, input.files[0]); input.value = ""; };
  const add = el("label", photoIndex.has(date) ? "Replace photo" : "Add photo");
  add.className = "addPhoto"; add.append(input);
  box.append(add);
  if (!photoIndex.has(date)) return;
  try {
    const blob = await getPhoto(date);
    URL.revokeObjectURL(viewUrl);
    const img = el("img");
    img.src = viewUrl = URL.createObjectURL(blob);
    img.alt = "Timesheet for " + dm(date) + ". Tap to zoom.";
    const frame = el("div"); frame.className = "photo"; frame.append(img);
    img.onclick = () => frame.classList.toggle("zoom");
    box.append(el("p", Math.round(blob.size / 1024) + " KB. Tap the photo to zoom and check you can read it."), frame,
      button("Remove photo", async () => {
        if (!confirm("Remove this timesheet photo?")) return;
        await removePhoto(date); renderSheet(date); photosChanged();
      }));
  } catch { box.append(el("p", "The photo couldn't be read.")); }
}

/* ---------- Cropping ---------- */
let crop;   // {date, source, box: {x0, y0, x1, y1} in canvas pixels}
function drawCrop() {
  const canvas = $("cropView"), c = canvas.getContext("2d"), {source, box} = crop;
  c.drawImage(source, 0, 0, canvas.width, canvas.height);
  const x = Math.min(box.x0, box.x1), y = Math.min(box.y0, box.y1), w = Math.abs(box.x1 - box.x0), h = Math.abs(box.y1 - box.y0);
  c.fillStyle = "rgba(0,0,0,.55)";
  c.beginPath(); c.rect(0, 0, canvas.width, canvas.height); c.rect(x, y, w, h); c.fill("evenodd");
  c.strokeStyle = "#22d3ee"; c.lineWidth = 3; c.strokeRect(x, y, w, h);
  c.fillStyle = "#22d3ee";
  for (const px of [x, x + w]) for (const py of [y, y + h]) { c.beginPath(); c.arc(px, py, 9, 0, 7); c.fill(); }
}
function showSource(source) {
  crop.source = source;
  const canvas = $("cropView"), scale = Math.min(1, 900 / Math.max(source.width, source.height));
  canvas.width = Math.round(source.width * scale); canvas.height = Math.round(source.height * scale);
  crop.box = {x0: 0, y0: 0, x1: canvas.width, y1: canvas.height};
  drawCrop();
}
async function openCrop(date, file) {
  try {
    const source = await createImageBitmap(file, {imageOrientation: "from-image"});
    crop = {date};
    $("cropDlg").showModal();
    showSource(source);
  } catch { alert("That picture couldn't be opened. Try a JPEG or PNG."); }
}

// Drag a corner to resize, inside the box to move it, or outside it to draw a new one.
{
  const canvas = $("cropView");
  let drag;
  const point = e => {
    const r = canvas.getBoundingClientRect();
    const clamp = (v, max) => Math.min(max, Math.max(0, v));
    return {x: clamp((e.clientX - r.left) * canvas.width / r.width, canvas.width),
      y: clamp((e.clientY - r.top) * canvas.height / r.height, canvas.height), reach: 30 * canvas.width / r.width};
  };
  canvas.onpointerdown = e => {
    const p = point(e), b = crop.box;
    const x = Math.min(b.x0, b.x1), X = Math.max(b.x0, b.x1), y = Math.min(b.y0, b.y1), Y = Math.max(b.y0, b.y1);
    const corner = [[x, y, X, Y], [X, y, x, Y], [x, Y, X, y], [X, Y, x, y]].find(([cx, cy]) => Math.hypot(p.x - cx, p.y - cy) < p.reach);
    if (corner) { crop.box = {x0: corner[2], y0: corner[3], x1: p.x, y1: p.y}; drag = {}; }
    else if (p.x > x && p.x < X && p.y > y && p.y < Y && (X - x < canvas.width || Y - y < canvas.height)) drag = {move: p, from: {x, y, X, Y}};
    else { crop.box = {x0: p.x, y0: p.y, x1: p.x, y1: p.y}; drag = {}; }
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = e => {
    if (!drag) return;
    const p = point(e);
    if (drag.move) {
      const {x, y, X, Y} = drag.from;
      const dx = Math.min(canvas.width - X, Math.max(-x, p.x - drag.move.x)), dy = Math.min(canvas.height - Y, Math.max(-y, p.y - drag.move.y));
      crop.box = {x0: x + dx, y0: y + dy, x1: X + dx, y1: Y + dy};
    } else Object.assign(crop.box, {x1: p.x, y1: p.y});
    drawCrop();
  };
  canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
}

// Cuts out the box, turns it grey and compresses it.
function makePhoto() {
  const {source, box} = crop, scale = source.width / $("cropView").width;
  const x = Math.min(box.x0, box.x1) * scale, y = Math.min(box.y0, box.y1) * scale;
  const w = Math.abs(box.x1 - box.x0) * scale, h = Math.abs(box.y1 - box.y0) * scale;
  if (w < 50 || h < 50) return Promise.resolve(null);
  const shrink = Math.min(1, PHOTO_EDGE / Math.max(w, h));
  const out = el("canvas"); out.width = Math.round(w * shrink); out.height = Math.round(h * shrink);
  const c = out.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(source, x, y, w, h, 0, 0, out.width, out.height);
  const pixels = c.getImageData(0, 0, out.width, out.height), d = pixels.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  c.putImageData(pixels, 0, 0);
  const encode = type => new Promise(ok => out.toBlob(ok, type, PHOTO_QUALITY));
  // Browsers that can't write WebP hand back a PNG, which is far bigger, so use JPEG there.
  return encode("image/webp").then(b => b?.type === "image/webp" ? b : encode("image/jpeg"));
}

$("cropRotate").onclick = async () => {
  const s = crop.source, turned = el("canvas");
  turned.width = s.height; turned.height = s.width;
  const c = turned.getContext("2d");
  c.translate(turned.width, 0); c.rotate(Math.PI / 2); c.drawImage(s, 0, 0);
  showSource(await createImageBitmap(turned));
};
$("cropCancel").onclick = () => $("cropDlg").close();
$("cropSave").onclick = async () => {
  const {date} = crop, blob = await makePhoto();
  if (!blob) { alert("Drag a bigger box first."); return; }
  try {
    await putPhoto(date, blob);
    navigator.storage?.persist?.();   // ask the browser not to throw the photos away
  } catch { alert("This browser couldn't store the photo."); return; }
  $("cropDlg").close();
  renderSheet(date); photosChanged();
};

$("cleanPhotos").onclick = async () => {
  const count = oldPhotos().length;
  if (!count) { $("photoInfo").textContent = "No photos are due for removal."; return; }
  if (!confirm("Remove " + count + " photo(s) older than " + PHOTO_DAYS + " days? Days marked \"Doesn't match\" are kept.")) return;
  await cleanPhotos(); photosChanged();
};

// Startup: load the list, then remove anything too old.
loadPhotoIndex().then(cleanPhotos).then(() => { renderPhotoInfo(); if (shared) renderPay(); })
  .catch(() => { $("photoInfo").textContent = "Photos can't be stored in this browser."; });
