// Remplacer cette URL par l'URL GitHub Pages du dépôt.
const PWA_URL = "https://VOTRE-COMPTE.github.io/kelio-timesheets/";
const PWA_ORIGIN = new URL(PWA_URL).origin;

(async () => {
  const docs = [document];
  const scan = win => {
    for (let i = 0; i < win.frames.length; i++) {
      try { docs.push(win.frames[i].document); scan(win.frames[i]); } catch {}
    }
  };
  scan(window);
  const table = docs.flatMap(doc => [...doc.querySelectorAll("table.bordered")])
    .find(el => el.querySelector('a[onclick*="fcAfficherBadgeagesJour"]'));
  const rows = [...table.querySelectorAll(":scope>tbody>tr")].map(row => {
    const date = row.querySelector('a[onclick*="fcAfficherBadgeagesJour"]')?.textContent.trim();
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(date || "")) return null;
    const [day, month, year] = date.split("/").map(Number);
    if ([0, 6].includes(new Date(year, month - 1, day).getDay())) return null;
    const punches = [...row.querySelectorAll('td[width="*"]')]
      .map(cell => cell.textContent.match(/\b\d{2}:\d{2}\b/)?.[0] || "").filter(Boolean);
    return punches.length ? `${date}\t${punches.join("\t")}` : null;
  }).filter(Boolean);

  const popup = window.open(PWA_URL, "KelioTimesheetsPWA");
  if (!popup) return;
  const ready = new Promise(resolve => {
    const listener = event => {
      if (event.origin === PWA_ORIGIN && event.data?.type === "KELIO_PWA_READY") {
        window.removeEventListener("message", listener);
        resolve();
      }
    };
    window.addEventListener("message", listener);
    const timer = setInterval(() => {
      if (popup.closed) { clearInterval(timer); window.removeEventListener("message", listener); return; }
      popup.postMessage({ type: "KELIO_PWA_HELLO" }, PWA_ORIGIN);
    }, 300);
  });
  await ready;
  popup.postMessage({ type: "KELIO_WEEK", rows }, PWA_ORIGIN);
})();
