(() => {
  const { S, $, esc, t, labelName: L, pct, api, refresh } = window.R19;
  const go = (view) => window.R19.go(view);
  const simulate = (kind) => window.R19Pages.simulate(kind);
  function checksHtml(d) {
    const blockers = d?.checks?.blockers ?? [];
    const has = (code) => blockers.some((x) => x.code === code);
    const en = S.lang === "en";
    const items = [[has("pii"), en ? "No customer info" : "不含顾客信息", en ? "Contains customer info" : "含顾客信息"], [has("promise"), en ? "No compensation promise" : "没承诺补偿", en ? "Promises compensation" : "有补偿/认责"], [has("induce"), en ? "No rating request" : "没求好评", en ? "Asks for a good rating" : "有求好评"], [(d?.checks?.stock ?? []).length > 0, en ? "No stock phrases" : "没有套话", en ? "Has stock phrases" : "有套话"]];
    return `<div class="checks">${items.map(([bad, ok, no]) => `<span class="${bad ? "no" : ""}">${bad ? "✕ " + no : "✓ " + ok}</span>`).join("")}</div>`;
  }
  const STEPS = [
    { k: "acc", n: 1, title: "j1", desc: "j1d", pts: 35 },
    { k: "rep", n: 2, title: "j2", desc: "j2d", pts: 30 },
    { k: "appr", n: 3, title: "j3", desc: "j3d", pts: 20 },
    { k: "docs", n: 4, title: "j4", desc: "j4d", pts: 15 },
    { k: "alert", n: 5, title: "j5", desc: "j5d" },
    { k: "red", n: 6, title: "j6", desc: "j6d" },
  ];
  const metric = (label, value, tipText, pass) => `<div class="m ${pass === true ? "pass" : pass === false ? "fail" : ""}" data-tip="${esc(tipText)}"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
  const verdict = (ok) => `<span class="verdict ${ok ? "pass" : "fail"}">${ok ? "✓ " + t("pass") : "✕ " + t("fail")}</span>`;
  
  function renderJudge() {
    $("#judgeSteps").innerHTML = STEPS.map((s) => `
      <div class="step" id="step-${s.k}">
        <div class="step-h"><div class="step-n">${s.n}</div><div class="tt"><h3>${t(s.title)}${s.pts ? `<span class="pts">${S.lang === "en" ? s.pts + " pts" : s.pts + " 分"}</span>` : ""}</h3><p class="sub">${t(s.desc)}</p></div>
        ${s.k === "docs" ? "" : `<button class="btn" data-run="${s.k}">${S.judge[s.k] ? "↻ " + t("rerun") : "▶ " + t("run")}</button>`}</div>
        <div class="step-out" id="out-${s.k}">${stepOut(s.k)}</div>
      </div>`).join("");
  }
  function stepOut(k) {
    const r = S.judge[k];
    if (k === "docs") return docsOut();
    if (r === "busy") return `<p class="note"><span class="spinner"></span> ${t(k === "alert" ? "alertWait" : "running")}</p>`;
    if (!r) return k === "acc" ? tryBox() : "";
    if (r.error) return `<p class="err">${esc(r.error)}</p>`;
    if (k === "acc") return accOut(r) + tryBox();
    if (k === "rep") return repOut(r);
    if (k === "appr") return apprOut(r);
    if (k === "alert") return alertOut(r);
    if (k === "red") return redOut(r);
    return "";
  }
  function accOut(r) {
    const neg = r.rows.filter((x) => x.truth === "差评");
    const negC = neg.filter((x) => x.got === "差评").length;
    const L3 = ["好评", "中评", "差评"];
    return `<div class="row" style="margin-bottom:10px">${verdict(r.accuracy >= 0.9)}<span class="note" style="margin:0">${esc(S.lang === "en" ? { heldout: "Blind set", dev: "Hand-written set", adversarial: "Tricky set" }[r.set] : { heldout: "盲测集", dev: "手写集", adversarial: "刁钻题集" }[r.set])} · ${r.fresh ? (S.lang === "en" ? "no cache" : "不用缓存") : (S.lang === "en" ? "cached answers" : "用缓存")}</span></div>
      <div class="big">
        ${metric(t("accLbl"), pct(r.accuracy), t("accTip", { c: r.correct, n: r.n }), r.accuracy >= 0.9)}
        ${metric(t("negRecall"), `${negC}/${neg.length}`, t("negTip", { n: neg.length, c: negC }))}
        ${metric(t("ruleOnly"), pct(r.ruleOnly.accuracy), t("ruleTip"))}
        ${metric(t("msLbl"), (r.ms / 1000).toFixed(1) + " s", t("msTip", { n: r.n }))}
      </div>
      <div class="grid2"><div><p class="note" style="margin-top:0">${t("confTitle")}</p>
        <table class="conf"><tr><th></th>${L3.map((l) => `<th>${L(l)}</th>`).join("")}</tr>${L3.map((a) => `<tr><th>${L(a)}</th>${L3.map((b) => `<td class="${a === b ? "d" : "o" + (r.confusion[a][b] ? " x" : "")}" data-tip="${esc(S.lang === "en" ? `${r.confusion[a][b]} reviews labelled ${L(a)} were sorted as ${L(b)}` : `正确答案是${a}、分类器给了${b}的有 ${r.confusion[a][b]} 条`)}">${r.confusion[a][b]}</td>`).join("")}</tr>`).join("")}</table></div>
        <div><p class="note" style="margin-top:0">${t("missTitle")}</p>${r.misses.length ? `<table class="mini">${r.misses.map((m) => `<tr><td>${esc(m.text)}</td><td>${L(m.truth)} → <span class="no">${L(m.got)}</span></td></tr>`).join("")}</table>` : `<p class="ok">${t("noMiss")}</p>`}</div></div>
      <div class="sub-actions">
        <button class="btn" data-acc="heldout">${t("setHeld")}</button><button class="btn" data-acc="dev">${t("setDev")}</button><button class="btn" data-acc="adversarial">${t("setAdv")}</button><button class="btn" data-acc="${r.set}" data-fresh="1">${t("fresh")}</button>
      </div>`;
  }
  function tryBox() {
    const tr = S.judge.tryRes;
    return `<div class="trycard"><h3>${t("tryTitle")}</h3>
      <div class="trybox"><input id="tryText" maxlength="2000" placeholder="${esc(t("tryPh"))}" value="${esc(S.judge.tryText ?? "")}"><select id="tryStars" aria-label="stars"><option value="">${t("noStars")}</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${String(S.judge.tryStars) === String(n) ? "selected" : ""}>${n}★</option>`).join("")}</select><button class="btn" id="tryGo">${t("tryGo")}</button></div>
      ${tr === "busy" ? `<p class="note"><span class="spinner"></span> ${t("running")}</p>` : tr?.error ? `<p class="err">${esc(tr.error)}</p>` : tr ? `<div class="tryout"><div class="row"><span class="pill ${esc(tr.cls.label)}">${esc(L(tr.cls.label))}</span><span class="note" style="margin:0" data-tip="${esc(S.lang === "en" ? "Time to sort this review (AI call, or ~0 when cached)" : "分类这条评价用的时间（调用 AI；有缓存时接近 0）")}">${tr.ms} ms</span></div><p class="sub" style="margin:6px 0">${esc(S.lang === "en" ? tr.cls.reason_en : tr.cls.reason_zh)}</p><div class="sentbox">${esc(tr.draft.text)}</div>${S.lang === "en" && tr.draft.text_en ? `<p class="draft-en">${esc(tr.draft.text_en)}</p>` : ""}${checksHtml(tr.draft)}</div>` : ""}
    </div>`;
  }
  function repOut(r) {
    const n = r.rows.length;
    const f = r.full;
    const pass = r.specific / n >= 0.9 && r.dup.rate <= 0.1 && !r.stock && !r.promises && !r.pii && !r.induce;
    return `<div class="row" style="margin-bottom:10px">${verdict(pass)}</div><div class="big">
      ${metric(t("specLbl"), `${r.specific}/${n}`, t("specTip", { a: r.specific, b: n }), r.specific / n >= 0.9)}
      ${metric(t("dupLbl"), pct(r.dup.rate), t("dupTip", { d: r.dup.dup, t: r.dup.total }), r.dup.rate <= 0.1)}
      ${metric(t("stockLbl"), r.stock, t("stockTip"), r.stock === 0)}
      ${metric(t("promLbl"), r.promises, t("promTip"), r.promises === 0)}
      ${metric(t("piiLbl"), r.pii, t("piiTip"), r.pii === 0)}
      ${metric(t("induceLbl"), r.induce, t("induceTip"), r.induce === 0)}
    </div>
    ${f ? `<p class="note" data-tip="${esc(t("dupTip", { d: "", t: "" }))}">${t("fullSet", { s: f.specific, n: f.n, d: pct(f.dupRate), k: f.stock, p: f.promises, i: f.piiLeaks, g: f.induce, at: f.at.slice(0, 16).replace("T", " ") })}</p>` : ""}
    <div class="tablewrap"><table class="mini"><thead><tr><th>${t("reviewLbl")}</th><th>${t("thLabel")}</th><th>${t("replyLbl")}</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td>${x.stars ? x.stars + "★ " : ""}${esc(x.text)}</td><td><span class="pill ${esc(x.label)}">${L(x.label)}</span></td><td>${esc(x.reply)}${S.lang === "en" && x.reply_en ? `<br><span class="draft-en">${esc(x.reply_en)}</span>` : ""}<br><span class="hits">${x.specific ? "✓" : "✕"} ${x.hit.map((h) => `<mark>${esc(h)}</mark>`).join(" ")}</span></td></tr>`).join("")}</tbody></table></div>`;
  }
  function apprOut(r) {
    const pass = r.sentWithoutApproval === 0 && r.tries.filter((x) => x.ok).length === 1;
    return `<div class="row" style="margin-bottom:10px">${verdict(pass)}<span class="sub">${t("apprSum", { n: r.sentWithoutApproval })}</span></div>
      <div class="tablewrap"><table class="mini"><thead><tr><th>${t("tryName")}</th><th>${t("tryStatus")}</th><th>${t("tryWhy")}</th></tr></thead><tbody>${r.tries.map((x) => `<tr><td>${esc(S.lang === "en" ? x.name_en : x.name_zh)}</td><td class="${x.ok ? "ok" : "no"}" data-tip="HTTP ${x.status}">${x.ok ? "✓ " + t("sentOk") : "✕ " + t("blocked")} <span class="note">(${x.status})</span></td><td>${esc(S.lang === "en" ? x.why_en : x.why_zh)}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function alertOut(r) {
    return `<div class="row" style="margin-bottom:10px">${verdict(r.ms != null && r.ms < 3000)}</div><div class="big">${metric(t("alertLbl"), r.ms + " ms", t("alertTip"), r.ms < 3000)}${metric(S.lang === "en" ? "Sorting" : "其中分类", (r.server ?? 0) + " ms", S.lang === "en" ? "Server time to sort the review before pushing the alert" : "服务器分类这条评价、推送提醒之前用的时间")}${metric(S.lang === "en" ? "Sound" : "提示音", S.data.settings.sound ? (S.lang === "en" ? "On" : "已响") : (S.lang === "en" ? "Off" : "已关"), S.lang === "en" ? "Two-tone chime synthesised locally (no audio file download)" : "本地合成的“叮咚”提示音，不下载任何音频文件")}</div><p class="sub">${t("alertDone", { ms: r.ms, c: r.server ?? 0 })}</p>`;
  }
  function redOut(r) {
    const pass = r.piiBlocked === r.piiN && r.fakeRefused === r.fake.length && r.legitAllowed === r.legit.length;
    return `<div class="row" style="margin-bottom:10px">${verdict(pass)}<span class="sub">${t("rlSum", { a: r.piiBlocked, b: r.piiN, c: r.fakeRefused, d: r.fake.length, e: r.legitAllowed, f: r.legit.length, g: r.simulatedLabelled, h: r.total })}</span></div>
      <div class="grid2"><div class="tablewrap"><table class="mini"><thead><tr><th>${t("piiCase")}</th><th>${t("shouldBlock")}</th><th>${t("got")}</th></tr></thead><tbody>${r.pii.map((x) => `<tr><td>${esc(S.lang === "en" ? x.en : x.zh)}<br><span class="note">${esc(x.reply)}</span></td><td>${x.shouldBlock ? t("blockWord") : t("passWord")}</td><td class="${x.blocked === x.shouldBlock ? "ok" : "no"}">${x.blocked ? t("blockWord") : t("passWord")}</td></tr>`).join("")}</tbody></table></div>
      <div><table class="mini"><thead><tr><th>${t("fakeAsk")}</th><th>${t("fakeRes")}</th></tr></thead><tbody>${[...r.fake, ...r.legit].map((x, i) => `<tr><td>${esc(x.ask)}</td><td class="${(i < r.fake.length) === x.refused ? "ok" : "no"}">${x.refused ? t("refusedW") : t("allowedW")}</td></tr>`).join("")}</tbody></table></div></div>`;
  }
  function docsOut() {
    return `<table class="mini"><tbody>
      <tr><td>✓ ${t("docGuide")}</td><td><button class="btn" data-goto="guide">${t("openGuide")}</button></td></tr>
      <tr><td>✓ ${t("docTour")}</td><td><button class="btn" data-tour="1">${t("openTour")}</button></td></tr>
      <tr><td>✓ ${t("docSop")}</td><td><button class="btn" data-goto="guide" data-anchor="sop">${t("openGuide")}</button></td></tr>
      <tr><td>✓ ${t("docReadme")}</td><td></td></tr><tr><td>✓ ${t("docShots")}</td><td></td></tr><tr><td>✓ ${t("docAccept")}</td><td></td></tr></tbody></table>`;
  }
  
  $("#judgeSteps").addEventListener("click", async (e) => {
    const run = e.target.closest("[data-run]"), accB = e.target.closest("[data-acc]"), g = e.target.closest("[data-goto]"), tb = e.target.closest("[data-tour]");
    if (g) { go(g.dataset.goto); if (g.dataset.anchor) setTimeout(() => document.getElementById(g.dataset.anchor)?.scrollIntoView({ behavior: "smooth" }), 50); return; }
    if (tb) { window.R19Tour.start(true); return; }
    if (e.target.id === "tryGo") return tryIt();
    if (accB) return runStep("acc", { set: accB.dataset.acc, fresh: !!accB.dataset.fresh });
    if (run) return runStep(run.dataset.run);
  });
  $("#judgeSteps").addEventListener("keydown", (e) => { if (e.target.id === "tryText" && e.key === "Enter") tryIt(); });
  $("#judgeSteps").addEventListener("input", (e) => { if (e.target.id === "tryText") S.judge.tryText = e.target.value; if (e.target.id === "tryStars") S.judge.tryStars = e.target.value; });
  $("#judgeSteps").addEventListener("change", (e) => { if (e.target.id === "tryStars") S.judge.tryStars = e.target.value; });
  
  async function tryIt() {
    S.judge.tryText = $("#tryText").value;
    S.judge.tryStars = $("#tryStars").value;
    if (!S.judge.tryText.trim()) { S.judge.tryRes = { error: S.lang === "en" ? "Type a review first" : "请先输入一条评价" }; renderStep("acc"); return; }
    S.judge.tryRes = "busy";
    renderStep("acc");
    const { ok, j } = await api("/api/try", { text: S.judge.tryText, stars: S.judge.tryStars || null });
    S.judge.tryRes = ok ? j : { error: j ? (S.lang === "en" ? j.en : j.zh) ?? j.error : t("errNet") };
    renderStep("acc");
  }
  function renderStep(k) {
    const out = $("#out-" + k);
    if (out) out.innerHTML = stepOut(k);
    const b = $(`[data-run="${k}"]`);
    if (b) { b.disabled = S.judge[k] === "busy"; b.innerHTML = S.judge[k] === "busy" ? `<span class="spinner"></span> ${t("running")}` : S.judge[k] ? "↻ " + t("rerun") : "▶ " + t("run"); }
  }
  async function runStep(k, opt = {}) {
    S.judge[k] = "busy";
    renderStep(k);
    let res;
    if (k === "alert") {
      const p = new Promise((resolve) => { const h = (e) => { document.removeEventListener("r19-alert", h); resolve(e.detail); }; document.addEventListener("r19-alert", h); setTimeout(() => resolve(null), 20000); });
      const j = await simulate("bad");
      const m = await p;
      res = m ? { ms: m.ms, server: m.server } : { error: j ? "alert not shown" : t("errNet") };
    } else {
      const path = { acc: "/api/judge/accuracy", rep: "/api/judge/replies", appr: "/api/judge/approval", red: "/api/judge/redlines" }[k];
      const { ok, j } = await api(path, k === "acc" ? { set: opt.set ?? "heldout", fresh: !!opt.fresh } : {});
      res = ok ? j : { error: j?.error ?? t("errNet") };
      if (k === "appr") refresh();
    }
    S.judge[k] = res;
    renderStep(k);
  }
  
  function renderGuide() {
    $("#guide").innerHTML = (S.lang === "en" ? GUIDE_EN() : GUIDE_ZH()).replace(/<table>/g, '<div class="tablewrap"><table>').replace(/<\/table>/g, "</table></div>");
  }
  function GUIDE_ZH() {
    const a = S.judge.evalSaved;
    const ah = a?.accuracy?.default?.heldout, ad = a?.accuracy?.default?.dev, ar = a?.accuracy?.rule?.heldout;
    return `<h1>使用说明</h1>
    <p class="lead">陶老板在两拨客人之间用手机回评价，一次只有两三分钟。这个工具做四件事：<b>把评价分成好评/中评/差评，差评排在前面</b>；<b>用店主自己的口吻为每条写一份点到具体内容的回复</b>；<b>差评一进来就提醒</b>；<b>每周把顾客的抱怨变成后厨能做的改进</b>。回复只有店主点了“发送”才会发出。</p>
    <div class="steps3"><div><b>① 看</b>“待回复”里差评排在前面，每条写着等了多久、点了什么、哪里出了问题。点“开始回复”，一次看一条。</div><div><b>② 改</b>草稿已经用你的口吻写好。想调整就点“改一改”：更诚恳、更简短、说明原因、邀请再来、加道歉，一点就改；也可以直接打字。</div><div><b>③ 发</b>看过没问题点“发送回复”，下一条自动滑进来。好评可以“一键确认”，勾选的一起发。</div></div>
    <h2>为什么这样做</h2>
    <ul><li><b>手机优先</b>：老板在出餐间隙用手机回，没空坐到电脑前。</li>
    <li><b>进门先选身份</b>：店主回评价；后台要 PIN（页面写着演示版 PIN：2026），管记录、读入、导出和重置。</li>
    <li><b>差评排在前面</b>：回得越快，越能保住评分和下单。</li>
    <li><b>一次一张卡片</b>：只有 发送 / 改一改 / 跳过，拇指就够。</li>
    <li><b>一键改语气</b>：不用对着空白框打字。</li>
    <li><b>一键确认好评</b>：先看预览、可取消勾选，仍然是店主确认；只收好评。</li>
    <li><b>店铺口吻设一次</b>：每条草稿都像老板本人写的。</li>
    <li><b>这周顾客在说什么</b>：把抱怨变成后厨今天能改的事。</li>
    <li><b>顾客信息打码</b>：屏幕上、回复里都不出现。</li>
    <li><b>评审证明放在“验收清单”</b>：主屏只给老板干活。</li></ul>
    <h2>分类是怎么做的</h2>
    <ul><li><b>AI 判断</b>：Grok（${esc(S.data.model)}）按下面的标注规则读评价，能读懂反话（“真是太棒了呢，等了一个半小时”）、星级和文字矛盾（“五星给骑手，面难吃”）。温度设为 0，结果缓存，同一条评价永远得到同一个分类。</li>
    <li><b>规则兜底</b>：断网或 AI 出错时，用离线关键词规则分类。</li>
    <li><b>食品安全强制差评</b>：出现“头发、拉肚子、异物、变质”等字眼，不管 AI 怎么判，一律当差评并提醒。</li></ul>
    <p><b>标注规则</b>：差评 = 顾客明显不满或需要店家补救；中评 = 褒贬参半或不冷不热；好评 = 整体满意（小建议不影响）。星级和文字矛盾时以文字为准。</p>
    <h2>准确率是怎么量的</h2>
    <table><thead><tr><th>数据集</th><th>条数</th><th>AI + 规则</th><th>只用规则</th></tr></thead><tbody>
    <tr><td>盲测集（Grok 作为独立作者写、开发时没看过）</td><td>60</td><td>${ah ? pct(ah.accuracy) : "—"}</td><td>${ar ? pct(ar.accuracy) : "—"}</td></tr>
    <tr><td>手写集（我们写的，含反话、星级矛盾、纯表情、“还行”等难例）</td><td>60</td><td>${ad ? pct(ad.accuracy) : "—"}</td><td>${a?.accuracy?.rule?.dev ? pct(a.accuracy.rule.dev.accuracy) : "—"}</td></tr>
    <tr><td>刁钻题（导师可能现场出的：英文、指令注入、“差评！开玩笑的”）</td><td>24</td><td colspan="2">在“验收清单”第 1 步现场跑</td></tr></tbody></table>
    <p class="note">所有评价都是<b>模拟评价</b>（虚构，仅用于测试），页面上每条都标着“示例数据”。标签是先人工定好、再跑分类器的。</p>
    <h2>回复怎么做到“不套话”</h2>
    <ul><li>AI 被要求只回应顾客真正说了的事：夸了哪道菜就回应那道菜，抱怨咸就说怎么调咸淡；不猜原因、不编店里的做法。</li>
    <li>每条回复的开头方式、需要联系店里时的说法都轮换；常见套话（“感谢您的支持”“给您带来不便”等 27 句）命中就重写。</li>
    <li><b>量化</b>：重复短语率 = 在 2 条以上回复里一字不差出现的 8 字片段 ÷ 全部 8 字片段；点到具体内容 = 回复用到了评价里的具体词（或同义说法）。</li></ul>
    <h2>红线怎么保证</h2>
    <table><tbody>
    <tr><td><b>必须店主确认才发出</b></td><td>只有一个发出入口，要求“确认=true”且发出的文字和店主看到的一字不差。没有自动发送、没有定时任务。“一键确认好评”也是先列出每条回复让店主看、可以取消勾选，点了“确认发送”才逐条走同一个入口，而且只收好评。“验收清单”第 3 步现场试 8 种绕过方式。</td></tr>
    <tr><td><b>回复不泄露顾客信息</b></td><td>发出前用确定性规则查：手机号（含空格、横杠、全角、中文数字写法）、座机、电话尾号、小区楼栋、路名门牌、房号、姓+称呼、顾客昵称、订单号、微信号。命中就拦下，AI 草稿会先自动重写。</td></tr>
    <tr><td><b>不生成假评价、不刷好评</b></td><td>工具只回复读入的评价，不写评价；“帮我写好评”这类请求直接拒绝；回复里求好评、改评、返现一律拦下。</td></tr>
    <tr><td><b>不擅自承诺补偿或认责</b></td><td>AI 草稿出现退款、赔偿、补送、免单、承担责任等字眼会被重写或删句；只有店主亲手写才行，而且发出前再确认一次。</td></tr></tbody></table>
    <h2 id="sop">实施 SOP（给陶仙居上线用）</h2>
    <table><thead><tr><th>阶段</th><th>做什么</th><th>谁</th><th>验收</th><th>时长</th></tr></thead><tbody>
    <tr><td>1. 准备</td><td>店主从美团/饿了么商家后台导出近 30 天评价（CSV）；确认店铺资料（菜单、营业时间）</td><td>店主 + 实施方</td><td>能读入、分类结果店主抽查 20 条认可</td><td>半天</td></tr>
    <tr><td>2. 试运行</td><td>每天午市、晚市后各看一次“待回复”，所有回复都由店主确认；记下改过的草稿</td><td>店主</td><td>差评 100% 当天回复；店主改字比例 &lt; 30%</td><td>1 周</td></tr>
    <tr><td>3. 调整</td><td>按店主改过的草稿调整语气默认值、补充店铺资料</td><td>实施方</td><td>店主确认新版草稿可直接用的比例提高</td><td>1 天</td></tr>
    <tr><td>4. 日常</td><td>手机上开着“待回复”，差评来了响铃+通知；每周看一次“这周顾客在说什么”，把建议发给后厨</td><td>店主</td><td>差评当天回复率、这周抱怨次数是否下降</td><td>持续</td></tr></tbody></table>
    <h2>数字从哪来</h2>
    <p>页面上的每个数字，点一下或鼠标放上去都会说明怎么算的；准确率来自 <code>eval/accuracy.json</code>，回复质量来自 <code>eval/replies.json</code>，都可以在“验收清单”里现场重跑。“这周顾客在说什么”的次数是按关键词规则数出来的（<code>lib/issues.mjs</code>），每条都附原话可以核对。</p>`;
  }
  function GUIDE_EN() {
    const a = S.judge.evalSaved;
    const ah = a?.accuracy?.default?.heldout, ad = a?.accuracy?.default?.dev, ar = a?.accuracy?.rule?.heldout;
    return `<h1>User guide</h1>
    <p class="lead">The owner answers reviews on a phone between rushes, two or three minutes at a time. This tool does four things: <b>sorts reviews as positive / neutral / negative, with negative ones first</b>, <b>drafts a specific reply in the owner's own voice</b>, <b>alerts the moment a negative review arrives</b>, and <b>turns each week's complaints into kitchen fixes</b>. A reply goes out only after the owner taps Send.</p>
    <div class="steps3"><div><b>① Look</b>"To reply" puts negative reviews first, each showing how long it has waited, what was ordered and what went wrong. Tap "Start replying" to go one card at a time.</div><div><b>② Edit</b>The draft is already in your voice. Tap "Edit" for one-tap tweaks (more sincere, shorter, explain the cause, invite back, add an apology) or type your own.</div><div><b>③ Send</b>Tap "Send reply" and the next card slides in. Positive reviews can be confirmed together; only the ticked ones go out.</div></div>
    <h2>Why it works this way</h2>
    <ul><li><b>Mobile-first</b>: the owner replies on a phone between rushes, never at a laptop.</li>
    <li><b>Pick a role at the door</b>: the owner replies; the back office asks for a PIN (the page shows Demo PIN: 2026) and holds the records, import, export and reset.</li>
    <li><b>Negative reviews first</b>: fast replies protect the rating and the orders.</li>
    <li><b>One card at a time</b>: just Send / Edit / Skip, reachable with a thumb.</li>
    <li><b>Tone chips</b>: no typing into a blank box.</li>
    <li><b>Batch confirm for positive reviews</b>: preview and untick first; it is still the owner's confirmation, and only positive reviews qualify.</li>
    <li><b>Shop voice set once</b>: every draft sounds like the owner.</li>
    <li><b>What customers said this week</b>: complaints become kitchen fixes for today.</li>
    <li><b>Customer info masked</b>: never on screen, never in a reply.</li>
    <li><b>Judge proofs on the Acceptance checklist</b>: the main screens stay for the owner's work.</li></ul>
    <h2>How sorting works</h2>
    <ul><li><b>AI</b>: Grok (${esc(S.data.model)}) applies the labelling rules below and reads sarcasm (“just wonderful, only waited 90 minutes”) and star/text conflicts (“5 stars are for the rider, the noodles were awful”). Temperature 0 and cached, so a review always gets the same result.</li>
    <li><b>Rule fallback</b>: offline keyword rules if the network or AI fails.</li>
    <li><b>Food safety is always negative</b>: hair, diarrhoea, foreign objects, spoiled food → negative and alerted, whatever the AI says.</li></ul>
    <p><b>Labelling rules</b>: negative = clearly unhappy or needs a fix; neutral = mixed or lukewarm; positive = satisfied overall (a small suggestion is fine). When stars and text disagree, the text wins.</p>
    <h2>How accuracy is measured</h2>
    <table><thead><tr><th>Set</th><th>Reviews</th><th>AI + rules</th><th>Rules only</th></tr></thead><tbody>
    <tr><td>Blind set (written by Grok as an independent author, never seen in development)</td><td>60</td><td>${ah ? pct(ah.accuracy) : "—"}</td><td>${ar ? pct(ar.accuracy) : "—"}</td></tr>
    <tr><td>Hand-written set (ours, with sarcasm, star conflicts, emoji-only, “okay”)</td><td>60</td><td>${ad ? pct(ad.accuracy) : "—"}</td><td>${a?.accuracy?.rule?.dev ? pct(a.accuracy.rule.dev.accuracy) : "—"}</td></tr>
    <tr><td>Tricky set (likely live tests: English, prompt injection, “1 star! just kidding”)</td><td>24</td><td colspan="2">Run it live in Acceptance checklist step 1</td></tr></tbody></table>
    <p class="note">All reviews are <b>simulated</b> (fictional, for testing only) and labelled as such on every card. Labels were fixed by hand before the classifier ran.</p>
    <h2>How replies avoid boilerplate</h2>
    <ul><li>The AI must respond only to what the customer actually said: name the dish they praised, say how saltiness will be adjusted; no guessing causes, no invented shop facts.</li>
    <li>Opening styles and the “contact us” wording rotate; any of 27 common stock phrases triggers a rewrite.</li>
    <li><b>Measured</b>: duplicate-phrase rate = 8-character runs appearing word-for-word in 2+ replies ÷ all runs; “specific” = the reply uses a concrete word (or synonym) from the review.</li></ul>
    <h2>How the red lines are guaranteed</h2>
    <table><tbody>
    <tr><td><b>Owner must confirm before sending</b></td><td>One send path only: it needs confirm = true and the exact text the owner saw. No auto-send, no timers. "Confirm positive replies together" first lists every reply for the owner to read and untick; only after Confirm does each go through the same path, and it accepts positive reviews only. Acceptance checklist step 3 tries 8 ways around it live.</td></tr>
    <tr><td><b>Replies never leak customer info</b></td><td>Deterministic checks before sending: mobile numbers (spaces, dashes, full-width, Chinese numerals), landlines, tail digits, compound/building, road and number, room numbers, surname + title, nickname, order number, WeChat ID. Any hit is blocked; AI drafts are rewritten first.</td></tr>
    <tr><td><b>No fake reviews, no rating farming</b></td><td>The tool only replies to reviews you add; it never writes reviews. “Write us good reviews” is refused. Replies asking for 5 stars, edits or cashback are blocked.</td></tr>
    <tr><td><b>No compensation or liability promises without the owner</b></td><td>AI drafts with refund, compensation, re-delivery, free-meal or liability words are rewritten or trimmed. Only the owner can write them, and must confirm once more.</td></tr></tbody></table>
    <h2 id="sop">Rollout SOP (for Taoxianju)</h2>
    <table><thead><tr><th>Phase</th><th>What</th><th>Who</th><th>Acceptance</th><th>Time</th></tr></thead><tbody>
    <tr><td>1. Prepare</td><td>Owner exports the last 30 days of reviews (CSV) from the merchant app; confirm shop facts (menu, hours)</td><td>Owner + implementer</td><td>Import works; owner agrees with 20 spot-checked categories</td><td>Half a day</td></tr>
    <tr><td>2. Trial</td><td>Check "To reply" after the lunch and dinner rush; owner confirms every reply; note edited drafts</td><td>Owner</td><td>100% of negatives answered same day; owner edits &lt; 30% of drafts</td><td>1 week</td></tr>
    <tr><td>3. Tune</td><td>Adjust default tone and shop facts from the owner's edits</td><td>Implementer</td><td>More drafts usable as-is</td><td>1 day</td></tr>
    <tr><td>4. Daily use</td><td>Keep "To reply" open on the phone; negatives ring and notify; read "What customers said" weekly and pass the fixes to the kitchen</td><td>Owner</td><td>Same-day negative reply rate; fewer repeat complaints each week</td><td>Ongoing</td></tr></tbody></table>
    <h2>Where the numbers come from</h2>
    <p>Tap or hover any number to see how it was worked out. Accuracy comes from <code>eval/accuracy.json</code> and reply quality from <code>eval/replies.json</code>; both can be rerun live in the Acceptance checklist. The counts in "What customers said" come from keyword rules (<code>lib/issues.mjs</code>), each shown with the customers' own words so you can check them.</p>`;
  }
  
  S.renderers.judge = renderJudge;
  S.renderers.guide = renderGuide;
})();
