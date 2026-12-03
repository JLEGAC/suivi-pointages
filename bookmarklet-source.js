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
    window.open("https://groupe-installux.kelio.io/open/bwt/portail.jsp#resultats", "_blank");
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

  const slot = "__suiviPointagesPwaWindow";
  let popup = window[slot];
  if (!popup || popup.closed) {
    popup = window.open(url, "SuiviPointagesPWA");
    if (!popup) return;
    window[slot] = popup;
  } else {
    popup.focus();
  }

  let timer;
  let imported = false;
  const listener = event => {
    if (event.origin !== origin || event.source !== popup) return;
    if (event.data?.type === "POINTAGES_PWA_READY" && !imported) {
      imported = true;
      clearInterval(timer);
      popup.postMessage({ type: "POINTAGES_IMPORT_WEEK", rows }, origin);
      return;
    }
    if (event.data?.type === "POINTAGES_IMPORT_RESULT") {
      const calendarDocument = documents.find(doc => doc.querySelector("a.calSemaine")) || document;
      const weekLink = calendarDocument.querySelector("a.calSemaine");
      const calendar = weekLink?.closest("table");
      const bounds = calendar?.getBoundingClientRect();
      const notice = calendarDocument.createElement("div");
      notice.textContent = `Ajoutées : ${event.data.added}\nMises à jour : ${event.data.updated}\nDéjà à jour : ${event.data.unchanged}`;
      notice.style.cssText = "position:fixed;z-index:999999;box-sizing:border-box;width:180px;padding:8px 10px;background:#1ba6db;color:white;font-family:Arial,sans-serif;font-size:12px;line-height:1.5;white-space:pre-line;text-align:center;";
      if (bounds) {
        notice.style.top = `${bounds.bottom + 6}px`;
        notice.style.left = `${bounds.left}px`;
      } else {
        notice.style.top = "15px";
        notice.style.right = "15px";
      }
      calendarDocument.body.appendChild(notice);
      setTimeout(() => notice.remove(), 5000);
      window.removeEventListener("message", listener);
    }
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
