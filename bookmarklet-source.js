(() => {
  const kelioHome = "https://groupe-installux.kelio.io/";
  const kelioOrigin = new URL(kelioHome).origin;
  const resultsUrl = `${kelioHome}open/bwt/portail.jsp#resultats`;
  const pwaUrl = "https://jlegac.github.io/suivi-pointages/";
  const pwaOrigin = new URL(pwaUrl).origin;

  // Hors Kelio : ouvrir l’accueil dans un nouvel onglet et garder la page actuelle.
  if (location.origin !== kelioOrigin) {
    const kelioTab = window.open(kelioHome, "_blank");
    if (!kelioTab) alert("Le navigateur a bloqué le nouvel onglet Kelio. Autorise les fenêtres pop-up pour cette page, puis reclique sur le favori.");
    return;
  }

  const documents = [document];
  const scanFrames = win => {
    for (let i = 0; i < win.frames.length; i++) {
      try { documents.push(win.frames[i].document); scanFrames(win.frames[i]); } catch {}
    }
  };
  scanFrames(window);

  const candidates = [];
  for (const doc of documents) {
    for (const table of doc.querySelectorAll("table")) {
      if (!table.querySelector('a[onclick*="fcAfficherBadgeagesJour"], img[src*="/images/badgeage/"]')) continue;
      const rows = [...table.querySelectorAll("tr")].map(row => {
        const cells = [...row.querySelectorAll(":scope>td,:scope>th")];
        const date = row.querySelector('a[onclick*="fcAfficherBadgeagesJour"]')?.textContent.trim()
          || cells.find(cell => /^\d{2}\/\d{2}\/\d{4}$/.test(cell.textContent.trim()))?.textContent.trim();
        if (!date || !/^\d{2}\/\d{2}\/\d{4}$/.test(date)) return null;
        const [day, month, year] = date.split("/").map(Number);
        if ([0, 6].includes(new Date(year, month - 1, day).getDay())) return null;
        const punches = [], origins = [];
        for (const cell of cells.slice(2, 6)) {
          const time = cell.textContent.match(/\b\d{1,2}:\d{2}\b/)?.[0];
          if (!time) continue;
          punches.push(time);
          const icon = [...cell.querySelectorAll("img")].find(img => /\/images\/badgeage\//.test(img.getAttribute("src") || ""));
          origins.push(icon ? { src: icon.getAttribute("src"), alt: icon.alt || "", title: icon.title || "" } : null);
        }
        const kelio = cells.length >= 12 ? {
          theoretical: cells[7]?.textContent.trim() || "",
          effective: cells[8]?.textContent.trim() || "",
          total: cells[9]?.textContent.trim() || "",
          creditDay: cells[10]?.textContent.trim() || "",
          creditTotal: cells[11]?.textContent.trim() || ""
        } : null;
        return punches.length || kelio ? { date, punches, origins, kelio } : null;
      }).filter(Boolean);
      if (rows.length) candidates.push({ table, rows, columns: Math.max(...[...table.querySelectorAll("tr")].map(row => row.querySelectorAll(":scope>td,:scope>th").length)) });
    }
  }

  if (!candidates.length) {
    location.assign(resultsUrl);
    return;
  }

  // La page Kelio peut contenir plusieurs copies imbriquées ; garder le tableau le plus complet.
  candidates.sort((a, b) => b.rows.length - a.rows.length || b.columns - a.columns);
  const selected = candidates[0];
  const rowsByDate = new Map(selected.rows.map(row => [row.date, row]));
  const rows = [...rowsByDate.values()].sort((a, b) => {
    const [ad, am, ay] = a.date.split("/").map(Number), [bd, bm, by] = b.date.split("/").map(Number);
    return new Date(ay, am - 1, ad) - new Date(by, bm - 1, bd);
  });

  const slot = "__suiviPointagesPwaWindow";
  let popup = window[slot];
  if (!popup || popup.closed) {
    popup = window.open(pwaUrl, "SuiviPointagesPWA");
    if (!popup) { alert("Autorise l’ouverture de la PWA pour importer la semaine."); return; }
    window[slot] = popup;
  } else popup.focus();

  let timer, sent = false;
  const listener = event => {
    if (event.origin !== pwaOrigin || event.source !== popup) return;
    if (event.data?.type === "POINTAGES_PWA_READY" && !sent) {
      sent = true; clearInterval(timer);
      popup.postMessage({ type: "POINTAGES_IMPORT_WEEK", rows }, pwaOrigin);
    } else if (event.data?.type === "POINTAGES_IMPORT_RESULT") {
      alert(event.data.error
        ? "L’import a échoué. Consulte le journal de la PWA."
        : `Import terminé. Badgeages : ${event.data.added} ajoutée(s), ${event.data.updated} mise(s) à jour, ${event.data.unchanged} inchangée(s). Références Kelio reçues : ${event.data.referencesAdded + event.data.referencesUpdated + event.data.referencesUnchanged}.`);
      window.removeEventListener("message", listener);
    }
  };
  window.addEventListener("message", listener);
  timer = setInterval(() => {
    if (popup.closed) { clearInterval(timer); window.removeEventListener("message", listener); return; }
    popup.postMessage({ type: "POINTAGES_PWA_HELLO" }, pwaOrigin);
  }, 300);
})();
