// Every label on every page, in Chinese and English. data-i="key" sets text, data-i-ph a placeholder,
// data-i-aria an aria-label. Long passages use <div data-lang="zh"> / <div data-lang="en"> blocks.
const DICT = {
  brand: ["一句话开店", "Stall Shop in 3 Sentences"],
  langBtn: ["EN", "中文"],
  langAria: ["Switch to English", "切换到中文"],
  home: ["首页", "Home"],
  back: ["← 首页", "← Home"],
  // home
  heroTitle: ["三句话，开一家小店", "Three sentences, one shop"],
  heroSub: ["黎黄陂路市集的摊主大多一个人看摊，没空做店铺页、回消息。说（或打）三句话，自动生成店铺页、商品卡、只讲事实的店铺助手和分享二维码。", "Most Lihuangpi Road market stall owners run their stall alone, with no time for a shop page or customer messages. Say (or type) three sentences and get a shop page, product cards, a facts-only shop assistant and a QR code to share."],
  startCta: ["开始开店", "Open my shop"],
  step1: ["说三句话", "Say 3 sentences"],
  step2: ["自动生成并检查夸大", "Auto-built, hype-checked"],
  step3: ["扫码就能逛、能问", "Scan to browse & ask"],
  samplesTitle: ["5 家示例摊位（虚构）", "5 sample stalls (fictional)"],
  samplesNote: ["这 5 家摊位和摊主都是虚构的，用本工具从三句话生成。", "These 5 stalls and owners are fictional; each was built by this tool from three sentences."],
  liveIn: ["上线用时", "Live in"],
  liveExplain: ["上线用时 = 从摊主开始输入到店铺页能打开，由浏览器计时（自动化测试里打字瞬间完成，真人说三句话约需 1 分钟，见测评页）。", "Live in = from the owner's first input until the shop page opens, timed by the browser clock (the automated run types instantly; a person speaking three sentences takes about 1 minute more — see the write-up)."],
  productsCount: ["件商品", "products"],
  moreTitle: ["给评委和市集方", "For judges and the market organiser"],
  linkSop: ["实施 SOP 与成本", "Onboarding SOP & costs"],
  linkEval: ["店铺助手准确率测评", "Shop assistant accuracy eval"],
  footerNote: ["SAIG 订单 #30 · 客户：数命SPU社区 · 导师桌 T06", "SAIG order #30 · client: 数命SPU社区 · mentor table T06"],
  // new
  newTitle: ["说三句话，开你的店", "Say three sentences, open your shop"],
  timerLabel: ["计时：从你第一次输入开始，到店铺页能打开为止（浏览器计时）。目标 ≤ 10 分钟。", "Timer: from your first input until your shop page opens (browser clock). Target ≤ 10 minutes."],
  timerIdle: ["未开始", "Not started"],
  timerRunning: ["计时中", "Running"],
  timerDone: ["已上线", "Live"],
  q1: ["① 你是谁？摊位在哪、卖什么？", "① Who are you? Where is your stall and what do you sell?"],
  q1ph: ["例：我叫阿梅，在黎黄陂路市集17号摊位，卖自己手工缝的牛皮小物。", "e.g. I'm Lin, stall 32 at the Lihuangpi Road market, I sell my own risograph prints."],
  q2: ["② 有哪些商品？各多少钱？", "② What do you sell, and at what price?"],
  q2ph: ["例：卡包38块，钥匙扣25块，都能免费刻名字缩写。", "e.g. A5 prints 30 yuan, postcards 10 yuan each or 3 for 25."],
  q3: ["③ 什么时候出摊？怎么付款、怎么联系？", "③ When are you open? How do people pay or contact you?"],
  q3ph: ["例：每周五到周日下午两点到晚上九点，微信支付宝都行。", "e.g. Fri to Sun, 2pm to 9pm, WeChat Pay or Alipay."],
  mic: ["🎤 说话", "🎤 Speak"],
  micStop: ["■ 停止", "■ Stop"],
  micListening: ["正在听…说完点“停止”。", "Listening… tap “Stop” when done."],
  micNo: ["这个浏览器不能直接语音识别。请点输入框，用手机键盘上的 🎤 语音键说话（微信、搜狗、讯飞输入法都有）。", "This browser can't do speech recognition here. Tap the text box and use the 🎤 key on your phone keyboard instead."],
  micErr: ["没听清，请再说一次，或用键盘输入。", "Didn't catch that — try again or type it."],
  fillExample: ["填入示例", "Fill an example"],
  clear: ["清空", "Clear"],
  create: ["生成我的店铺", "Create my shop"],
  creating: ["正在生成…", "Creating…"],
  pg1: ["理解你的三句话", "Understanding your three sentences"],
  pg2: ["写中英文商品卡", "Writing zh/en product cards"],
  pg3: ["夸大检查（不许“最”“第一”、不许编造）", "Hype check (no “best/No.1”, nothing invented)"],
  pg4: ["发布店铺页和二维码", "Publishing the page and QR code"],
  needThree: ["请把三句话都说完（每句至少两个字）。", "Please fill in all three sentences (at least two characters each)."],
  netErr: ["网络断了，没发出去。你的三句话还在，连上网后再点“生成我的店铺”。", "No connection — nothing was sent. Your three sentences are kept; tap “Create my shop” again once you're online."],
  liveTitle: ["🎉 店铺已上线", "🎉 Your shop is live"],
  measured: ["上线用时", "Time to live shop"],
  within10: ["≤ 10 分钟 ✓", "≤ 10 min ✓"],
  over10: ["超过 10 分钟", "Over 10 min"],
  measuredExplain: ["由浏览器测得：从你第一次输入，到店铺页实际能打开（已请求页面并收到 200）。其中生成用时由服务器测得。", "Measured by your browser: from your first input until the shop page actually loaded (requested, got HTTP 200). Generation time measured by the server."],
  genTime: ["其中生成用时", "of which generation"],
  checkPassed: ["夸大检查：通过", "Hype check: passed"],
  checkRemoved: ["已自动删去的夸大或编造内容", "Hype or invented content removed automatically"],
  checkNone: ["没有发现夸大或编造内容。", "No hype or invented content found."],
  ownerSaidDropped: ["你说的“最…/第一…”这类话不会出现在店铺页上。", "Words like “best / No.1” you said are kept off the page."],
  kind_superlative: ["夸大词", "superlative"],
  kind_claim: ["摊主没说过的说法", "claim the owner never made"],
  kind_price: ["摊主没说过的价格", "price the owner never said"],
  kind_number: ["摊主没说过的数字", "number the owner never said"],
  boastsKept: ["你说过、但没有写进店铺页的夸大词", "Boasts you said that were kept off the page"],
  openShop: ["打开店铺", "Open shop"],
  copyLink: ["复制链接", "Copy link"],
  copied: ["已复制链接", "Link copied"],
  copyFail: ["复制失败，请长按链接手动复制。", "Couldn't copy — long-press the link to copy it."],
  downloadQr: ["下载二维码", "Download QR"],
  ownerPage: ["摊主管理页（请收藏，别外传）", "Owner page (bookmark it, keep it private)"],
  another: ["再开一家", "Open another"],
  printHint: ["把二维码打印出来摆在摊位上，游客扫码就能看商品、问问题。", "Print the QR and put it on your stall — tourists scan to see products and ask questions."],
  // shop
  share: ["分享", "Share"],
  ownerStated: ["以上信息均为摊主本人口述。", "All information above is as stated by the owner."],
  loc: ["摊位", "Stall"],
  hours: ["出摊时间", "Open"],
  pay: ["付款", "Payment"],
  contact: ["联系", "Contact"],
  productsTitle: ["商品", "Products"],
  priceBy: ["摊主报价", "owner's price"],
  priceAsk: ["价格请问摊主", "Ask the owner for the price"],
  notesTitle: ["摊主还说", "The owner also said"],
  chatTitle: ["问问店铺助手", "Ask the shop assistant"],
  chatNote: ["助手只用摊主说过的话回答；摊主没说过的，会请你直接问摊主。用中文问就中文答，用英文问就英文答。", "The assistant only uses what the owner said; anything else, it will ask you to check with the owner. Ask in English or Chinese and it replies in the same language."],
  askPh: ["输入问题，例如：卡包多少钱？", "Type a question, e.g. How much is the card holder?"],
  send: ["发送", "Send"],
  thinking: ["正在查摊主说过的话…", "Checking what the owner said…"],
  askErr: ["没发出去，请检查网络后再试。", "Couldn't send — check your connection and try again."],
  emptyQ: ["请先输入问题。", "Please type a question first."],
  sugHours: ["你们几点出摊？", "When are you open?"],
  sugPay: ["可以用什么付款？", "How can I pay?"],
  sugPrice: ["多少钱？", "How much is it?"],
  sugShip: ["能寄快递吗？", "Can you ship to my city?"],
  qrTitle: ["扫码打开这家店", "Scan to open this shop"],
  close: ["关闭", "Close"],
  liveFooter: ["这家店从摊主开始输入到上线用时", "This shop went live, from the owner's first input, in"],
  liveFooterExplain: ["（浏览器计时，含生成和发布）", "(browser clock, includes generation and publishing)"],
  hypeFooter: ["商品描述已通过夸大检查：没有“最/第一/best/No.1”，没有摊主没说过的价格、认证或说法。", "Descriptions passed the hype check: no “best/No.1”, no price, certification or claim the owner didn't say."],
  openOwn: ["我也想开店", "Open my own shop"],
  ownerTitle: ["摊主管理", "Owner panel"],
  ownerNote: ["顾客问过、但助手答不上来的问题。写下答案后，助手以后就能回答。", "Questions customers asked that the assistant couldn't answer. Write an answer and the assistant will use it from now on."],
  ownerNone: ["暂时没有答不上的问题。", "No unanswered questions yet."],
  ownerAnsPh: ["写下你的回答", "Write your answer"],
  save: ["保存", "Save"],
  saved: ["已保存，助手以后会用这个回答。", "Saved — the assistant will use this answer from now on."],
  refresh: ["刷新", "Refresh"],
  min: ["分", "m"],
  sec: ["秒", "s"],
  notFound: ["没有找到这家店。", "Shop not found."],
};

const I18N = {
  lang: "zh",
  t(k) { const v = DICT[k]; return v ? v[this.lang === "zh" ? 0 : 1] : k; },
  pick(bi) { if (!bi) return ""; return (this.lang === "zh" ? bi.zh || bi.en : bi.en || bi.zh) || ""; },
  init() {
    let l = new URLSearchParams(location.search).get("lang");
    if (!l) { try { l = localStorage.getItem("lang"); } catch {} }
    if (!l) l = (navigator.language || "zh").toLowerCase().startsWith("zh") ? "zh" : "en";
    this.lang = l === "en" ? "en" : "zh";
    this.apply();
    document.querySelectorAll("[data-act=lang]").forEach((b) => b.addEventListener("click", () => this.set(this.lang === "zh" ? "en" : "zh")));
  },
  set(l) {
    this.lang = l;
    try { localStorage.setItem("lang", l); } catch {}
    this.apply();
    document.dispatchEvent(new CustomEvent("langchange"));
  },
  apply() {
    document.documentElement.lang = this.lang === "zh" ? "zh-CN" : "en";
    document.querySelectorAll("[data-i]").forEach((el) => (el.textContent = this.t(el.dataset.i)));
    document.querySelectorAll("[data-i-ph]").forEach((el) => (el.placeholder = this.t(el.dataset.iPh)));
    document.querySelectorAll("[data-i-aria]").forEach((el) => el.setAttribute("aria-label", this.t(el.dataset.iAria)));
    document.querySelectorAll("[data-lang]").forEach((el) => el.classList.toggle("hidden", el.dataset.lang !== this.lang));
  },
};
const t = (k) => I18N.t(k);
const fmtMs = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return m ? `${m}${t("min")} ${s % 60}${t("sec")}` : `${s}${t("sec")}`;
};
const clock = (ms) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
function toast(msg) {
  const d = document.createElement("div");
  d.className = "toast"; d.textContent = msg; d.setAttribute("role", "status");
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 2200);
}
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); toast(t("copied")); return true; }
  catch {
    try {
      const ta = document.createElement("textarea"); ta.value = s; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy"); ta.remove();
      toast(ok ? t("copied") : t("copyFail")); return ok;
    } catch { toast(t("copyFail")); return false; }
  }
}
const pageData = () => { const el = document.getElementById("data"); return el ? JSON.parse(el.textContent) : {}; };
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Keep a fixed bottom composer above the on-screen keyboard (iOS Safari does not shrink the layout viewport),
// and publish its height so the page can pad for it.
function pinToKeyboard(el) {
  document.body.classList.add("has-composer");
  const place = () => {
    const vv = window.visualViewport;
    const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    el.style.transform = kb > 0 ? `translateY(${-kb}px)` : "";
    document.documentElement.style.setProperty("--composer-h", el.offsetHeight + "px");
  };
  if (window.visualViewport) { visualViewport.addEventListener("resize", place); visualViewport.addEventListener("scroll", place); }
  window.addEventListener("resize", place);
  new ResizeObserver(place).observe(el);
  place();
  return place;
}
// Scroll so `el` sits fully between the sticky header and the composer. Returns true if it scrolled.
let programmaticScroll = false;
function revealAbove(el, composer, gap = 10) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const top = (document.querySelector(".top")?.getBoundingClientRect().bottom ?? 0) + gap;
  const bottom = (composer ? composer.getBoundingClientRect().top : window.innerHeight) - gap;
  let dy = 0;
  if (r.bottom > bottom) dy = r.bottom - bottom;
  if (r.top - dy < top) dy = r.top - top; // taller than the gap: show its top
  if (Math.abs(dy) < 1) return false;
  programmaticScroll = true;
  window.scrollBy({ top: dy, left: 0, behavior: "instant" });
  return true;
}
