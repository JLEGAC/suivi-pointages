const APP_VERSION = "2026.12.04.5";
const DB_NAME = "KelioTimesheetsPWA";
const DB_VERSION = 2;
const DAYS_STORE = "days";
const KELIO_STORE = "kelioReferences";
const ALLOWED_IMPORT_ORIGIN = "https://groupe-installux.kelio.io";
const LOG_KEY = "suivi-pointages-diagnostic-log";
const $ = id => document.getElementById(id);
let db;
let serviceWorkerRegistration;
let reloading = false;
let calendarDate = new Date();
let selectedWeekMonday = null;
let latestCalculatedRows = [];

if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("controllerchange", () => {
  if (!reloading) { reloading = true; location.reload(); }
});

function addLog(type, detail = {}) {
  try {
    const entries = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    entries.push({ at: new Date().toISOString(), type, ...detail });
    localStorage.setItem(LOG_KEY, JSON.stringify(entries.slice(-120)));
  } catch {}
}

function showUpdateBanner() {
  if (serviceWorkerRegistration?.waiting && navigator.serviceWorker.controller) $("updateBanner").hidden = false;
}

async function checkForUpdates(manual = false) {
  try {
    if (!("serviceWorker" in navigator)) {
      if (manual) setNotice("Les mises à jour automatiques ne sont pas disponibles dans ce navigateur.", "error");
      return;
    }
    if (!serviceWorkerRegistration) serviceWorkerRegistration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
    await serviceWorkerRegistration.update();
    showUpdateBanner();
    addLog("update-check", { result: serviceWorkerRegistration.waiting ? "waiting" : "checked" });
    if (manual && !serviceWorkerRegistration.waiting) setNotice("Vérification terminée. Si une version est trouvée, la bannière de mise à jour apparaîtra.");
  } catch (error) {
    addLog("update-check-error", { message: String(error?.message || error).slice(0, 180) });
    if (manual) setNotice("Impossible de vérifier les mises à jour. Réessaie lorsque tu es connecté.", "error");
  }
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  serviceWorkerRegistration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
  serviceWorkerRegistration.addEventListener("updatefound", () => {
    const worker = serviceWorkerRegistration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") showUpdateBanner();
    });
  });
  await checkForUpdates(false);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForUpdates(false);
  });
}

$("applyUpdate").addEventListener("click", () => serviceWorkerRegistration?.waiting?.postMessage({ type: "SKIP_WAITING" }));
$("dismissUpdate").addEventListener("click", () => { $("updateBanner").hidden = true; });
$("checkUpdate").addEventListener("click", () => checkForUpdates(true));

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DAYS_STORE)) database.createObjectStore(DAYS_STORE, { keyPath: "date" });
      if (!database.objectStoreNames.contains(KELIO_STORE)) database.createObjectStore(KELIO_STORE, { keyPath: "date" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readAll(storeName) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
const allDays = () => readAll(DAYS_STORE);
const allKelioReferences = () => readAll(KELIO_STORE);

function writeBatch(days, references, clear = false) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([DAYS_STORE, KELIO_STORE], "readwrite");
    const dayStore = tx.objectStore(DAYS_STORE), referenceStore = tx.objectStore(KELIO_STORE);
    if (clear) { dayStore.clear(); referenceStore.clear(); }
    days.forEach(day => dayStore.put(day));
    references.forEach(reference => referenceStore.put(reference));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Écriture interrompue"));
  });
}

function toIsoDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(value || "").trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return date.getFullYear() === Number(year) && date.getMonth() === Number(month) - 1 && date.getDate() === Number(day)
    ? `${year}-${month}-${day}` : null;
}
function fromIsoDate(value) { const [year, month, day] = value.split("-"); return `${day}/${month}/${year}`; }
function isWeekend(iso) { const [year, month, day] = iso.split("-").map(Number); return [0, 6].includes(new Date(year, month - 1, day).getDay()); }
function setNotice(message, kind = "") { const el = $("notice"); el.textContent = message; el.className = `notice${kind ? ` ${kind}` : ""}`; }
function toMinutes(value) { const match = /^(\d{1,2}):(\d{2})$/.exec(value || ""); return match ? Number(match[1]) * 60 + Number(match[2]) : null; }
function durationToMinutes(value) {
  const match = /^(-)?(\d{1,3}):(\d{2})$/.exec(String(value || "").trim());
  return match ? (match[1] ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : null;
}
function formatAverage(minutes) {
  if (minutes === null) return "--:--";
  const rounded = Math.round(minutes);
  return `${String(Math.floor(rounded / 60)).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}`;
}
function selectedRange() { return { from: $("fromDate").value, to: $("toDate").value }; }
function isoDate(date) { return date.toISOString().slice(0, 10); }
function sundayOf(monday) { const date = new Date(`${monday}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 6); return isoDate(date); }
function isoWeekNumber(date) {
  const thursday = new Date(date); thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  firstThursday.setUTCDate(firstThursday.getUTCDate() + 3 - ((firstThursday.getUTCDay() + 6) % 7));
  return 1 + Math.round((thursday - firstThursday) / 604800000);
}
function renderWeekCalendar() {
  const year = calendarDate.getFullYear(), month = calendarDate.getMonth();
  $("calendarYear").textContent = year;
  $("calendarMonth").textContent = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, month, 1)));
  const body = $("weekCalendar"); body.replaceChildren();
  const first = new Date(Date.UTC(year, month, 1)), offset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate(), weekCount = Math.ceil((offset + daysInMonth) / 7);
  const gridStart = new Date(first); gridStart.setUTCDate(first.getUTCDate() - offset);
  for (let week = 0; week < weekCount; week++) {
    const start = new Date(gridStart); start.setUTCDate(gridStart.getUTCDate() + week * 7);
    const monday = isoDate(start), row = document.createElement("tr");
    if (monday === selectedWeekMonday) { row.className = "selected-week"; row.setAttribute("aria-selected", "true"); }
    const weekCell = document.createElement("td"), select = document.createElement("button");
    select.type = "button"; select.className = "week-number"; select.textContent = isoWeekNumber(start);
    select.setAttribute("aria-label", `Afficher la semaine ${select.textContent}`); weekCell.append(select); row.append(weekCell);
    for (let day = 0; day < 7; day++) {
      const date = new Date(start); date.setUTCDate(start.getUTCDate() + day);
      const cell = document.createElement("td"); cell.textContent = date.getUTCDate();
      if (date.getUTCMonth() !== month) cell.className = "outside-month";
      row.append(cell);
    }
    row.addEventListener("click", () => selectWeek(monday)); body.append(row);
  }
}
function selectWeek(monday) { selectedWeekMonday = monday; $("fromDate").value = monday; $("toDate").value = sundayOf(monday); renderWeekCalendar(); render(); }
function syncSelectedWeek() {
  const { from, to } = selectedRange();
  selectedWeekMonday = from && to && mondayOf(from) === from && sundayOf(from) === to ? from : null;
  renderWeekCalendar();
}
function shiftCalendarMonth(amount) { calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + amount, 1); renderWeekCalendar(); }
function shiftCalendarYear(amount) { calendarDate = new Date(calendarDate.getFullYear() + amount, calendarDate.getMonth(), 1); renderWeekCalendar(); }
function mondayOf(iso) { const date = new Date(`${iso}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7); return date.toISOString().slice(0, 10); }

function effectivePunches(punches) {
  const adjusted = [...punches];
  if (adjusted.length >= 3) {
    const lunchOut = toMinutes(adjusted[1]), lunchReturn = toMinutes(adjusted[2]);
    if (lunchOut !== null && lunchReturn !== null && lunchReturn - lunchOut < 30) {
      adjusted[2] = `${String(Math.floor((lunchOut + 30) / 60)).padStart(2, "0")}:${String((lunchOut + 30) % 60).padStart(2, "0")}`;
    }
  }
  return adjusted;
}
function dailyWorkMinutes(punches, active = false, nowMinutes = 0) {
  const adjusted = effectivePunches(punches);
  let total = 0, periods = 0;
  for (let index = 0; index < adjusted.length; index += 2) {
    const start = toMinutes(adjusted[index]);
    const hasExit = Boolean(adjusted[index + 1]);
    const end = hasExit ? toMinutes(adjusted[index + 1]) : active ? nowMinutes : null;
    if (start !== null && end !== null && end >= start) {
      const deduction = hasExit ? 6.5 : 0;
      total += Math.max(0, Math.round(end - start - deduction)); periods++;
    }
  }
  return periods ? total : 0;
}
function standardMinutes(iso) {
  const friday = new Date(`${iso}T00:00:00Z`).getUTCDay() === 5;
  return Math.round(270 - 6.5) + Math.round((friday ? 150 : 210) - 6.5);
}
function calculateDay(record, iso, nowMinutes) {
  const theoretical = standardMinutes(iso);
  const effective = record ? dailyWorkMinutes(record.punches, iso === todayIso(), nowMinutes) : 0;
  const arrival = record ? toMinutes(record.punches[0]) : null;
  const total = record ? effective + Math.max(0, (arrival ?? 540) - 540) : theoretical;
  return { theoretical, effective, total, credit: total - theoretical };
}
function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function formatClock(minutes, withSign = false) {
  const rounded = Math.round(Math.abs(minutes)), sign = withSign && minutes < 0 ? "-" : "";
  return `${sign}${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}
function formatDuration(minutes, withSign = false) {
  if (minutes === null) return "--:--";
  const rounded = Math.round(Math.abs(minutes)), sign = withSign ? (minutes > 0 ? "+" : minutes < 0 ? "−" : "") : "";
  return `${sign}${Math.floor(rounded / 60)} h ${String(rounded % 60).padStart(2, "0")}`;
}

async function render() {
  const days = (await allDays()).sort((a, b) => a.date.localeCompare(b.date));
  const { from, to } = selectedRange();
  const filtered = days.filter(day => (!from || day.date >= from) && (!to || day.date <= to));
  const arrivals = filtered.map(day => toMinutes(day.punches[0])).filter(value => value !== null);
  const departures = filtered.filter(day => day.punches.length >= 4).map(day => toMinutes(day.punches.at(-1))).filter(value => value !== null);
  const lunches = filtered.map(day => day.punches.length >= 3 ? toMinutes(day.punches[2]) - toMinutes(day.punches[1]) : null).filter(value => value !== null && value >= 0);
  const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  $("average").textContent = formatAverage(average(arrivals));
  $("lunchAverage").textContent = formatDuration(average(lunches));
  $("departureAverage").textContent = formatAverage(average(departures));
  $("daysCount").textContent = arrivals.length; $("totalCount").textContent = days.length;
  $("periodLabel").textContent = from && to ? `${fromIsoDate(from)} au ${fromIsoDate(to)}` : "Toutes les dates enregistrées";

  const today = todayIso(), now = new Date(), nowMinutes = now.getHours() * 60 + now.getMinutes();
  const records = new Map(filtered.map(day => [day.date, day])), weeks = new Map();
  for (const day of filtered) { const key = mondayOf(day.date); if (!weeks.has(key)) weeks.set(key, []); weeks.get(key).push(day); }
  let recordedMinutes = 0, estimatedMinutes = 0, estimated = 0, balance = 0, calculatedWeeks = 0, cumulativeCredit = 0;
  const detailRows = [];
  for (const monday of weeks.keys()) {
    const start = new Date(`${monday}T00:00:00Z`); let weekMinutes = 0, weekTarget = 0, weekDays = 0;
    for (let offset = 0; offset < 5; offset++) {
      const date = new Date(start); date.setUTCDate(start.getUTCDate() + offset); const iso = date.toISOString().slice(0, 10);
      if ((from && iso < from) || (to && iso > to) || iso > today) continue;
      weekDays++;
      const record = records.get(iso), calc = calculateDay(record, iso, nowMinutes);
      if (record) recordedMinutes += calc.effective;
      else { estimatedMinutes += calc.theoretical; estimated++; }
      cumulativeCredit += calc.credit; weekMinutes += record ? calc.total : calc.theoretical; weekTarget += calc.theoretical;
      detailRows.push({ date: iso, punches: record?.punches || [], origins: record?.origins || [], ...calc, cumulative: cumulativeCredit, estimated: !record });
    }
    if (weekDays) { balance += weekMinutes - weekTarget; calculatedWeeks++; }
  }
  latestCalculatedRows = detailRows;
  $("recordedTotal").textContent = formatDuration(recordedMinutes);
  $("estimatedTotal").textContent = formatDuration(estimatedMinutes);
  $("workedTotal").textContent = formatDuration(recordedMinutes + estimatedMinutes);
  $("estimatedDays").textContent = `horaires standard appliqués : ${estimated} jour${estimated === 1 ? "" : "s"}`;
  $("weeklyBalance").textContent = formatDuration(calculatedWeeks ? balance : null, true);
  $("weeksCount").textContent = `${calculatedWeeks} semaine${calculatedWeeks === 1 ? "" : "s"} calculée${calculatedWeeks === 1 ? "" : "s"}`;

  const body = $("daysTable"); body.replaceChildren();
  for (const day of detailRows) {
    const row = document.createElement("tr"); if (day.estimated) row.className = "estimated-row";
    const date = document.createElement("td"); date.className = "date-cell"; date.textContent = fromIsoDate(day.date);
    if (day.estimated) date.title = "Horaires standard estimés"; row.append(date);
    for (let index = 0; index < 4; index++) { const cell = document.createElement("td"); cell.className = "punch-cell"; cell.textContent = day.punches[index] || ""; row.append(cell); }
    [day.theoretical, day.effective, day.total, day.credit, day.cumulative].forEach((value, index) => {
      const cell = document.createElement("td"); cell.className = "duration-cell"; cell.textContent = formatClock(value, index >= 3); row.append(cell);
    });
    body.append(row);
  }
  $("emptyState").hidden = detailRows.length > 0;
}

function normalizeOrigin(origin) {
  if (!origin) return null;
  if (typeof origin === "string") return { code: origin, label: "" };
  const raw = String(origin.src || origin.code || "");
  const file = raw.split("/").at(-1)?.split(".")[0] || raw;
  return { code: file.replace(/^icn_badgeage_/, ""), label: String(origin.title || origin.alt || "") };
}
function normalizeKelio(value, date) {
  if (!value || typeof value !== "object") return null;
  const fields = {
    theoretical: value.theoretical ?? value.theorique,
    effective: value.effective ?? value.effectif,
    total: value.total,
    creditDay: value.creditDay ?? value.creditDebitJour,
    creditTotal: value.creditTotal ?? value.creditDebitTotal
  };
  if (!Object.values(fields).some(v => typeof v === "string" && /^-?\d{1,3}:\d{2}$/.test(v.trim()))) return null;
  const raw = Object.fromEntries(Object.entries(fields).map(([key, v]) => [key, typeof v === "string" ? v.trim() : ""]));
  const minutes = Object.fromEntries(Object.entries(raw).map(([key, v]) => [key, durationToMinutes(v)]));
  return { date, importedAt: new Date().toISOString(), raw, minutes };
}
function normalizeImportedRows(inputRows) {
  const result = [];
  for (const item of inputRows) {
    let rawDate, punches, origins = [], kelio = null;
    if (typeof item === "string") {
      const parts = item.trim().split(/\t+/); rawDate = parts.shift();
      punches = parts.filter(value => /^\d{1,2}:\d{2}$/.test(value));
    } else if (item && typeof item === "object") {
      rawDate = item.date;
      punches = Array.isArray(item.punches) ? item.punches.filter(value => /^\d{1,2}:\d{2}$/.test(String(value))) : [];
      origins = Array.isArray(item.origins) ? item.origins.slice(0, 4).map(normalizeOrigin) : [];
      kelio = item.kelio;
    } else continue;
    const date = toIsoDate(rawDate);
    if (!date || isWeekend(date)) continue;
    result.push({ date, punches: punches.slice(0, 4), origins, kelio: normalizeKelio(kelio, date) });
  }
  return result;
}

async function importRows(inputRows) {
  const incoming = normalizeImportedRows(inputRows);
  const [storedDays, storedReferences] = await Promise.all([allDays(), allKelioReferences()]);
  const daysByDate = new Map(storedDays.map(day => [day.date, day]));
  const referencesByDate = new Map(storedReferences.map(reference => [reference.date, reference]));
  const daysToWrite = [], referencesToWrite = [];
  const counts = { added: 0, updated: 0, unchanged: 0, referencesAdded: 0, referencesUpdated: 0, referencesUnchanged: 0 };
  for (const row of incoming) {
    if (row.punches.length) {
      const previous = daysByDate.get(row.date);
      const origins = row.origins.some(Boolean) ? row.origins : previous?.origins || [];
      const next = { date: row.date, punches: row.punches, origins, importedAt: new Date().toISOString() };
      if (!previous) counts.added++;
      else if (JSON.stringify(previous.punches) !== JSON.stringify(next.punches) || JSON.stringify(previous.origins || []) !== JSON.stringify(next.origins)) counts.updated++;
      else counts.unchanged++;
      daysByDate.set(row.date, next); daysToWrite.push(next);
    }
    if (row.kelio) {
      const previous = referencesByDate.get(row.date);
      const next = { ...row.kelio, source: "Kelio bookmarklet" };
      if (!previous) counts.referencesAdded++;
      else if (JSON.stringify(previous.raw) !== JSON.stringify(next.raw)) counts.referencesUpdated++;
      else counts.referencesUnchanged++;
      referencesByDate.set(row.date, next); referencesToWrite.push(next);
    }
  }
  await writeBatch(daysToWrite, referencesToWrite);
  await render();
  addLog("kelio-import", { ...counts, rowsReceived: incoming.length });
  const refCount = counts.referencesAdded + counts.referencesUpdated + counts.referencesUnchanged;
  setNotice(`Import terminé. Badgeages : ${counts.added} ajoutée(s), ${counts.updated} mise(s) à jour, ${counts.unchanged} inchangée(s). Références Kelio reçues : ${refCount}.`, "success");
  return counts;
}

window.addEventListener("message", async event => {
  if (event.origin !== ALLOWED_IMPORT_ORIGIN || !event.data) return;
  if (event.data.type === "POINTAGES_PWA_HELLO") {
    if (db) event.source?.postMessage({ type: "POINTAGES_PWA_READY" }, event.origin);
    return;
  }
  if (event.data.type === "POINTAGES_IMPORT_WEEK" && Array.isArray(event.data.rows)) {
    try {
      const result = await importRows(event.data.rows);
      event.source?.postMessage({ type: "POINTAGES_IMPORT_RESULT", ...result }, event.origin);
    } catch (error) {
      addLog("kelio-import-error", { message: String(error?.message || error).slice(0, 180) });
      event.source?.postMessage({ type: "POINTAGES_IMPORT_RESULT", error: true, added: 0, updated: 0, unchanged: 0 }, event.origin);
      setNotice("L’import a échoué. Les données précédentes ont été conservées.", "error");
    }
  }
});

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("suivi-pointages-theme", theme); } catch {}
  const dark = theme === "dark";
  $("toggleTheme").textContent = dark ? "Thème clair" : "Thème sombre";
  $("toggleTheme").setAttribute("aria-label", dark ? "Activer le thème clair" : "Activer le thème sombre");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#111416" : "#13a8dc");
}
$("toggleTheme").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

async function exportComparisonLog() {
  const [days, references] = await Promise.all([allDays(), allKelioReferences()]);
  const refByDate = new Map(references.map(reference => [reference.date, reference]));
  const comparisons = latestCalculatedRows.filter(row => refByDate.has(row.date)).map(row => {
    const reference = refByDate.get(row.date), day = days.find(item => item.date === row.date);
    const kelio = reference.minutes;
    return {
      date: row.date,
      badgeages: day?.punches || [],
      origins: day?.origins || [],
      pwa: { theoretical: row.theoretical, effective: row.effective, total: row.total, creditDay: row.credit, creditTotal: row.cumulative },
      kelio: { ...reference.raw },
      differencesMinutes: {
        effective: kelio.effective === null ? null : row.effective - kelio.effective,
        total: kelio.total === null ? null : row.total - kelio.total,
        creditDay: kelio.creditDay === null ? null : row.credit - kelio.creditDay,
        creditTotal: kelio.creditTotal === null ? null : row.cumulative - kelio.creditTotal
      }
    };
  });
  const payload = {
    format: "suivi-pointages-comparison-log-v1",
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    range: selectedRange(),
    comparisonNotes: { pwaCumulativeCredit: "Cumul calculé sur la période sélectionnée", kelioCumulativeCredit: "Valeur Kelio importée telle qu’affichée ; sa période de départ peut différer" },
    storage: { days: days.length, kelioReferences: references.length },
    events: JSON.parse(localStorage.getItem(LOG_KEY) || "[]"),
    comparisons
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = "SuiviPointages-journal-comparaison.json"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  addLog("comparison-log-export", { comparisons: comparisons.length });
  setNotice(`Journal exporté : ${comparisons.length} journée(s) avec référence Kelio.`, "success");
}

$("applyDates").addEventListener("click", () => { syncSelectedWeek(); render(); });
$("previousMonth").addEventListener("click", () => shiftCalendarMonth(-1));
$("nextMonth").addEventListener("click", () => shiftCalendarMonth(1));
$("previousYear").addEventListener("click", () => shiftCalendarYear(-1));
$("nextYear").addEventListener("click", () => shiftCalendarYear(1));
$("exportLog").addEventListener("click", () => exportComparisonLog().catch(error => setNotice(`Export impossible : ${error.message}`, "error")));
$("backup").addEventListener("click", async () => {
  const data = { version: 2, days: await allDays(), kelioReferences: await allKelioReferences() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = "SuiviPointages-backup.json"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$("restore").addEventListener("click", () => $("jsonFile").click());
$("jsonFile").addEventListener("change", async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const days = Array.isArray(data.days) ? data.days.filter(item => item && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Array.isArray(item.punches) && item.punches.length).map(item => ({ date: item.date, punches: item.punches.slice(0, 4), origins: Array.isArray(item.origins) ? item.origins : [] })) : [];
    const references = Array.isArray(data.kelioReferences) ? data.kelioReferences.filter(item => item && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.raw && item.minutes) : [];
    await writeBatch(days, references, true); await render();
    addLog("backup-restored", { days: days.length, kelioReferences: references.length });
    setNotice(`${days.length} journée(s) et ${references.length} référence(s) restaurée(s).`, "success");
  } catch (error) { setNotice(`Sauvegarde illisible : ${error.message}`, "error"); }
  event.target.value = "";
});

window.addEventListener("error", event => addLog("runtime-error", { message: String(event.message || "Erreur JavaScript").slice(0, 180) }));
window.addEventListener("unhandledrejection", event => addLog("promise-error", { message: String(event.reason?.message || event.reason || "Erreur asynchrone").slice(0, 180) }));

async function start() {
  db = await openDb();
  setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const now = new Date(), today = todayIso();
  selectedWeekMonday = mondayOf(today); calendarDate = new Date(now.getFullYear(), now.getMonth(), 1);
  $("fromDate").value = selectedWeekMonday; $("toDate").value = sundayOf(selectedWeekMonday);
  renderWeekCalendar(); await render();
  setInterval(() => render().catch(error => addLog("render-error", { message: String(error.message).slice(0, 180) })), 60 * 1000);
  registerServiceWorker().catch(error => addLog("service-worker-error", { message: String(error.message).slice(0, 180) }));
  setNotice("PWA prête. Utilise le favori Kelio pour importer badgeages et références de comparaison.");
}
start().catch(error => { addLog("startup-error", { message: String(error?.message || error).slice(0, 180) }); setNotice(`Erreur de stockage : ${error.message}`, "error"); });
