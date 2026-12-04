(() => {
  const pwaUrl = "https://jlegac.github.io/suivi-pointages/";
  const pwaOrigin = new URL(pwaUrl).origin;
  const docs = [document];
  const scanFrames = win => {
    for (let i = 0; i < win.frames.length; i++) {
      try { docs.push(win.frames[i].document); scanFrames(win.frames[i]); } catch {}
    }
  };
  scanFrames(window);

  const datePattern = /^\d{2}\/\d{2}\/\d{4}$/;
  const candidates = [];
  for (const doc of docs) {
    for (const [tableIndex, table] of [...doc.querySelectorAll("table")].entries()) {
      const rows = [...table.querySelectorAll("tr")].map(row => {
        const cells = [...row.querySelectorAll(":scope>td,:scope>th")];
        const dateCell = cells.find(cell => datePattern.test(cell.textContent.trim().replace(/\u00a0/g, " ")));
        if (!dateCell) return null;
        const date = dateCell.textContent.trim().replace(/\u00a0/g, " ");
        const badgeages = cells.slice(2, 6).map(cell => {
          const time = cell.textContent.match(/\b\d{1,2}:\d{2}\b/)?.[0] || "";
          const icon = [...cell.querySelectorAll("img")].find(img => /\/badgeage\//.test(img.getAttribute("src") || ""));
          return time ? { time, origin: icon ? { src: icon.getAttribute("src"), alt: icon.alt || "", title: icon.title || "" } : null } : null;
        }).filter(Boolean);
        const kelio = cells.length >= 12 ? {
          theoretical: cells[7]?.textContent.trim() || "",
          effective: cells[8]?.textContent.trim() || "",
          total: cells[9]?.textContent.trim() || "",
          creditDay: cells[10]?.textContent.trim() || "",
          creditTotal: cells[11]?.textContent.trim() || ""
        } : null;
        const [day, month, year] = date.split("/").map(Number);
        if ([0, 6].includes(new Date(year, month - 1, day).getDay())) return null;
        return { date, punches: badgeages.map(item => item.time), origins: badgeages.map(item => item.origin), kelio };
      }).filter(Boolean);
      if (rows.length) {
        const signature = JSON.stringify(rows.map(row => [row.date, row.punches, row.origins.map(origin => origin?.src || "")]));
        candidates.push({ doc, tableIndex, rows, signature, columns: Math.max(...[...table.querySelectorAll("tr")].map(row => row.querySelectorAll(":scope>td,:scope>th").length)) });
      }
    }
  }
  if (!candidates.length) {
    window.open("https://groupe-installux.kelio.io/open/bwt/portail.jsp#resultats", "_blank");
    alert("Aucun tableau de présence détecté. Ouvre la semaine Kelio, puis relance le favori.");
    return;
  }

  // Kelio peut imbriquer plusieurs copies du même tableau. Garder la version la plus riche.
  const unique = new Map();
  for (const candidate of candidates) {
    const previous = unique.get(candidate.signature);
    if (!previous || candidate.columns > previous.columns) unique.set(candidate.signature, candidate);
  }
  const selected = [...unique.values()].sort((a, b) => b.rows.length - a.rows.length || b.columns - a.columns)[0];
  const rows = selected.rows;

  const slot = "__suiviPointagesPwaWindow";
  let popup = window[slot];
  if (!popup || popup.closed) {
    popup = window.open(pwaUrl, "SuiviPointagesPWA");
    if (!popup) { alert("Autorise l’ouverture de la PWA pour lancer l’import."); return; }
    window[slot] = popup;
  } else popup.focus();

  let timer, imported = false;
  const listener = event => {
    if (event.origin !== pwaOrigin || event.source !== popup) return;
    if (event.data?.type === "POINTAGES_PWA_READY" && !imported) {
      imported = true; clearInterval(timer);
      popup.postMessage({ type: "POINTAGES_IMPORT_WEEK", rows }, pwaOrigin);
      return;
    }
    if (event.data?.type === "POINTAGES_IMPORT_RESULT") {
      const calendarDoc = docs.find(doc => doc.querySelector("a.calSemaine")) || document;
      const calendar = calendarDoc.querySelector("a.calSemaine")?.closest("table");
      const bounds = calendar?.getBoundingClientRect();
      const notice = calendarDoc.createElement("div");
      notice.textContent = event.data.error
        ? "Échec de l’import dans la PWA. Consulte son journal."
        : `Badgeages : ${event.data.added} ajoutée(s), ${event.data.updated} mise(s) à jour, ${event.data.unchanged} inchangée(s).\nRéférences Kelio : ${event.data.referencesAdded + event.data.referencesUpdated + event.data.referencesUnchanged} reçue(s).`;
      notice.style.cssText = "position:fixed;z-index:999999;box-sizing:border-box;max-width:340px;padding:9px 12px;background:#1ba6db;color:white;font:12px/1.5 Arial,sans-serif;white-space:pre-line;";
      if (bounds) { notice.style.top = `${bounds.bottom + 6}px`; notice.style.left = `${bounds.left}px`; }
      else { notice.style.top = "15px"; notice.style.right = "15px"; }
      calendarDoc.body.appendChild(notice); setTimeout(() => notice.remove(), 6500);
      window.removeEventListener("message", listener);
    }
  };
  window.addEventListener("message", listener);
  timer = setInterval(() => {
    if (popup.closed) { clearInterval(timer); window.removeEventListener("message", listener); return; }
    popup.postMessage({ type: "POINTAGES_PWA_HELLO" }, pwaOrigin);
  }, 300);
})();
