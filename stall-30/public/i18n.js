// Every label on every page, in Chinese and English. data-i="key" sets text, data-i-ph a placeholder,
// data-i-aria an aria-label. Long passages use <div data-lang="zh"> / <div data-lang="en"> blocks.
// Every page opens at the top, also when coming back with the browser's back button (founder checklist #2).
try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch {}
addEventListener("pageshow", () => { if (!location.hash) scrollTo(0, 0); });
const DICT = {
  brand: ["三句话开店", "3-Sentence Shop"],
  langBtn: ["EN", "中文"],
  langAria: ["Switch to English", "切换到中文"],
  back: ["← 回首页", "← Back to home"],
  tourBtn: ["演示教程", "Show me how"],
  tourStep: ["教程", "Tour step"],
  tourNext: ["下一步", "Next"],
  tourSkip: ["跳过教程", "Skip tour"],
  tourFinish: ["完成，自己试试", "Done — try it yourself"],
  tourReplay: ["再看一遍", "Replay"],
  tour1: ["第 1 步：摊主从这里开始。点“开我的店”。", "Step 1: stall owners start here. Tap “Open my shop”."],
  tour2: ["第 2 步：三个问题，每个写一句。这里已经替你填好了示例（阿梅的皮具摊），可以直接改。", "Step 2: three questions, one sentence each. A sample (A Mei's leather stall) is already filled in; edit it as you like."],
  tour3: ["第 3 步：上面可以选卡片样式和页面语言（已选好默认）。点“生成我的店”，几秒钟就做好。", "Step 3: above you can pick the card style and page language (defaults are set). Tap “Build my shop” — it takes a few seconds."],
  tour4: ["第 4 步：店做好了。这是你的二维码，打印贴在摊位上，游客一扫就能看。下面的“摊主页面”用来补答游客的问题，“改选项”可以换样式重新生成。", "Step 4: your shop is ready. This is your QR code — print it for your stall; visitors scan it. Below, the owner page is where you answer visitors' questions, and “Change options” rebuilds with another style."],
  tour5: ["第 5 步：现在当一回游客。问题已经填好，点“发送”。", "Step 5: now be a visitor. A question is filled in — tap “Send”."],
  tour6: ["完成！回答只来自摊主说过的话；摊主没说过的，会请游客当面问摊主。", "Done! Answers come only from what the owner said; anything else, visitors are asked to check with the owner."],
  // home
  heroTitle: ["写三句话，开一家店", "Write 3 sentences, open your shop"],
  heroSub: ["给黎黄陂路市集的摊主：写三句话，马上得到一个手机店铺页和一张二维码。游客扫码就能看商品、价格，还能提问。", "For Lihuangpi Road market stall owners: write three sentences and get a phone shop page and a QR code. Visitors scan it to see your products and prices, and ask questions."],
  startCta: ["开我的店", "Open my shop"],
  how: ["① 写三句话　② 店铺页自动做好　③ 打印二维码贴在摊位上", "① Write 3 sentences  ② Your shop page is built  ③ Print the QR code for your stall"],
  samplesTitle: ["看看别人的店", "See example shops"],
  samplesNote: ["5 家虚构的示例摊位，都是用这个工具从三句话做出来的。点开看看游客会看到什么。", "5 made-up example stalls, each built by this tool from three sentences. Open one to see what visitors see."],
  liveIn: ["开店用时", "Built in"],
  liveExplain: ["开店用时：从摊主开始输入，到店铺页能打开为止。", "Built in: from the owner's first keystroke until the shop page opens."],
  productsCount: ["件商品", "products"],
  heroKicker: ["黎黄陂路市集 · 摊主开店工具", "Lihuangpi Road market · a shop builder for stall owners"],
  heroLead: ["三句话写完，十几秒后就有手机店铺页和一张二维码。", "Write three sentences. Seconds later you have a phone shop page and a QR code."],
  heroMeta: ["免费试用 · 不用注册 · 手机上就能写", "Free to try · No sign-up · Works on your phone"],
  heroSeeShop: ["看一家做好的店", "See a finished shop"],
  heroInput: ["阿梅写的三句话", "A Mei's three sentences"],
  heroS1: ["我叫阿梅，在黎黄陂路市集17号摊位，卖自己手工缝的牛皮小物。", "I'm A Mei, stall 17 at Lihuangpi Road market. I sell leather goods I stitch by hand."],
  heroS2: ["卡包38块，钥匙扣25块，零钱包45块，都可以现场免费刻名字缩写。", "Card holders 38 yuan, key rings 25, coin purses 45, with free initials engraved on the spot."],
  heroS3: ["每周五到周日下午两点到晚上九点出摊，微信支付宝都行。", "Open Friday to Sunday, 2pm to 9pm. WeChat Pay or Alipay."],
  heroBuilt: ["店铺页做好了 · 用时", "Shop page ready in"],
  heroQr: ["扫码打开阿梅的店", "Scan to open A Mei's shop"],
  stepsTitle: ["三步开店", "Three steps to a shop"],
  stepsSub: ["不用拍照，不用填表。", "No photos, no forms."],
  s1t: ["写三句话", "Write three sentences"],
  s1d: ["你是谁，卖什么、多少钱，什么时候出摊。", "Who you are, what you sell and for how much, when you're open."],
  s2t: ["店铺页自动做好", "Your shop page is built"],
  s2d: ["商品卡、价格、出摊信息，中英双语。", "Product cards, prices and opening hours, in Chinese and English."],
  s3t: ["二维码贴在摊位上", "Put the QR code on your stall"],
  s3d: ["游客扫码看商品，还能直接提问。", "Visitors scan it to browse and ask questions."],
  proofTitle: ["为什么可以放心", "Why you can rely on it"],
  proofSub: ["来自 5 家示例店的实测。", "Measured on the 5 example shops."],
  p1n: ["5–17 秒", "5–17 s"],
  p1l: ["从开始写，到店铺页能打开", "From your first word to a live shop page"],
  p2n: ["0 句编造", "0 made up"],
  p2l: ["你没说过的，助手会请游客当面问你", "Anything you didn't say, the assistant asks visitors to check with you"],
  p3n: ["中 / EN", "中 / EN"],
  p3l: ["游客页面中英双语，一键切换", "Visitor page in Chinese and English, one tap to switch"],
  proofLink: ["查看验收清单", "Open the acceptance checks"],
  roleTitle: ["你是哪一方？", "Who are you?"],
  roleOwnerT: ["我是摊主", "I run a stall"],
  roleOwnerD: ["写三句话，开一家手机小店。", "Write three sentences, get a phone shop."],
  roleOwnerA: ["开我的店", "Open my shop"],
  roleOrgT: ["我是市集方", "I run the market"],
  roleOrgD: ["看全市集的店和游客提问，算清上线成本。", "See every stall and visitor question, and plan the rollout cost."],
  roleOrgA: ["进入市集后台", "Open the market dashboard"],
  roleOrgB: ["实施步骤与价格", "Rollout plan & pricing"],
  exTitle: ["示例摊位", "Example stalls"],
  exNote: ["5 家虚构摊位，都由三句话生成。点开看游客看到的页面。", "5 made-up stalls, each built from three sentences. Open one to see what visitors see."],
  endTitle: ["你的摊位，也写三句话试试。", "Try it with three sentences about your stall."],
  footName: ["三句话开店 · 2026", "3-Sentence Shop · 2026"],
  footAdmin: ["市集后台", "Market dashboard"],
  footEval: ["验收清单", "Acceptance checks"],
  footSop: ["实施步骤与价格", "Rollout plan & pricing"],
  linkSop: ["实施步骤和价格（给市集方）", "Rollout plan & pricing (for market organisers)"],
  linkAdmin: ["市集管理后台（给市集方）", "Organiser dashboard (for the market)"],
  linkEval: ["问答准确率测试", "Answer accuracy test"],
  // new
  newTitle: ["写三句话，开你的店", "Write 3 sentences to open your shop"],
  newIntro: ["回答下面三个问题，每个写一句。", "Answer the three questions below, one sentence each."],
  timerLabel: ["用时（目标 10 分钟内）", "Time so far (goal: under 10 min)"],
  timerHow: ["从你开始输入算起，到店铺页能打开为止。", "Counts from your first input until your shop page opens."],
  timerIdle: ["还没开始", "Not started"],
  timerRunning: ["计时中", "Timing"],
  timerDone: ["完成", "Done"],
  q1: ["① 你卖什么、你是谁", "① What you sell and who you are"],
  q1ph: ["例：我叫阿梅，在黎黄陂路市集17号摊位，卖自己手工缝的牛皮小物。", "e.g. I'm Lin, stall 32 at the Lihuangpi Road market. I sell my own risograph prints."],
  q2: ["② 商品和价格", "② Products and prices"],
  q2ph: ["例：卡包38块，钥匙扣25块，都能免费刻名字缩写。", "e.g. A5 prints 30 yuan, postcards 10 yuan each or 3 for 25."],
  q3: ["③ 什么时候出摊、怎么付款", "③ Hours and payment"],
  q3ph: ["例：每周五到周日下午两点到晚上九点，微信支付宝都行。", "e.g. Friday to Sunday, 2pm to 9pm. WeChat Pay or Alipay."],
  fillExample: ["用示例试试", "Try with an example"],
  clear: ["全部清空", "Clear all"],
  create: ["生成我的店", "Build my shop"],
  creating: ["正在做你的店…", "Building your shop…"],
  pg1: ["读懂你说的三句话", "Reading your three sentences"],
  pg2: ["写中英文商品卡", "Writing product cards in Chinese and English"],
  pg3: ["检查有没有夸大或你没说过的内容", "Checking for exaggeration or anything you didn't say"],
  pg4: ["发布店铺页，做二维码", "Publishing the page and making the QR code"],
  needThree: ["三个问题都要回答（每个至少两个字）。", "Please answer all three questions (at least two characters each)."],
  netErr: ["网络断了，没发出去。你写的内容都还在，连上网后再点“生成我的店”。", "No connection — nothing was sent. What you wrote is still here; tap “Build my shop” again when you're back online."],
  lastTitle: ["你刚做好的店", "Your shop"],
  lastWhy: ["这是你在这台手机上次做好的店。摊主页面的链接只在这里和做好时显示，请收藏。", "The shop you last built on this phone. The owner-page link only appears here and on the ready screen — bookmark it."],
  lastView: ["查看店铺", "View shop"],
  lastOwner: ["打开我的摊主页面", "Open my owner page"],
  getTitle: ["你会得到：", "You'll get:"],
  getWhat: ["店铺页、商品卡、能回答游客问题的助手，还有可打印的二维码。", "a shop page, product cards, an assistant that answers visitors, and a QR code to print."],
  optCards: ["商品卡样式", "Card style"],
  optCardsSimple: ["简洁", "Simple"],
  optCardsSimpleHelp: ["文字卡片：商品名、价格、一句说明。", "Text cards: name, price and one line."],
  optCardsIll: ["带插图", "Illustrated"],
  optCardsIllHelp: ["每张卡加一个表情符号小插图，标着“示意”。不是商品照片，也不是 AI 生成的图。", "Each card gets a small emoji picture, labelled “illustration”. Not a product photo, and not AI-generated art."],
  optLang: ["游客页面语言", "Visitor page language"],
  optLangBi: ["中英双语", "Chinese + English"],
  optLangBiHelp: ["游客可以在中文和英文之间切换。", "Visitors can switch between Chinese and English."],
  optLangZh: ["只中文", "Chinese only"],
  optLangZhHelp: ["页面只显示中文；游客用英文提问，回答仍是英文。", "The page shows Chinese only; questions asked in English still get English answers."],
  moreOpts: ["更多选项", "More options"],
  optTone: ["助手语气", "Assistant tone"],
  optToneBrief: ["简短", "Brief"],
  optToneBriefHelp: ["回答简短直接。", "Short, direct answers."],
  optToneFriendly: ["亲切", "Friendly"],
  optToneFriendlyHelp: ["先打个招呼，语气更亲切；同样不夸大。", "Starts with a greeting, warmer tone; still no hype."],
  regenTitle: ["改选项，重新生成", "Change options and rebuild"],
  regenWhy: ["用同样的三句话重新做；店铺链接和二维码不变。", "Rebuilds from the same three sentences. The link and QR code stay the same."],
  regenBtn: ["按新选项重新生成", "Rebuild with these options"],
  regenBusy: ["正在重新生成…", "Rebuilding…"],
  regenDone: ["已按新选项重新生成。", "Rebuilt with the new options."],
  ill: ["示意", "illustration"],
  readyTitle: ["你的店做好了", "Your shop is ready"],
  measured: ["开店用时", "Time to build"],
  within10: ["在 10 分钟目标内 ✓", "within the 10-minute goal ✓"],
  over10: ["超过了 10 分钟目标", "over the 10-minute goal"],
  measuredExplain: ["从你开始输入，到店铺页真的能打开为止，由你的手机计时。其中自动生成用了", "Timed by your phone from your first input until the shop page actually opened. Building it took"],
  checkNone: ["已检查：店铺页上没有夸大的话，也没有你没说过的价格或说法。", "Checked: no exaggeration, and no price or claim you didn't say."],
  boastsKept: ["这些夸大的说法没有写进店铺页", "Kept off your page as exaggeration"],
  checkRemoved: ["这些内容你没说过，已自动删掉：", "These were removed because you didn't say them:"],
  step1: ["① 看看你的店", "① View your shop"],
  step1btn: ["查看店铺", "View shop"],
  step2: ["② 下载二维码，打印出来", "② Download the QR code and print it"],
  qrWhy: ["贴在摊位上，游客扫码就能看商品和价格，还能提问。", "Stick it on your stall. Visitors scan it to see your products and prices, and ask questions."],
  downloadQr: ["下载二维码", "Download QR code"],
  copyLink: ["复制店铺链接（发微信用）", "Copy shop link (to send by message)"],
  copied: ["链接已复制，可以粘贴发给别人了", "Link copied — paste it to send"],
  copyFail: ["复制失败，请长按链接手动复制。", "Couldn't copy — long-press the link to copy it."],
  step3: ["③ 像游客一样问一句试试", "③ Ask a question like a visitor would"],
  step3why: ["看看你的店会怎么回答游客。", "See how your shop answers visitors."],
  step3btn: ["试问一个问题", "Try asking a question"],
  ownerWhy: ["游客问到你没说过的事，问题会记到摊主页面；你答一句，下次自动回答。", "Questions you haven't answered yet are saved to your owner page. Answer once and the page answers next time."],
  ownerPage: ["打开我的摊主页面（请收藏，不要分享这个链接）", "Open my owner page (bookmark it; don't share this link)"],
  another: ["重新开一家店", "Start another shop"],
  // shop
  share: ["分享这家店", "Share this stall"],
  shareWhy: ["让别人用手机扫这个二维码，就能打开这家店的页面；也可以复制链接发给朋友。", "Have someone scan this QR code with their phone to open this stall's page, or copy the link and send it to a friend."],
  ownerSays: ["摊主自述", "Owner says"],
  ownerSaysNote: ["以下是摊主自己的说法，我们没有核实。", "In the owner's own words; we have not checked these."],
  ownerStated: ["以上信息都是摊主自己说的。", "All of this is what the stall owner said."],
  loc: ["摊位", "Stall"],
  hours: ["出摊时间", "Open"],
  pay: ["付款", "Payment"],
  contact: ["联系", "Contact"],
  productsTitle: ["商品和价格", "Products and prices"],
  priceBy: ["摊主报的价", "price from the owner"],
  priceAsk: ["价格请问摊主", "Ask the owner for the price"],
  notesTitle: ["摊主还说", "The owner also said"],
  chatTitle: ["问问这个摊位", "Ask about this stall"],
  chatNote: ["回答只来自摊主说过的话；摊主没说过的，会请你当面问摊主。用中文问就用中文答，用英文问就用英文答。", "Answers come only from what the stall owner said; anything else, you'll be asked to check with the owner in person. Ask in English or Chinese and you'll get the same language back."],
  askPh: ["输入你想问的问题", "Type your question"],
  send: ["发送", "Send"],
  thinking: ["正在查摊主说过的话…", "Checking what the owner said…"],
  askErr: ["没发出去，请检查网络后再试一次。", "Couldn't send — check your connection and try again."],
  emptyQ: ["请先输入你想问的问题。", "Please type your question first."],
  sugHours: ["几点出摊？", "Opening hours?"],
  sugPay: ["怎么付款？", "How to pay?"],
  sugPrice: ["都多少钱？", "Prices?"],
  qrTitle: ["分享这家店", "Share this stall"],
  downloadQrImg: ["下载二维码图片", "Download QR image"],
  copyLinkShort: ["复制链接", "Copy link"],
  close: ["关闭", "Close"],
  liveFooter: ["这个页面是用摊主说的三句话自动做的，用时", "This page was built automatically from three sentences the stall owner said, in"],
  hypeFooter: ["已检查：没有夸大的话，也没有摊主没说过的价格或说法。", "Checked: no exaggeration, and no price or claim the owner didn't say."],
  openOwn: ["我也是摊主，开我的店 →", "I run a stall too — open my shop →"],
  tryHint: ["像游客一样，在下面问一个问题试试。", "Ask a question below, like a visitor would."],
  ownerTitle: ["摊主页面：游客问过、但这里答不上的问题", "Owner page: questions visitors asked that this page couldn't answer"],
  ownerNote: ["写一句答案并保存，下次有人问就会自动回答。只有拿到这个链接的人能看到这里，请不要分享。", "Write one answer and save it; the next visitor who asks gets it automatically. Only people with this link can see this section — please don't share it."],
  ownerNone: ["目前没有答不上的问题。", "No unanswered questions right now."],
  ownerAnsPh: ["写下你的回答", "Write your answer"],
  save: ["保存答案", "Save answer"],
  saved: ["已保存，下次有人问就会这样回答。", "Saved — the next visitor who asks will get this answer."],
  refresh: ["刷新列表", "Refresh list"],
  kind_superlative: ["夸大的话", "exaggeration"],
  kind_claim: ["你没说过的说法", "a claim you didn't make"],
  kind_price: ["你没说过的价格", "a price you didn't say"],
  kind_number: ["你没说过的数字", "a number you didn't say"],
  kind_name: ["你没说过的名字", "a name you didn't say"],
  min: ["分", "m"],
  sec: ["秒", "s"],
  notFound: ["没有找到这个页面。", "Page not found."],
  notFoundWhy: ["链接可能打错了，或者这家店已经停用。", "The link may be mistyped, or this shop is no longer active."],
};

const I18N = {
  lang: "zh",
  t(k) { const v = DICT[k]; return v ? v[this.lang === "zh" ? 0 : 1] : k; },
  pick(bi) { if (!bi) return ""; return (this.lang === "zh" ? bi.zh || bi.en : bi.en || bi.zh) || ""; },
  // Text in this language only: a Chinese page never shows an English sentence in its place (and vice versa).
  only(bi) { return (bi && (this.lang === "zh" ? bi.zh : bi.en)) || ""; },
  init() {
    let l = new URLSearchParams(location.search).get("lang");
    if (!l) { try { l = localStorage.getItem("lang"); } catch {} }
    if (!l) l = "zh";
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
    document.querySelectorAll("[data-i-title]").forEach((el) => (el.title = this.t(el.dataset.iTitle)));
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
