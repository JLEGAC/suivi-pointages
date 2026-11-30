const DB_NAME = "KelioTimesheetsPWA";
const STORE = "days";
const ALLOWED_IMPORT_ORIGIN = "https://groupe-installux.kelio.io";
const $ = id => document.getElementById(id);
let db;
let serviceWorkerRegistration;
let reloading = false;
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("controllerchange", () => {
  if (!reloading) { reloading = true; location.reload(); }
});

function showUpdateBanner() {
  if (serviceWorkerRegistration?.waiting && navigator.serviceWorker.controller) $("updateBanner").hidden = false;
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  serviceWorkerRegistration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
  const checkWaiting = () => showUpdateBanner();
  checkWaiting();
  serviceWorkerRegistration.addEventListener("updatefound", () => {
    const worker = serviceWorkerRegistration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") checkWaiting();
    });
  });
  serviceWorkerRegistration.update().then(checkWaiting).catch(() => {});
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") serviceWorkerRegistration.update().then(checkWaiting).catch(() => {});
  });
  setInterval(() => serviceWorkerRegistration.update().then(checkWaiting).catch(() => {}), 60 * 60 * 1000);
}

$("applyUpdate").addEventListener("click", () => serviceWorkerRegistration?.waiting?.postMessage({ type: "SKIP_WAITING" }));
$("dismissUpdate").addEventListener("click", () => { $("updateBanner").hidden = true; });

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
function selectedRange(){return {from:$ ("fromDate").value,to:$ ("toDate").value}}
async function render(){const days=(await allDays()).sort((a,b)=>a.date.localeCompare(b.date)),{from,to}=selectedRange(),filtered=days.filter(x=>(!from||x.date>=from)&&(!to||x.date<=to)),arrivals=filtered.map(x=>toMinutes(x.punches[0])).filter(x=>x!==null),mean=arrivals.length?arrivals.reduce((a,b)=>a+b,0)/arrivals.length:null;$("average").textContent=formatAverage(mean);$("daysCount").textContent=arrivals.length;$("totalCount").textContent=days.length;$("periodLabel").textContent=from&&to?`${fromIsoDate(from)} au ${fromIsoDate(to)}`:"Toutes les dates enregistrées";const body=$("daysTable");body.replaceChildren();for(const day of filtered){const tr=document.createElement("tr"),date=document.createElement("td"),arrival=document.createElement("td"),punches=document.createElement("td");date.textContent=fromIsoDate(day.date);arrival.textContent=day.punches[0]||"—";punches.className="punches";punches.textContent=day.punches.join("   ");tr.append(date,arrival,punches);body.append(tr)}$("emptyState").hidden=filtered.length>0}
function normalizeRows(lines){const result=[];for(const line of lines){const parts=String(line).trim().split(/\t+/),date=toIsoDate(parts.shift()||""),punches=parts.filter(x=>/^\d{1,2}:\d{2}$/.test(x));if(!date||isWeekend(date)||!punches.length)continue;result.push({date,punches})}return result}
async function importLines(lines,source="Import"){const incoming=normalizeRows(lines),existing=new Map((await allDays()).map(x=>[x.date,x])),counts={added:0,updated:0,unchanged:0};for(const row of incoming){const old=existing.get(row.date);if(!old)counts.added++;else if(JSON.stringify(old.punches)!==JSON.stringify(row.punches))counts.updated++;else counts.unchanged++;existing.set(row.date,row)}await putDays(incoming);await render();setNotice(`${source} : ${counts.added} ajoutée(s), ${counts.updated} mise(s) à jour, ${counts.unchanged} déjà à jour.`,"success");return counts}
window.addEventListener("message",async event=>{if(event.origin!==ALLOWED_IMPORT_ORIGIN||!event.data)return;if(event.data.type==="POINTAGES_PWA_HELLO"){event.source?.postMessage({type:"POINTAGES_PWA_READY"},event.origin);return}if(event.data.type==="POINTAGES_IMPORT_WEEK"&&Array.isArray(event.data.rows)){const result=await importLines(event.data.rows);event.source?.postMessage({type:"POINTAGES_IMPORT_RESULT",...result},event.origin)}});
$("applyDates").addEventListener("click",render);
$("importTsv").addEventListener("click",()=>$("tsvFile").click());
$("tsvFile").addEventListener("change",async e=>{const file=e.target.files[0];if(file)await importLines((await file.text()).split(/\r?\n/),file.name);e.target.value=""});
$("backup").addEventListener("click",async()=>{const blob=new Blob([JSON.stringify({version:1,days:await allDays()},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="SuiviPointages-backup.json";a.click();URL.revokeObjectURL(url)});
$("restore").addEventListener("click",()=>$("jsonFile").click());
$("jsonFile").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;const data=JSON.parse(await file.text()),days=Array.isArray(data.days)?data.days.filter(x=>x&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Array.isArray(x.punches)&&x.punches.length):[];await clearAndPut(days);await render();setNotice(`${days.length} journée(s) restaurée(s).`,"success");e.target.value=""});
async function start(){db=await openDb();const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;$("fromDate").value=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-01`;$("toDate").value=today;await render();registerServiceWorker().catch(()=>{});setNotice("PWA prête. Utilise le favori d'importation pour ajouter une semaine.")}
start().catch(error=>setNotice(`Erreur de stockage : ${error.message}`,"error"));
