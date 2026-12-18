// Judge demo (one step per acceptance criterion, each performed live on the built-in library)
// and the first-visit tutorial (4 steps, replay with 演示教程).
(() => {
  const $ = (s) => document.querySelector(s);
  const { run, tab, exportAll, selftest, clearFilters, renderCams } = window.APPFN;
  const S = window.APP;
  const EXAMPLE = '下午3点后穿红外套、背黑色双肩包的人';
  const flash = (sel) => { const el = $(sel); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); };

  const STEPS = [
    {
      title: '10 条描述，前 5 命中 ≥7 条', pts: 40,
      say: '我们用 10 条值班民警风格的描述逐条查询，看前 5 张里有没有真正符合的人（绿框 = 符合）。',
      async act() {
        const r = await selftest(10);
        flash('#kpiHits');
        return { ok: r.hits >= 7, text: `命中 ${r.hits}/10 ${r.hits >= 7 ? '✓' : '✗'}（验收线 7/10）` };
      },
    },
    {
      title: '查询一次 ≤30 秒', pts: 20,
      say: `输入订单原句“${EXAMPLE}”，看一次查询用了几秒。`,
      async act() {
        tab('search'); $('#q').value = EXAMPLE; clearFilters(false); S.fresh = true;
        const r = await run();
        flash('#qTime');
        const s = r.roundTripMs / 1000;
        return { ok: s <= 30, text: `本次查询 ${s.toFixed(2)} 秒 ${s <= 30 ? '✓' : '✗'}（验收线 ≤30 秒）` };
      },
    },
    {
      title: '时间段、摄像头筛选可用', pts: 15,
      say: '句子里的“下午3点后”已自动填入时间段；再把摄像头限定为 C02 步行街，结果全部落在 15:00 以后、C02。',
      async act() {
        tab('search'); $('#q').value = EXAMPLE;
        $('#fFrom').value = '15:00'; $('#fTo').value = ''; S.cams.clear(); S.cams.add('C02'); renderCams();
        const r = await run();
        flash('#filters');
        const okAll = r.results.every((x) => x.camera === 'C02' && x.time.slice(11, 16) >= '15:00');
        return { ok: okAll, text: `${r.results.length} 张结果全部是 C02、15:00 以后 ${okAll ? '✓' : '✗'}` };
      },
    },
    {
      title: '图片一键导出', pts: 15,
      say: '点“一键导出结果”，下载一个 zip：原图、带匹配框的标注图、结果清单（Excel 可打开）和“仅作提示”说明。',
      async act() {
        tab('search');
        if (!S.results.length) { $('#q').value = EXAMPLE; S.fresh = true; await run(); }
        flash('#btnExport');
        const n = exportAll();
        return { ok: Boolean(n), text: `已下载 zip：${n} 张原图 + 标注图 + 结果清单.csv ✓` };
      },
    },
    {
      title: '说明完整', pts: 10,
      say: '打开一页说明：用了哪些模型、许可证、硬件要求、准确率自测方法和结果、红线如何遵守。',
      async act() {
        window.open('/guide', '_blank', 'noopener');
        flash('#lnkGuide');
        return { ok: true, text: '已在新标签页打开“说明” ✓' };
      },
    },
  ];

  const list = $('#judgeSteps');
  list.innerHTML = STEPS.map((s, i) => `<li id="jstep${i}"><div class="h"><span>${i + 1}. ${s.title}</span><span class="pts">${s.pts} 分</span></div>
    <p class="say">${s.say}</p><button type="button" class="btn primary small" data-step="${i}">演示这一步</button><div class="proof" hidden></div></li>`).join('') +
    '<li><div class="h"><span>导师换图测</span><span class="pts">现场</span></div><p class="say">在“图库与上传”选图片、选摄像头和时间，上传后几秒内即可用一句话查到。</p><button type="button" class="btn small" id="jUpload">打开上传</button></li>';
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const li = b.closest('li'), proof = li.querySelector('.proof');
    b.disabled = true; proof.hidden = false; proof.className = 'proof'; proof.textContent = '正在演示…';
    try {
      const r = await STEPS[+b.dataset.step].act();
      proof.textContent = r.text; proof.classList.toggle('bad', !r.ok); li.classList.toggle('done', r.ok);
    } catch (err) { proof.textContent = `出错：${err.message}`; proof.classList.add('bad'); }
    b.disabled = false;
  });
  $('#jUpload').addEventListener('click', () => { tab('library'); flash('#upFiles'); });
  const openJudge = () => { $('#judge').hidden = false; document.body.classList.add('judging'); };
  $('#btnJudge').addEventListener('click', openJudge);
  $('#judgeClose').addEventListener('click', () => { $('#judge').hidden = true; document.body.classList.remove('judging'); });

  // ---------- tutorial ----------
  const TOUR = [
    ['#q', '在这里用一句话描述要找的人：衣着颜色、款式、背的包、拿的东西都可以，时间和地点也可以直接写进句子。'],
    ['#examples', '不知道怎么写？点一个示例，马上看到结果。'],
    ['#filters', '时间段和摄像头在这里筛选；句子里写到的时间会自动填进来，可以再改。'],
    ['#results', '点任意一张图看大图（白色方框 = 匹配区域，最符合描述的人；框的颜色不代表衣服颜色），可上一张 / 下一张，Esc 关闭。结果只是提示，需人工复核。'],
    ['#btnExport', '一键导出：原图、标注图和结果清单打包成 zip 下载。'],
  ];
  let k = -1, hl = null;
  function place() {
    if (hl) hl.classList.remove('tour-hl');
    if (k < 0 || k >= TOUR.length) { $('#tour').hidden = true; try { localStorage.setItem('tour09', '1'); } catch { /* private mode */ } return; }
    const [sel, text] = TOUR[k];
    hl = $(sel); hl.scrollIntoView({ block: 'center' }); hl.classList.add('tour-hl');
    $('#tour').hidden = false; $('#tourText').textContent = text; $('#tourStep').textContent = `${k + 1} / ${TOUR.length}`;
    $('#tourNext').textContent = k === TOUR.length - 1 ? '完成' : '下一步';
    const r = hl.getBoundingClientRect(), card = $('.tour-card'), ch = card.offsetHeight || 150;
    card.style.left = `${Math.max(16, Math.min(r.left, innerWidth - card.offsetWidth - 16))}px`;
    card.style.top = `${r.bottom + 12 + ch < innerHeight ? r.bottom + 12 : Math.max(16, r.top - ch - 12)}px`;
  }
  async function startTour() {
    tab('search');
    if (!S.results.length) { $('#q').value = EXAMPLE; S.fresh = true; await run(); }
    k = 0; place();
  }
  $('#tourNext').addEventListener('click', () => { k++; place(); });
  $('#tourSkip').addEventListener('click', () => { k = -1; place(); });
  $('#btnTour').addEventListener('click', startTour);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#tour').hidden) { k = -1; place(); } });
  document.addEventListener('app-ready', () => {
    const p = new URLSearchParams(location.search);
    if (p.has('judge')) openJudge();
    let seen = false; try { seen = localStorage.getItem('tour09') === '1'; } catch { /* private mode */ }
    if (!seen && !p.has('notour') && !p.has('judge')) startTour();
  });
})();
