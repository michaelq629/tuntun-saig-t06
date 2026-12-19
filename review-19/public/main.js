(() => {
  const { S, applyLang, go, load, api, renderAll } = window.R19;
  applyLang();
  go(location.hash.slice(1), { replace: true });
  document.getElementById("roleOwner").onclick = () => { go("queue"); window.R19Tour.maybeAuto(); };
  document.getElementById("roleAdmin").onclick = () => go("admin");
  load().then(async () => {
    window.R19Pages.loadThemes();
    const { ok, j } = await api("/api/eval");
    if (ok) {
      S.judge.evalSaved = j;
      const held = j.accuracy?.default?.heldout;
      if (held) S.judge.accHeldSaved = { accuracy: held.accuracy, n: held.n, correct: held.correct };
      renderAll();
    }
    if (S.view === "queue") window.R19Tour.maybeAuto();
  });
  window.R19Pages.connect();
})();
