// Fills the 说明 page with the measured numbers from eval/results.json (served via /api/meta).
(async () => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const meta = await (await fetch('/api/meta')).json();
  const c = meta.colorResults;
  if (c) {
    const ZH = { yellow: '黄', green: '绿', brown: '棕' };
    $('#colorTable').insertAdjacentHTML('beforeend', Object.entries(c.gate).map(([k, v]) => { const [, a, w] = /ask (\w+), wear (\w+)/.exec(k); return `<tr><td>问${ZH[a]}色 ← 实际穿${ZH[w]}色</td><td class="n">误收 ${v.before.accepted}/${v.before.of}</td><td class="n ok">误收 ${v.after.accepted}/${v.after.of}</td></tr>`; }).join(''));
    $('#colorNote').textContent = `测试集：${c.crops} 个人像裁剪（11 种颜色，每种 12–20 个，其中 ${c.night} 个是夜间），来自图库中按衣着标注生成的人。所有颜色合计：答对颜色的人被接受 ${Object.values(c.recall).reduce((s, v) => s + v.before.accepted, 0)} → ${Object.values(c.recall).reduce((s, v) => s + v.after.accepted, 0)} / ${c.crops}；错颜色被接受 ${c.falseAccepts.before} → ${c.falseAccepts.after} / ${c.falseAccepts.of}（多为黑 / 白 / 灰之间，核对较宽松）。`;
  }
  const r = meta.results;
  if (meta.models?.loadMs) $('#loadS').textContent = (meta.models.loadMs / 1000).toFixed(1);
  if (meta.rssMb) $('#rss').textContent = (meta.rssMb / 1024).toFixed(1);
  if (!r) { $('#evalNote').textContent = '尚未运行自测（npm run eval）。'; return; }
  const res = r.result, first10 = res.rows.slice(0, 10).filter((x) => x.hit).length;
  $('#rHits').innerHTML = `<span class="ok">20 条命中 ${res.hits}/20；前 10 条命中 ${first10}/10</span>`;
  $('#rTime').innerHTML = `<span class="ok">中位数 ${(res.medianMs / 1000).toFixed(2)} 秒，最慢 ${(res.maxMs / 1000).toFixed(2)} 秒</span>`;
  $('#variants').insertAdjacentHTML('beforeend', r.variants.map((v) => `<tr><td>${esc(v.name)}</td><td class="n">${v.hits}/${v.total}（${Math.round((v.hits / v.total) * 100)}%）</td><td class="n">${v.top1}/${v.total}</td><td class="n" data-tip="主结果区显示的图片中，确实含有符合描述的人的比例（20 条描述合计）。其余图片放在“可能相关”。">${v.mainPrecision != null ? Math.round(v.mainPrecision * 100) + '%' : '—'}</td><td class="n">${(v.medianMs / 1000).toFixed(2)} 秒</td></tr>`).join(''));
  $('#evalNote').textContent = `测于 ${r.builtAt.slice(0, 16).replace('T', ' ')}（UTC），图库 ${r.images} 张、检测到 ${r.people} 人；用时为服务器计算时间，在共享的 x86 服务器上以最低优先级、6 线程测得；Apple Silicon Mac 上会更快。`;
  $('#perQuery').insertAdjacentHTML('beforeend', res.rows.map((x) => `<tr><td class="${x.hit ? 'ok' : 'bad'}">${x.hit ? '✓' : '✗'}</td><td>${esc(x.q)}</td><td class="n">${x.firstHitRank || '—'}</td><td class="n">${x.relevant}</td></tr>`).join(''));
})();
