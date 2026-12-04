const DB_NAME = "KelioTimesheetsPWA";
const STORE = "days";
const APP_VERSION = "2026.12.04.4";
const ALLOWED_IMPORT_ORIGIN = "https://groupe-installux.kelio.io";
const FLEX_LATEST_ARRIVAL = 9 * 60;
const $ = id => document.getElementById(id);
let db;
let serviceWorkerRegistration;
let reloading = false;
let calendarDate = new Date();
let selectedWeekMonday = null;
let expandedDays = new Set();
const diagnosticEvents = [];
try {
  const savedEvents = JSON.parse(localStorage.getItem("suivi-pointages-diagnostic-log") || "[]");
  if (Array.isArray(savedEvents)) diagnosticEvents.push(...savedEvents.slice(-200));
} catch {}
function logDiagnostic(event, details={}) {
  diagnosticEvents.push({ at: new Date().toISOString(), event, details });
  if (diagnosticEvents.length > 200) diagnosticEvents.shift();
  try { localStorage.setItem("suivi-pointages-diagnostic-log", JSON.stringify(diagnosticEvents)); } catch {}
}

window.addEventListener("error", event => logDiagnostic("runtime-error", {
  message: String(event.message || "Erreur JavaScript").slice(0, 500),
  line: event.lineno || null,
  column: event.colno || null
}));
window.addEventListener("unhandledrejection", event => logDiagnostic("unhandled-rejection", {
  message: String(event.reason?.message || event.reason || "Promesse rejetée").slice(0, 500)
}));
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("controllerchange", () => {
  if (!reloading) { reloading = true; location.reload(); }
});

function showUpdateBanner() {
  if (serviceWorkerRegistration?.waiting && navigator.serviceWorker.controller) $("updateBanner").hidden = false;
}

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const button = $("themeToggle");
  button.textContent = dark ? "☀ Thème clair" : "☾ Thème sombre";
  button.setAttribute("aria-pressed", String(dark));
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0d0e10" : "#13a8dc";
}

applyTheme(document.documentElement.dataset.theme || "light");
$("themeToggle").addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(theme);
  try { localStorage.setItem("suivi-pointages-theme", theme); } catch {}
});

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  serviceWorkerRegistration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
  logDiagnostic("service-worker-registered", { scope: serviceWorkerRegistration.scope });
  const checkWaiting = () => showUpdateBanner();
  checkWaiting();
  serviceWorkerRegistration.addEventListener("updatefound", () => {
    logDiagnostic("service-worker-update-found");
    const worker = serviceWorkerRegistration.installing;
    worker?.addEventListener("statechange", () => {
      logDiagnostic("service-worker-state", { state: worker.state });
      if (worker.state === "installed") checkWaiting();
    });
  });
  serviceWorkerRegistration.update().then(() => {
    logDiagnostic("update-check-complete", { waiting: Boolean(serviceWorkerRegistration.waiting) });
    checkWaiting();
  }).catch(error => logDiagnostic("update-check-error", { message: String(error.message || error).slice(0, 500) }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") serviceWorkerRegistration.update().then(() => {
      logDiagnostic("update-check-visible", { waiting: Boolean(serviceWorkerRegistration.waiting) });
      checkWaiting();
    }).catch(error => logDiagnostic("update-check-error", { message: String(error.message || error).slice(0, 500) }));
  });
}

async function checkUpdatesManually() {
  const button = $("checkUpdates");
  button.disabled = true;
  button.textContent = "Vérification…";
  try {
    if (!serviceWorkerRegistration && "serviceWorker" in navigator) {
      serviceWorkerRegistration = await navigator.serviceWorker.getRegistration();
    }
    if (!serviceWorkerRegistration) {
      setNotice("La vérification des mises à jour n’est pas disponible dans ce navigateur.", "error");
      return;
    }
    await serviceWorkerRegistration.update();
    logDiagnostic("manual-update-check", { waiting: Boolean(serviceWorkerRegistration.waiting), installing: Boolean(serviceWorkerRegistration.installing) });
    if (serviceWorkerRegistration.waiting) {
      showUpdateBanner();
      setNotice("Une mise à jour est prête. Utilise le bandeau pour l’installer.");
    } else if (serviceWorkerRegistration.installing) {
      setNotice("Une mise à jour est en cours de téléchargement ; le bandeau apparaîtra lorsqu’elle sera prête.");
    } else {
      setNotice("La PWA est déjà à jour.");
    }
  } catch (error) {
    logDiagnostic("manual-update-check-error", { message: String(error.message || error).slice(0, 500) });
    setNotice("Impossible de vérifier les mises à jour : " + (error.message || error), "error");
  } finally {
    button.disabled = false;
    button.textContent = "↻ MAJ";
  }
}

$("applyUpdate").addEventListener("click", () => serviceWorkerRegistration?.waiting?.postMessage({ type: "SKIP_WAITING" }));
$("dismissUpdate").addEventListener("click", () => { $("updateBanner").hidden = true; });
$("checkUpdates").addEventListener("click", checkUpdatesManually);

async function exportDiagnosticLog() {
  let savedDayCount = null;
  try { savedDayCount = (await allDays()).length; } catch {}
  const registration = serviceWorkerRegistration || ("serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration().catch(() => null) : null);
  let cacheNames = [];
  try { cacheNames = "caches" in window ? await caches.keys() : []; } catch {}
  logDiagnostic("diagnostic-log-exported", { savedDayCount });
  const workerInfo = worker => worker ? { scriptURL: worker.scriptURL, state: worker.state } : null;
  const report = {
    app: { name: "Suivi des pointages", version: APP_VERSION, exportedAt: new Date().toISOString() },
    browser: { userAgent: navigator.userAgent, language: navigator.language, online: navigator.onLine, standalone: matchMedia("(display-mode: standalone)").matches },
    interface: { theme: document.documentElement.dataset.theme || "light", period: selectedRange() },
    serviceWorker: {
      supported: "serviceWorker" in navigator,
      controlled: Boolean(navigator.serviceWorker?.controller),
      controller: workerInfo(navigator.serviceWorker?.controller),
      registration: registration ? { scope: registration.scope, active: workerInfo(registration.active), waiting: workerInfo(registration.waiting), installing: workerInfo(registration.installing) } : null
    },
    cacheNames,
    storage: { indexedDBAvailable: "indexedDB" in window, savedDayCount },
    events: diagnosticEvents.slice()
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `SuiviPointages-journal-${stamp}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("exportLogs").addEventListener("click", () => exportDiagnosticLog().catch(error => {
  logDiagnostic("diagnostic-log-export-error", { message: String(error.message || error).slice(0, 500) });
  setNotice("Impossible de créer le journal : " + (error.message || error), "error");
}));

function openDb(){return new Promise((resolve,reject)=>{const request=indexedDB.open(DB_NAME,1);request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:"date"});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
function allDays(){return new Promise((resolve,reject)=>{const request=db.transaction(STORE).objectStore(STORE).getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
function putDays(days){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);days.forEach(day=>store.put(day));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function clearAndPut(days){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);store.clear();days.forEach(day=>store.put(day));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function toIsoDate(value){const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());return m?`${m[3]}-${m[2]}-${m[1]}`:null}
function fromIsoDate(value){const [y,m,d]=value.split("-");return `${d}/${m}/${y}`}
function isWeekend(iso){const [y,m,d]=iso.split("-").map(Number);return [0,6].includes(new Date(y,m-1,d).getDay())}
function setNotice(message,kind=""){const el=$("notice");el.textContent=message;el.className="notice"+(kind?` ${kind}`:"")}
function toMinutes(value){const m=/^(\d{1,2}):(\d{2})$/.exec(value||"");return m?Number(m[1])*60+Number(m[2]):null}
function formatAverage(minutes){if(minutes===null)return "--:--";const rounded=Math.round(minutes);return `${String(Math.floor(rounded/60)).padStart(2,"0")}:${String(rounded%60).padStart(2,"0")}`}
function selectedRange(){return {from:$("fromDate").value,to:$("toDate").value}}
function isoDate(date){return date.toISOString().slice(0,10)}
function sundayOf(monday){const date=new Date(monday+"T00:00:00Z");date.setUTCDate(date.getUTCDate()+6);return isoDate(date)}
function isoWeekNumber(date){const thursday=new Date(date);thursday.setUTCDate(thursday.getUTCDate()+3-((thursday.getUTCDay()+6)%7));const firstThursday=new Date(Date.UTC(thursday.getUTCFullYear(),0,4));firstThursday.setUTCDate(firstThursday.getUTCDate()+3-((firstThursday.getUTCDay()+6)%7));return 1+Math.round((thursday-firstThursday)/604800000)}
function renderWeekCalendar(){const year=calendarDate.getFullYear(),month=calendarDate.getMonth();$("calendarYear").textContent=year;$("calendarMonth").textContent=new Intl.DateTimeFormat("fr-FR",{month:"long",timeZone:"UTC"}).format(new Date(Date.UTC(year,month,1)));const body=$("weekCalendar");body.replaceChildren();const first=new Date(Date.UTC(year,month,1)),offset=(first.getUTCDay()+6)%7,daysInMonth=new Date(Date.UTC(year,month+1,0)).getUTCDate(),weekCount=Math.ceil((offset+daysInMonth)/7),gridStart=new Date(first);gridStart.setUTCDate(first.getUTCDate()-offset);for(let week=0;week<weekCount;week++){const start=new Date(gridStart);start.setUTCDate(gridStart.getUTCDate()+week*7);const monday=isoDate(start),row=document.createElement("tr");if(monday===selectedWeekMonday){row.className="selected-week";row.setAttribute("aria-selected","true")}const weekCell=document.createElement("td"),select=document.createElement("button");select.type="button";select.className="week-number";select.textContent=isoWeekNumber(start);select.setAttribute("aria-label","Afficher la semaine "+select.textContent);weekCell.append(select);row.append(weekCell);for(let day=0;day<7;day++){const date=new Date(start);date.setUTCDate(start.getUTCDate()+day);const cell=document.createElement("td");cell.textContent=date.getUTCDate();if(date.getUTCMonth()!==month)cell.className="outside-month";row.append(cell)}row.addEventListener("click",()=>selectWeek(monday));body.append(row)}}
function selectWeek(monday){selectedWeekMonday=monday;$("fromDate").value=monday;$("toDate").value=sundayOf(monday);renderWeekCalendar();render()}
function syncSelectedWeek(){const range=selectedRange();selectedWeekMonday=range.from&&range.to&&mondayOf(range.from)===range.from&&sundayOf(range.from)===range.to?range.from:null;renderWeekCalendar()}
function shiftCalendarMonth(amount){calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()+amount,1);renderWeekCalendar()}
function shiftCalendarYear(amount){calendarDate=new Date(calendarDate.getFullYear()+amount,calendarDate.getMonth(),1);renderWeekCalendar()}
function dailyCalculation(punches,active=false,nowMinutes=0){let total=0;const periods=[];for(let i=0;i<punches.length;i+=2){const rawStart=toMinutes(punches[i]);let start=rawStart;const lunchEnd=i===2?toMinutes(punches[1]):null;if(start!==null&&lunchEnd!==null)start=Math.max(start,lunchEnd+30);const isOpen=active&&!punches[i+1],end=punches[i+1]?toMinutes(punches[i+1]):active?nowMinutes:null,complete=end!==null&&start!==null&&end>=start,raw=end!==null&&start!==null&&end>=start?end-start:null,deducted=complete&&!isOpen?6.5:0,net=raw===null?0:isOpen?raw:Math.max(0,Math.round(raw-6.5));if(raw!==null)total+=net;periods.push({index:i/2,start,end,raw,deducted,net,ongoing:isOpen,complete})}const lunchStart=toMinutes(punches[1]),lunchReturn=toMinutes(punches[2]),lunchDuration=lunchStart!==null&&lunchReturn!==null?lunchReturn-lunchStart:null,acceptedReturn=lunchReturn!==null&&lunchStart!==null?Math.max(lunchReturn,lunchStart+30):lunchReturn,arrival=toMinutes(punches[0]),flexAdjustment=arrival===null?0:Math.max(0,arrival-FLEX_LATEST_ARRIVAL);return{total,effective:total,flexAdjustment,creditedTotal:total+flexAdjustment,arrival,periods,lunchStart,lunchReturn,lunchDuration,acceptedReturn}}
function detailBlock(title,text){const block=document.createElement("div"),heading=document.createElement("strong"),body=document.createElement("p");block.className="calculation-block";heading.textContent=title;body.textContent=text;block.append(heading,body);return block}
function buildCalculationDetails(day,nowMinutes){const wrap=document.createElement("div");wrap.className="calculation-details";if(day.estimated){wrap.append(detailBlock("Journée estimée","Aucun badgeage enregistré : effectif 0:00 ; total standard "+formatClock(day.total)+". Le crédit du jour est donc de 0:00."));return wrap}const calc=dailyCalculation(day.punches,day.date===day.today,nowMinutes);if(calc.lunchStart!==null&&calc.lunchReturn!==null){const duration=calc.lunchDuration,text=duration<30?"Pause réelle : "+formatClock(duration)+". Minimum 0:30 : le retour retenu est "+formatClock(calc.acceptedReturn)+" ; les "+formatClock(calc.acceptedReturn-calc.lunchReturn)+" avant cette heure ne sont pas comptées.":"Pause réelle : "+formatClock(duration)+". Le minimum de 0:30 est respecté ; retour retenu à "+formatClock(calc.acceptedReturn)+".";wrap.append(detailBlock("Pause déjeuner",text))}else if(calc.lunchStart!==null){wrap.append(detailBlock("Pause déjeuner","Sortie enregistrée à "+formatClock(calc.lunchStart)+" ; le retour n’est pas encore badgeé."))}for(const period of calc.periods){const label=period.index===0?"Matin":period.index===1?"Après-midi":"Période "+(period.index+1);let text;if(period.ongoing){text=period.start===null?"Intervalle en cours non calculable.":formatClock(period.start)+" → maintenant ("+formatClock(period.end)+") : "+formatClock(period.raw)+" écoulées, sans déduction de pause tant que la demi-journée est en cours."}else if(!period.complete){text="Sortie manquante : cet intervalle incomplet n’est pas compté."}else{text=formatClock(period.start)+" → "+formatClock(period.end)+" : "+formatClock(period.raw)+" brutes − 0:06:30 de pause courte = "+formatClock(period.net)+" retenues après arrondi."}wrap.append(detailBlock(label,text))}const flexText=calc.arrival===null?"Aucun horaire d’arrivée : ajustement de 0:00.":"Total = Effectif + max(0, arrivée − 09:00). Arrivée à "+formatClock(calc.arrival)+" ; ajustement appliqué : +"+formatClock(calc.flexAdjustment)+".";wrap.append(detailBlock("Règle uniforme de flexibilité",flexText));wrap.append(detailBlock("Résultat du jour","Effectif "+formatClock(day.effective)+" · Total "+formatClock(day.total)+" · Théorique "+formatClock(day.theoretical)+" · Crédit/débit "+formatClock(day.credit,true)+"."));return wrap}
function mondayOf(iso){const date=new Date(`${iso}T00:00:00Z`);date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);return date.toISOString().slice(0,10)}
function standardMinutes(iso){const friday=new Date(`${iso}T00:00:00Z`).getUTCDay()===5;return Math.round(270-6.5)+Math.round((friday?150:210)-6.5)}
function formatDuration(minutes,withSign=false){if(minutes===null)return "--:--";const rounded=Math.round(Math.abs(minutes)),sign=withSign?(minutes>0?"+":minutes<0?"−":""):"";return `${sign}${Math.floor(rounded/60)} h ${String(rounded%60).padStart(2,"0")}`}
function formatClock(minutes,withSign=false){const rounded=Math.round(Math.abs(minutes)),sign=withSign&&minutes<0?"-":"";return `${sign}${Math.floor(rounded/60)}:${String(rounded%60).padStart(2,"0")}`}
async function render(){
  const days=(await allDays()).sort((a,b)=>a.date.localeCompare(b.date)),{from,to}=selectedRange();
  const filtered=days.filter(day=>(!from||day.date>=from)&&(!to||day.date<=to));
  const arrivals=filtered.map(day=>toMinutes(day.punches[0])).filter(value=>value!==null);
  const departures=filtered.filter(day=>day.punches.length>=4).map(day=>toMinutes(day.punches.at(-1))).filter(value=>value!==null);
  const lunches=filtered.map(day=>day.punches.length>=3?toMinutes(day.punches[2])-toMinutes(day.punches[1]):null).filter(value=>value!==null&&value>=0);
  const average=values=>values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
  $("average").textContent=formatAverage(average(arrivals));
  $("lunchAverage").textContent=formatDuration(average(lunches));
  $("departureAverage").textContent=formatAverage(average(departures));
  $("daysCount").textContent=arrivals.length;
  $("totalCount").textContent=days.length;
  $("periodLabel").textContent=from&&to?`${fromIsoDate(from)} au ${fromIsoDate(to)}`:"Toutes les dates enregistrées";

  const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`,records=new Map(filtered.map(day=>[day.date,day])),weeks=new Map();
  for(const day of filtered){const key=mondayOf(day.date);if(!weeks.has(key))weeks.set(key,[]);weeks.get(key).push(day)}
  let recordedMinutes=0,estimatedMinutes=0,estimated=0,balance=0,calculatedWeeks=0,cumulativeCredit=0;
  const detailRows=[];
  for(const monday of weeks.keys()){
    const start=new Date(`${monday}T00:00:00Z`);let weekMinutes=0,weekTarget=0,weekDays=0;
    for(let offset=0;offset<5;offset++){
      const date=new Date(start);date.setUTCDate(start.getUTCDate()+offset);const iso=date.toISOString().slice(0,10);
      if((from&&iso<from)||(to&&iso>to)||iso>today)continue;
      weekDays++;const record=records.get(iso),theoretical=standardMinutes(iso),nowMinutes=now.getHours()*60+now.getMinutes(),calculation=record?dailyCalculation(record.punches,iso===today,nowMinutes):null,effective=calculation?calculation.effective:0,total=record?calculation.creditedTotal:theoretical;
      if(record)recordedMinutes+=effective;else{estimatedMinutes+=theoretical;estimated++}
      const credit=total-theoretical;cumulativeCredit+=credit;weekMinutes+=total;weekTarget+=theoretical;
      detailRows.push({date:iso,punches:record?.punches||[],theoretical,effective,total,credit,cumulative:cumulativeCredit,flexAdjustment:calculation?.flexAdjustment||0,estimated:!record,today,nowMinutes});
    }
    if(weekDays){balance+=weekMinutes-weekTarget;calculatedWeeks++}
  }
  $("recordedTotal").textContent=formatDuration(recordedMinutes);
  $("estimatedTotal").textContent=formatDuration(estimatedMinutes);
  $("workedTotal").textContent=formatDuration(recordedMinutes+estimatedMinutes);
  $("estimatedDays").textContent=`horaires standard appliqués : ${estimated} jour${estimated===1?"":"s"}`;
  $("weeklyBalance").textContent=formatDuration(calculatedWeeks?balance:null,true);
  $("weeksCount").textContent=`${calculatedWeeks} semaine${calculatedWeeks===1?"":"s"} calculée${calculatedWeeks===1?"":"s"}`;

  const body=$("daysTable");body.replaceChildren();
  for(const day of detailRows){const tr=document.createElement("tr");if(day.estimated)tr.className="estimated-row";const date=document.createElement("td");date.className="date-cell";date.append(document.createTextNode(fromIsoDate(day.date)));const extra=document.createElement("tr"),extraCell=document.createElement("td"),toggle=document.createElement("button");extra.className="calculation-row";extra.hidden=!expandedDays.has(day.date);extraCell.colSpan=10;extraCell.append(buildCalculationDetails(day,day.nowMinutes));extra.append(extraCell);toggle.type="button";toggle.className="calculation-toggle";toggle.textContent=extra.hidden?"Calcul +":"Calcul −";toggle.setAttribute("aria-expanded",String(!extra.hidden));toggle.setAttribute("aria-label",(extra.hidden?"Afficher":"Masquer")+" le calcul du "+fromIsoDate(day.date));toggle.addEventListener("click",()=>{extra.hidden=!extra.hidden;if(extra.hidden)expandedDays.delete(day.date);else expandedDays.add(day.date);toggle.textContent=extra.hidden?"Calcul +":"Calcul −";toggle.setAttribute("aria-expanded",String(!extra.hidden));toggle.setAttribute("aria-label",(extra.hidden?"Afficher":"Masquer")+" le calcul du "+fromIsoDate(day.date))});date.append(toggle);if(day.estimated)date.title="Horaires standard estimés";tr.append(date);for(let i=0;i<4;i++){const td=document.createElement("td");td.className="punch-cell";td.textContent=day.punches[i]||"";tr.append(td)}[day.theoretical,day.effective,day.total,day.credit,day.cumulative].forEach((value,index)=>{const td=document.createElement("td");td.className="duration-cell";td.textContent=formatClock(value,index>=3);tr.append(td)});body.append(tr,extra)}
  $("emptyState").hidden=detailRows.length>0;
}
function normalizeRows(lines){const result=[];for(const line of lines){const parts=String(line).trim().split(/\t+/),date=toIsoDate(parts.shift()||""),punches=parts.filter(x=>/^\d{1,2}:\d{2}$/.test(x));if(!date||isWeekend(date)||!punches.length)continue;result.push({date,punches})}return result}
async function importLines(lines,source="Import"){const incoming=normalizeRows(lines),existing=new Map((await allDays()).map(x=>[x.date,x])),counts={added:0,updated:0,unchanged:0};for(const row of incoming){const old=existing.get(row.date);if(!old)counts.added++;else if(JSON.stringify(old.punches)!==JSON.stringify(row.punches))counts.updated++;else counts.unchanged++;existing.set(row.date,row)}await putDays(incoming);await render();logDiagnostic("data-import",{source,...counts});setNotice(`${source} : ${counts.added} ajoutée(s), ${counts.updated} mise(s) à jour, ${counts.unchanged} déjà à jour.`,"success");return counts}
window.addEventListener("message",async event=>{if(event.origin!==ALLOWED_IMPORT_ORIGIN||!event.data)return;if(event.data.type==="POINTAGES_PWA_HELLO"){event.source?.postMessage({type:"POINTAGES_PWA_READY"},event.origin);return}if(event.data.type==="POINTAGES_IMPORT_WEEK"&&Array.isArray(event.data.rows)){const result=await importLines(event.data.rows);event.source?.postMessage({type:"POINTAGES_IMPORT_RESULT",...result},event.origin)}});
$("applyDates").addEventListener("click",render);
$("applyDates").addEventListener("click",syncSelectedWeek);
$("previousMonth").addEventListener("click",()=>shiftCalendarMonth(-1));
$("nextMonth").addEventListener("click",()=>shiftCalendarMonth(1));
$("previousYear").addEventListener("click",()=>shiftCalendarYear(-1));
$("nextYear").addEventListener("click",()=>shiftCalendarYear(1));
$("backup").addEventListener("click",async()=>{const blob=new Blob([JSON.stringify({version:1,days:await allDays()},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="SuiviPointages-backup.json";a.click();URL.revokeObjectURL(url)});
$("restore").addEventListener("click",()=>$("jsonFile").click());
$("jsonFile").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;const data=JSON.parse(await file.text()),days=Array.isArray(data.days)?data.days.filter(x=>x&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Array.isArray(x.punches)&&x.punches.length):[];await clearAndPut(days);await render();setNotice(`${days.length} journée(s) restaurée(s).`,"success");e.target.value=""});
async function start(){logDiagnostic("app-start", { version: APP_VERSION });db=await openDb();const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;$("fromDate").value=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-01`;$("toDate").value=today;selectedWeekMonday=mondayOf(today);calendarDate=new Date(now.getFullYear(),now.getMonth(),1);$("fromDate").value=selectedWeekMonday;$("toDate").value=sundayOf(selectedWeekMonday);renderWeekCalendar();await render();setInterval(()=>render().catch(()=>{}),60*1000);registerServiceWorker().catch(error=>logDiagnostic("service-worker-registration-error",{message:String(error.message||error).slice(0,500)}));setNotice("PWA prête. Utilise le favori d'importation pour ajouter une semaine.")}
start().catch(error=>setNotice(`Erreur de stockage : ${error.message}`,"error"));
