(() => {
  const url = "https://jlegac.github.io/suivi-pointages/";
  const origin = new URL(url).origin;
  const documents = [document];
  const scanFrames = win => {
    for (let i = 0; i < win.frames.length; i++) {
      try {
        documents.push(win.frames[i].document);
        scanFrames(win.frames[i]);
      } catch {}
    }
  };
  scanFrames(window);

  const table = documents
    .flatMap(doc => [...doc.querySelectorAll("table.bordered")])
    .find(element => element.querySelector("a[onclick*=\"fcAfficherBadgeagesJour\"]"));
  if (!table) {
    alert("Tableau des présences introuvable. Ouvre l’écran Présence.");
    return;
  }

  const rows = [...table.querySelectorAll(":scope>tbody>tr")]
    .map(row => {
      const date = row.querySelector("a[onclick*=\"fcAfficherBadgeagesJour\"]")?.textContent.trim();
      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(date || "")) return null;
      const [day, month, year] = date.split("/").map(Number);
      if ([0, 6].includes(new Date(year, month - 1, day).getDay())) return null;
      const punches = [...row.querySelectorAll("td")]
        .filter(cell => cell.getAttribute("width") === "*")
        .map(cell => cell.textContent.match(/\b\d{2}:\d{2}\b/)?.[0])
        .filter(Boolean);
      return punches.length ? `${date}\t${punches.join("\t")}` : null;
    })
    .filter(Boolean);

  const popup = window.open(url, "SuiviPointagesPWA");
  if (!popup) return;
  let timer;
  const listener = event => {
    if (event.origin !== origin || event.data?.type !== "POINTAGES_PWA_READY") return;
    clearInterval(timer);
    window.removeEventListener("message", listener);
    popup.postMessage({ type: "POINTAGES_IMPORT_WEEK", rows }, origin);
  };
  window.addEventListener("message", listener);
  timer = setInterval(() => {
    if (popup.closed) {
      clearInterval(timer);
      window.removeEventListener("message", listener);
      return;
    }
    popup.postMessage({ type: "POINTAGES_PWA_HELLO" }, origin);
  }, 300);
})();
