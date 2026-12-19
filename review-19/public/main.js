(() => {
  const { S, applyLang, go, load, api, renderAll } = window.R19;
  applyLang();
  go(location.hash.slice(1) || "queue");
  load().then(async () => {
    window.R19Pages.loadThemes();
    const { ok, j } = await api("/api/eval");
    if (ok) {
      S.judge.evalSaved = j;
      const held = j.accuracy?.default?.heldout;
      if (held) S.judge.accHeldSaved = { accuracy: held.accuracy, n: held.n, correct: held.correct };
      renderAll();
    }
    window.R19Tour.maybeAuto();
  });
  window.R19Pages.connect();
})();
