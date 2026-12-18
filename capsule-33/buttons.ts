// Rule 7 + 8 check: click every button, link, toggle and dialog control on every screen, in Chinese and English,
// assert the visible result of each click, and audit every visible string for the wrong language.
// Runs its own offline server (no model calls, no image quota) on a random port with a temp data dir.
// Usage: node capsule-33/buttons.ts        exit code 1 if anything fails
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { start } from "./server.ts";

type L = "zh" | "en";
const other = (l: L): L => (l === "zh" ? "en" : "zh");

// What each control must visibly produce, per language (hardcoded on purpose: the page's own dictionary is what's under test).
const X = {
  zh: {
    h1: "不知道给十年后的自己写什么？", switchTo: "EN", early: "差不多了，直接写信", turnErr: "网络有点慢，没收到回复。", retry: "重试",
    q2: "现在最让你在意", inputPh: "用你自己的话说…", edit: "✎ 修改", done: "✓ 改好了", aiTag: "AI 插画 · 来自你的故事", artTag: "Mark印 插画",
    meter: "原话占", draftErr: "网络有点慢，信还没写好。", expired: "草稿已过期，请重新开始", saveFail: "保存失败，请检查网络后重试",
    yourCard: "你的卡片", privateOn: "🔒 仅自己可见", publicOn: "🌐 已公开", confirmPublic: "公开后，任何拿到链接", nfcDone: "已写入 NFC 卡 ✓",
    nfcNo: "此浏览器不支持网页写入 NFC", nfcFail: "写入失败", copied: "已复制", sealed: "这封信已封存", wrongPin: "密码不对，再试一次。",
    lockedOut: "错误次数太多", confirmDel: "删除后无法恢复", deleted: "这封信已删除", gone: "这张卡片不存在，或已被主人删除。", noPage: "找不到这个页面。",
    writeOwn: "写一封自己的信 →", aiArt: "AI 插画", art: "Mark印 插画", sendAria: "发送",
    nfcSimple: "复制这个链接，用任意 NFC App 写入卡片。", skip: "跳过", nudge: "能说一个具体的画面吗", thin: ["还好", "不知道"], netDrop: "连接断了，信还在", draftGone: "这份草稿已失效", restart: "重新开始", ready: "你的卡片做好了", returning: "已经写过？",
    chGet: "你会得到：一封用你原话写成的信", writeIt: "写我的信", picNoneHint: "不生成任何 AI 图", toneHintPlain: "像日记", lenHintShort: "约 100–150 字",
    tour0: "欢迎！", tour1: "第 1 步", tourStep6: "6 / 6", tourBtn: "演示教程", adminLogin: "主办方登录", adminTitle: "活动后台", adminWrong: "PIN 不对。",
    numsTitle: "这些数字是什么意思？", sopH1: "活动执行 SOP", sopLink: "活动执行 SOP",
    answers: ["今天在武汉光谷的黑客松现场，楼下的热干面已经凉了。", "最放不下的是我妈，她一直说想去新疆看雪。", "想问十年后的我：你带她去新疆了吗？还会熬夜写代码吗？", "别再说等忙完这阵了。"],
  },
  en: {
    h1: "Not sure what to write to yourself in ten years?", switchTo: "中文", early: "That's enough, write my letter", turnErr: "The network is slow, no reply yet.", retry: "Retry",
    q2: "What matters most to you right now", inputPh: "In your own words…", edit: "✎ Edit", done: "✓ Done", aiTag: "AI illustration · from your story", artTag: "Mark印 illustration",
    meter: "your words", draftErr: "The network is slow, the letter isn't ready yet.", expired: "Draft expired, please start again", saveFail: "Couldn't save. Check the network and try again.",
    yourCard: "Your card", privateOn: "🔒 Only me", publicOn: "🌐 Public", confirmPublic: "Anyone with the link or the card", nfcDone: "Written to the NFC card ✓",
    nfcNo: "This browser can't write NFC", nfcFail: "Couldn't write.", copied: "Copied", sealed: "This letter is sealed", wrongPin: "Wrong PIN, try again.",
    lockedOut: "Too many tries", confirmDel: "This can't be undone", deleted: "The letter was deleted", gone: "This card doesn't exist, or its owner deleted it.", noPage: "This page doesn't exist.",
    writeOwn: "Write your own letter →", aiArt: "AI illustration", art: "Mark印 illustration", sendAria: "Send",
    nfcSimple: "Copy this link to write it to a card with any NFC app.", skip: "Skip", nudge: "Can you give me one concrete moment", thin: ["fine", "idk"], netDrop: "Connection dropped. Your letter is still here.", draftGone: "This draft is no longer valid", restart: "Start over", ready: "Your card is ready", returning: "Already wrote one?",
    chGet: "You'll get a letter in your own words", writeIt: "Write my letter", picNoneHint: "No AI picture is made", toneHintPlain: "Like a diary", lenHintShort: "About 70–120 words",
    tour0: "Welcome!", tour1: "Step 1", tourStep6: "6 / 6", tourBtn: "Show me how", adminLogin: "Organiser sign-in", adminTitle: "Organiser dashboard", adminWrong: "Wrong PIN.",
    numsTitle: "What do these numbers mean?", sopH1: "Event SOP", sopLink: "Event SOP",
    answers: ["I'm in a co-working space in Wuhan and my coffee is cold.", "My little sister Lily starts university next year.", "Did you keep the promise to Lily?", "Stop waiting for the perfect time."],
  },
};

// ---------- harness ----------
type Row = { lang: L; screen: string; control: string; ok: boolean; detail: string };
const rows: Row[] = [];
let cur: { lang: L; screen: string } = { lang: "zh", screen: "" };
const screen = (s: string) => (cur.screen = s);
async function step(control: string, fn: () => Promise<string | void>) {
  try {
    const d = (await fn()) ?? "";
    rows.push({ ...cur, control, ok: true, detail: d });
    console.log(`PASS [${cur.lang}] ${cur.screen} › ${control}${d ? ` → ${d}` : ""}`);
  } catch (e) {
    const msg = (e as Error).message.split("\n")[0];
    rows.push({ ...cur, control, ok: false, detail: msg });
    console.log(`FAIL [${cur.lang}] ${cur.screen} › ${control}: ${msg}`);
  }
}
function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const T = 6_000;
async function waitText(p: Page, sel: string, text: string, timeout = T) {
  try {
    await p.waitForFunction(([s, t]) => [...document.querySelectorAll(s)].some((e) => (e as HTMLElement).innerText.includes(t)), [sel, text] as const, { timeout });
  } catch {
    const got = await p.$$eval(sel, (es) => es.map((e) => (e as HTMLElement).innerText).join(" | ")).catch(() => "(none)");
    throw new Error(`expected ${sel} to show "${text}", got "${got.slice(0, 160)}"`);
  }
  return text;
}
async function visible(p: Page, sel: string, timeout = T) {
  await p.locator(sel).first().waitFor({ state: "visible", timeout });
}
async function hidden(p: Page, sel: string, timeout = T) {
  await p.locator(sel).first().waitFor({ state: "hidden", timeout });
}
async function toast(p: Page, text: string) {
  return waitText(p, "#toast.on", text);
}
function nextDialog(p: Page, accept: boolean): Promise<string> {
  return new Promise((ok) =>
    p.once("dialog", async (d) => {
      const m = d.message();
      accept ? await d.accept() : await d.dismiss();
      ok(m);
    }),
  );
}

/** Rule 8: every visible string (text, placeholders, aria-labels) must be in the page's language. User content is skipped. */
async function audit(p: Page, lang: L, where: string) {
  await step(`language audit (${where})`, async () => {
    const texts = await p.evaluate(() => {
      const skip = ".msg.me, .letter, #dTitle, .face .title, #editor, .sign, svg, script, style, [hidden]";
      const out: string[] = [];
      const shown = (el: Element) => {
        const cs = getComputedStyle(el);
        return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && (el as HTMLElement).getClientRects().length > 0;
      };
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const el = w.currentNode.parentElement;
        const t = w.currentNode.textContent?.trim();
        if (!el || !t || el.closest(skip) || !shown(el)) continue;
        out.push(t);
      }
      for (const el of document.querySelectorAll("[placeholder], [aria-label]")) {
        if (el.closest(skip) || !shown(el)) continue;
        for (const a of ["placeholder", "aria-label"]) if (el.getAttribute(a)) out.push(el.getAttribute(a)!);
      }
      return { texts: out, htmlLang: document.documentElement.lang, title: document.title };
    });
    const brand = lang === "en" ? ["Mark印", "时光胶囊", "数命SPU", "中文"] : ["Mark印", "Mark", "MARK", "Time Capsule", "TIME CAPSULE", "NFC Tools", "NFC", "Chrome", "iPhone", "App", "SPU", "PIN", "AI", "EN", "No.", "SOP", "SHA-256", "mod", "PUBLIC_BASE_URL", "NTAG215", "HTTPS", "/healthz", "claude -p", "total_cost_usd", "token", "app/server/llm.ts", "API", "Node", "GPU", "Excel", ".xlsx", "/sop", "Mark印"];
    const bad = texts.texts.filter((t) => {
      if (/^https?:\/\//.test(t)) return false;
      let s = t;
      for (const b of brand) s = s.split(b).join(" ");
      return lang === "en" ? /[一-鿿]/.test(s) : /[A-Za-z]{3,}/.test(s);
    });
    const formula = texts.texts.find((t) => /[×÷＝]| = /.test(t));
    assert(!formula, `formula text on the page: "${formula}"`);
    const leak = texts.texts.concat(texts.title).find((t) => MODEL_NAMES.test(t));
    assert(!leak, `model/provider name shown to users: "${leak}"`);
    assert(texts.htmlLang.startsWith(lang), `<html lang> is ${texts.htmlLang}`);
    assert(bad.length === 0, `wrong-language strings: ${JSON.stringify(bad.slice(0, 5))}`);
    return `${texts.texts.length} strings, html lang=${texts.htmlLang}`;
  });
}

const MODEL_NAMES = /\b(opus|claude|anthropic|grok|xai|x\.ai|deepseek|qwen|gpt|openai)\b/i;
const leaks: string[] = [];

/** Rule: the newest chat bubble is fully visible above the pinned composer, and the input is on screen. */
async function chatInView(p: Page, what: string) {
  await step(`after ${what}: newest bubble fully above the composer, input on screen`, async () => {
    try {
      await p.waitForFunction(() => {
        const last = document.querySelector("#msgs")?.lastElementChild as HTMLElement | null;
        const comp = document.querySelector("#composer .in") as HTMLElement | null;
        const inp = document.querySelector("#input") as HTMLElement | null;
        if (!last || !comp || !inp) return false;
        const lb = last.getBoundingClientRect(), cb = comp.getBoundingClientRect(), ib = inp.getBoundingClientRect();
        return lb.bottom <= cb.top + 1 && lb.bottom > 0 && ib.top >= 0 && ib.bottom <= window.innerHeight;
      }, null, { timeout: 4000 });
    } catch {
      const g = await p.evaluate(() => {
        const r = (s: string) => document.querySelector(s)?.getBoundingClientRect();
        const last = (document.querySelector("#msgs")?.lastElementChild as HTMLElement)?.getBoundingClientRect();
        return { lastBottom: last?.bottom, composerTop: r("#composer .in")?.top, inputBottom: r("#input")?.bottom, vh: window.innerHeight };
      });
      throw new Error(`not in view: ${JSON.stringify(g)}`);
    }
    return "in view without scrolling";
  });
}

// ---------- the run ----------
const dataDir = mkdtempSync(join(tmpdir(), "capsule-buttons-"));
const srv = await start({ port: 0, dataDir, offline: true, quiet: true });
const B = `http://127.0.0.1:${srv.port}`;
const CHROME = process.env.CHROME ?? "/home/michael/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell";
const browser: Browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--disable-gpu"] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

async function newPhone(lang: L, opts: { nfc?: boolean; clipboard?: boolean; tour?: boolean; mac?: boolean } = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext(opts.mac ? { viewport: { width: 1440, height: 900 }, locale: lang === "zh" ? "zh-CN" : "en-US", acceptDownloads: true } : { ...phone, locale: lang === "zh" ? "zh-CN" : "en-US", acceptDownloads: true });
  if (!opts.tour) await ctx.addInitScript(() => { try { localStorage.setItem("capsule33.tourDone", "1"); } catch {} });
  if (opts.clipboard) await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: B });
  if (opts.nfc)
    await ctx.addInitScript(() => {
      // stand-in for Android Chrome's Web NFC: records what would be written to the tag
      (window as any).NDEFReader = class {
        async write(msg: unknown) {
          if ((window as any).__nfcFail) throw new DOMException("tag lost", "NetworkError");
          (window as any).__nfc = msg;
        }
      };
    });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => rows.push({ ...cur, control: "no page errors", ok: false, detail: e.message }));
  page.on("response", async (r) => {
    const type = r.headers()["content-type"] ?? "";
    if (!r.url().startsWith(B) || !/json|html/.test(type)) return;
    const body = await r.text().catch(() => "");
    const m = body.replace(/<script[\s\S]*?<\/script>/g, "").match(MODEL_NAMES);
    if (m) leaks.push(`[${cur.lang}] ${r.url().replace(B, "").split("?")[0]} says "${m[0]}"`);
  });
  return { ctx, page };
}

for (const lang of ["zh", "en"] as L[]) {
  const x = X[lang];
  const o = X[other(lang)];
  cur = { lang, screen: "" };

  // ===== Flow 1: owner phone, full path =====
  const { page: p } = await newPhone(lang, { nfc: true, clipboard: true });
  screen("intro");
  await step("open /", async () => {
    await p.goto(`${B}/?lang=${lang}`);
    return waitText(p, "h1", x.h1);
  });
  await audit(p, lang, "intro");
  await step(`language switch button "${x.switchTo}"`, async () => {
    await p.click("#lang");
    await waitText(p, "h1", o.h1);
    await waitText(p, "#lang", o.switchTo);
    return `h1 → "${o.h1}"`;
  });
  await audit(p, other(lang), "intro after switch");
  await step(`language switch button "${o.switchTo}" (back)`, async () => {
    await p.click("#lang");
    return waitText(p, "h1", x.h1);
  });
  await step(`numbers panel "${x.numsTitle}"`, async () => {
    await p.click("#numsIntro summary");
    await waitText(p, "#numsIntro li", "3:00");
    return `${await p.locator("#numsIntro li").count()} numbers explained`;
  });
  await step(`SOP link "${x.sopLink}" → SOP page`, async () => {
    await p.click("#sopLink");
    await waitText(p, "h1", x.sopH1);
    assert((await p.locator("section.panel").count()) === 6, "expected 6 SOP phases");
    await waitText(p, "#numbers", lang === "zh" ? "每个数字" : "every number");
    return "6 phases + load + cost + numbers";
  });
  await audit(p, lang, "SOP page");
  await step(`SOP page language link "${x.switchTo}"`, async () => {
    await p.click("#langSwitch");
    await waitText(p, "h1", o.sopH1);
    await p.click("#langSwitch");
    return waitText(p, "h1", x.sopH1);
  });
  await step(`SOP page "${x.writeOwn}" link`, async () => {
    await p.click("#writeOwn");
    return waitText(p, "h1", x.h1);
  });
  await step("name field + start button", async () => {
    await p.fill("#name", lang === "zh" ? "小林" : "Sam");
    await p.click("#start");
    await visible(p, "#s-chat");
    await waitText(p, ".msg.ai", lang === "zh" ? "小林" : "Sam");
    await waitText(p, "#timer", "/ 3:00");
    return "chat open, first question greets by name, 3:00 timer running";
  });

  screen("chat");
  await audit(p, lang, "chat");
  const chips = await p.$$eval("#chips button", (bs) => bs.map((b) => b.textContent!));
  for (let i = 0; i < chips.length; i++)
    await step(`starter chip "${chips[i]}"`, async () => {
      await p.locator("#chips button").nth(i).click();
      const v = await p.inputValue("#input");
      assert(v === chips[i].replace(/……|…/, ""), `input is "${v}"`);
      return `input = "${v}"`;
    });
  await step("send button while the network fails → error + retry button", async () => {
    await p.route("**/api/turn", (r) => r.abort());
    await p.fill("#input", x.answers[0]);
    await p.click("#sendBtn");
    await waitText(p, ".msg.me", x.answers[0]);
    await waitText(p, ".msg.err", x.turnErr);
    await waitText(p, ".msg.err button", x.retry);
    return `"${x.turnErr}" + [${x.retry}]`;
  });
  await audit(p, lang, "chat error");
  await step(`retry button "${x.retry}"`, async () => {
    await p.unroute("**/api/turn");
    await p.click(".msg.err button");
    await hidden(p, ".msg.err");
    await waitText(p, ".msg.ai", x.q2);
    const on = await p.locator("#progress span.on").count();
    assert(on === 1, `progress shows ${on}/4`);
    return "question 2 shown, progress 1/4";
  });
  await chatInView(p, "question 2");
  await step("Enter key sends", async () => {
    await p.locator("#chips button").first().click();
    await p.fill("#input", x.answers[1]);
    await p.press("#input", "Enter");
    await waitText(p, ".msg.me", x.answers[1]);
    await p.waitForFunction(() => document.querySelectorAll(".msg.ai").length >= 3 && !document.querySelector(".typing"));
    return "answer 2 sent, question 3 shown";
  });
  await chatInView(p, "answer 2 + question 3");
  await step(`"${x.early}" button appears after 2 answers`, async () => {
    await visible(p, "#early");
    return waitText(p, "#early", x.early);
  });
  await step("language switch during the chat", async () => {
    await p.click("#lang");
    const ph = await p.getAttribute("#input", "placeholder");
    assert(ph === o.inputPh, `placeholder "${ph}"`);
    const aria = await p.getAttribute("#sendBtn", "aria-label");
    assert(aria === o.sendAria, `send aria-label "${aria}"`);
    await p.click("#lang");
    assert((await p.getAttribute("#input", "placeholder")) === x.inputPh, "placeholder did not switch back");
    return `placeholder + send label switch to ${other(lang)} and back`;
  });
  await step("send button (answers 3 and 4) → choices sheet, nothing generated yet", async () => {
    for (const a of x.answers.slice(2)) {
      await p.fill("#input", a);
      await p.click("#sendBtn");
      await waitText(p, ".msg.me", a);
      if (a !== x.answers[3]) await p.waitForFunction(() => !document.querySelector(".typing"));
    }
    await visible(p, "#s-choices", 10_000);
    await waitText(p, "#chGet", x.chGet);
    const c = await p.evaluate("getChoices()");
    assert(JSON.stringify(c) === JSON.stringify({ picture: "ai", tone: "warm", length: "medium", style: "watercolor" }), `defaults ${JSON.stringify(c)}`);
    assert(await p.isHidden("#draftView"), "a draft before the choices");
    return "defaults: AI picture, warm, medium";
  });
  screen("choices");
  await audit(p, lang, "choices");
  const pick = (name: string, value: string) => p.click(`label:has(input[name="${name}"][value="${value}"])`);
  await step("picture choice → its explanation", async () => {
    await pick("picture", "none");
    await waitText(p, "#picHint", x.picNoneHint);
    await pick("picture", "ai");
    return x.picNoneHint;
  });
  await step("tone + length choices → their explanations", async () => {
    await pick("tone", "plain");
    await waitText(p, "#toneHint", x.toneHintPlain);
    await pick("length", "short");
    await waitText(p, "#lenHint", x.lenHintShort);
    await pick("tone", "warm");
    await pick("length", "medium");
    return "plain / short explained, back to defaults";
  });
  await step("More options → picture style", async () => {
    await p.click("#more summary");
    await pick("style", "ink");
    assert((await p.evaluate("getChoices().style")) === "ink", "style not picked");
    await pick("style", "watercolor");
    await p.click("#more summary");
    return "ink wash / watercolour";
  });
  await step(`"${x.writeIt}" → draft`, async () => {
    await p.click("#writeIt");
    await visible(p, "#draftView", 15_000);
    await waitText(p, "#meter", x.meter);
    assert((await p.locator("#dLetter mark").count()) > 0, "no own-words underline");
    return `letter shown, ${await p.textContent("#meter")}`;
  });

  screen("draft");
  await step("AI picture arrives (the person chose it)", async () => waitText(p, "#artTag", x.aiTag));
  await audit(p, lang, "draft");
  await step("change choices → rewrite without chatting again (no AI picture, playful)", async () => {
    const before = await p.evaluate("draft.draftId");
    const msgs = await p.locator(".msg").count();
    await p.click("#adjust summary");
    await pick("picture", "none");
    await pick("tone", "playful");
    await p.click("#regen");
    await p.waitForFunction((b) => (window as any).draft?.draftId !== b && !document.querySelector("#draftView")?.hasAttribute("hidden"), before, { timeout: 10_000 });
    await waitText(p, "#artTag", x.artTag);
    assert((await p.getAttribute("#artImg", "src")) === "/art.svg", "AI picture still shown");
    assert((await p.locator(".msg").count()) === msgs, "the chat was redone");
    assert((await p.evaluate("getChoices().tone")) === "playful", "choice lost");
    return "new draft, Mark印 illustration, chat untouched";
  });
  await step("change back to an AI picture → rewrite → AI picture", async () => {
    await p.click("#adjust summary");
    await pick("picture", "ai");
    await pick("tone", "warm");
    await p.click("#regen");
    await waitText(p, "#artTag", x.aiTag, 10_000);
    return x.aiTag;
  });
  const newTitle = lang === "zh" ? "给十年后的小林" : "To Sam, ten years on";
  const added = lang === "zh" ? "这一句是我自己改的。" : "I added this line myself.";
  await step(`edit button "${x.edit}" → editor`, async () => {
    await p.click("#editBtn");
    await visible(p, "#editor");
    await hidden(p, "#paper");
    await waitText(p, "#editBtn", x.done);
    return `editor open, button "${x.done}"`;
  });
  await step("language switch while editing keeps the button state", async () => {
    await p.click("#lang");
    await waitText(p, "#editBtn", o.done);
    await p.click("#lang");
    return waitText(p, "#editBtn", x.done);
  });
  await step(`done button "${x.done}" → edits applied`, async () => {
    await p.fill("#eTitle", newTitle);
    await p.fill("#eLetter", (await p.inputValue("#eLetter")) + "\n\n" + added);
    await p.click("#editBtn");
    await visible(p, "#paper");
    await waitText(p, "#dTitle", newTitle);
    await waitText(p, "#dLetter", added);
    await waitText(p, "#editBtn", x.edit);
    return `title "${newTitle}", added line shown, meter ${await p.textContent("#meter")}`;
  });
  await step('"another version" button → loading, new draft, same picture', async () => {
    const before = await p.evaluate("draft.draftId");
    await p.route("**/api/draft", async (r) => {
      await new Promise((ok) => setTimeout(ok, 900));
      await r.continue();
    });
    await p.click("#redo");
    await visible(p, "#drafting");
    await visible(p, "#draftView", 10_000);
    await p.unroute("**/api/draft");
    const after = await p.evaluate("draft.draftId");
    assert(after !== before, "draft id unchanged");
    assert((await p.textContent("#dTitle")) !== newTitle, "old edited title still shown");
    await waitText(p, "#artTag", x.aiTag);
    return "loader shown, fresh draft, AI picture kept";
  });
  await step('"another version" while offline → error + retry button', async () => {
    await p.route("**/api/draft", (r) => r.abort());
    await p.click("#redo");
    await visible(p, "#draftErr", 10_000);
    await waitText(p, "#draftErr", x.draftErr);
    return waitText(p, "#draftRetry", x.retry);
  });
  await audit(p, lang, "draft error");
  await step(`draft retry button "${x.retry}"`, async () => {
    await p.unroute("**/api/draft");
    await p.click("#draftRetry");
    await visible(p, "#draftView", 10_000);
    await hidden(p, "#draftErr");
    return "draft back";
  });

  await step(`draft numbers panel "${x.numsTitle}"`, async () => {
    await p.click("#numsDraft summary");
    await waitText(p, "#numsDraft li", "40%–75%");
    return `${await p.locator("#numsDraft li").count()} numbers explained`;
  });
  screen("confirm");
  await step("seal button stays disabled until PIN (4–8 digits) + confirmation", async () => {
    assert(await p.isDisabled("#save"), "enabled with nothing filled");
    await p.fill("#pin", "12");
    await p.check("#agree");
    assert(await p.isDisabled("#save"), "enabled with a 2-digit PIN");
    await p.fill("#pin", "25a80");
    assert((await p.inputValue("#pin")) === "2580", "non-digits not stripped");
    await p.uncheck("#agree");
    assert(await p.isDisabled("#save"), "enabled without the confirmation tick");
    await p.check("#agree");
    assert(await p.isEnabled("#save"), "still disabled with PIN + tick");
    return "disabled → disabled → disabled → enabled";
  });
  await step("seal button when the draft is gone → banner with a start-over button", async () => {
    await p.route("**/api/save", (r) => r.fulfill({ status: 410, contentType: "application/json", body: '{"error":"draft_expired"}' }));
    await p.click("#save");
    await visible(p, "#draftGone");
    await waitText(p, "#draftGone", x.draftGone);
    await waitText(p, "#restart", x.restart);
    await p.unroute("**/api/save");
    return `${x.draftGone} + [${x.restart}]`;
  });
  await step("seal button while the connection is down → keep-the-letter retry banner", async () => {
    await p.route("**/api/save", (r) => r.abort());
    await p.waitForFunction(() => !(document.querySelector("#save") as HTMLButtonElement).disabled);
    const letter = await p.textContent("#dLetter");
    await p.click("#save");
    await visible(p, "#saveRetry");
    await waitText(p, "#saveRetry", x.netDrop);
    assert((await p.textContent("#dLetter")) === letter, "letter changed");
    await p.unroute("**/api/save");
    return x.netDrop;
  });
  await audit(p, lang, "seal retry");
  let cardUrl = "";
  await step("retry-seal button → stamp → card page", async () => {
    await p.click("#saveRetryBtn");
    await visible(p, ".stampfx");
    await p.waitForURL(/\/c\/[A-Za-z0-9_-]{22}(\?.*)?$/, { timeout: 10_000 });
    cardUrl = p.url().split("?")[0];
    await waitText(p, "#owner", x.yourCard);
    await waitText(p, "#vis", x.privateOn);
    return `${cardUrl.replace(/\/c\/.+/, "/c/<token>")}, ${x.privateOn}`;
  });

  screen("owner card");
  await step(`"${x.ready}" panel with 3 numbered points`, async () => {
    await waitText(p, "#ownerTitle", x.ready);
    const n = await p.locator("#steps > li").count();
    assert(n === 3, `${n} points`);
    assert((await p.locator("#lock, #lockForm").count()) === 0, "old lock button still there");
    return "① link = card + copy/NFC ② only you ③ PIN on another phone";
  });
  await step("card shows the picture tag", async () => waitText(p, ".art-tag", x.aiArt));
  await audit(p, lang, "owner card");
  await step(`card language link "${x.switchTo}"`, async () => {
    const letter = await p.textContent(".letter");
    await p.click("#langSwitch");
    await p.waitForURL(/\?lang=/);
    await waitText(p, "#owner", o.yourCard);
    assert((await p.textContent(".letter")) === letter, "the letter itself changed");
    return `labels → ${other(lang)}, letter unchanged`;
  });
  await audit(p, other(lang), "owner card after switch");
  await step(`card language link "${o.switchTo}" (back)`, async () => {
    await p.click("#langSwitch");
    return waitText(p, "#owner", x.yourCard);
  });
  const { page: s } = await newPhone(lang);
  await step("make-public switch → dialog → Cancel keeps it private", async () => {
    const d = nextDialog(p, false);
    await p.click("#pub");
    const msg = await d;
    assert(msg.includes(x.confirmPublic), `dialog said "${msg}"`);
    assert(!(await p.isChecked("#pub")), "switch turned on after Cancel");
    await waitText(p, "#vis", x.privateOn);
    await s.goto(cardUrl);
    await waitText(s, "main", x.sealed);
    return `dialog "${msg.slice(0, 24)}…", still private, stranger sees the seal`;
  });
  await step("make-public switch → dialog → OK makes it public", async () => {
    const d = nextDialog(p, true);
    await p.click("#pub");
    await d;
    await waitText(p, "#vis", x.publicOn);
    await s.reload();
    await waitText(s, ".letter", x.answers[3].slice(0, 6));
    assert((await s.locator("#owner").count()) === 0, "stranger sees owner controls");
    return `${x.publicOn}, stranger reads the letter, no owner controls`;
  });
  await step("make-public switch off → private again", async () => {
    await p.click("#pub");
    await waitText(p, "#vis", x.privateOn);
    await s.reload();
    await waitText(s, "main", x.sealed);
    return `${x.privateOn}, stranger sees the seal again`;
  });
  await step("Web NFC phone: write button shown, copy-link line hidden", async () => {
    await visible(p, "#nfc");
    assert(await p.isHidden("#nfcHow"), "copy-link line shown on a Web NFC phone");
    return "branch: NDEFReader present";
  });
  await step("write-to-NFC button (Web NFC phone)", async () => {
    await p.click("#nfc");
    await waitText(p, "#nfcmsg", x.nfcDone);
    const rec = await p.evaluate("window.__nfc.records[0]");
    assert((rec as any).recordType === "url" && (rec as any).data === cardUrl.split("?")[0], `wrote ${JSON.stringify(rec)}`);
    return `${x.nfcDone} url record = card link`;
  });
  await step("write-to-NFC button when the tag write fails", async () => {
    await p.evaluate("window.__nfcFail = true");
    await p.click("#nfc");
    return waitText(p, "#nfcmsg", x.nfcFail);
  });
  await step("owner on a phone without Web NFC (iPhone/desktop): no write button, one line + copy", async () => {
    const { page: w } = await newPhone(lang, { clipboard: true });
    await w.goto(cardUrl.split("?")[0] + `?lang=${lang}`);
    await w.fill("#pin", "2580");
    await w.click("#unlock");
    await waitText(w, "#owner", x.yourCard);
    assert(await w.isHidden("#nfc"), "write button shown without Web NFC");
    await waitText(w, "#nfcHow", x.nfcSimple);
    await w.click("#copy");
    await toast(w, x.copied);
    assert((await w.evaluate(() => navigator.clipboard.readText())) === cardUrl.split("?")[0], "clipboard");
    await w.context().close();
    return `"${x.nfcSimple}" + copy works`;
  });
  await step(`card numbers panel "${x.numsTitle}"`, async () => {
    await p.click("#nums summary");
    await waitText(p, "#nums li", "No.");
    await p.click("#numsAll");
    await waitText(p, "h1", x.sopH1);
    await p.goBack();
    return waitText(p, "#owner", x.yourCard);
  });
  await step("copy-link button", async () => {
    await p.click("#copy");
    await toast(p, x.copied);
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    assert(clip === cardUrl.split("?")[0], `clipboard "${clip}"`);
    return `${x.copied}, clipboard = card link`;
  });
  screen("sealed cover (owner on another phone)");
  const { page: u } = await newPhone(lang);
  await step(`another phone opens the link → "${x.sealed}" + PIN box on the same page`, async () => {
    await u.goto(cardUrl);
    await waitText(u, "h1", x.sealed);
    await visible(u, "#pin");
    await visible(u, "#unlock");
    return "sealed cover, PIN box and Open button right there";
  });
  await audit(u, lang, "sealed");
  await step(`sealed numbers panel "${x.numsTitle}"`, async () => {
    await u.click("#nums summary");
    return waitText(u, "#nums li", "PIN");
  });
  await step("open button with an empty PIN is blocked", async () => {
    const url0 = u.url();
    await u.click("#unlock");
    await u.waitForTimeout(300);
    assert(u.url() === url0 && (await u.locator("#pinErr").count()) === 0, "form submitted empty");
    return "browser asks for the PIN, nothing sent";
  });
  await step("open button with a wrong PIN", async () => {
    await u.fill("#pin", "0000");
    await u.click("#unlock");
    return waitText(u, "#pinErr", x.wrongPin);
  });
  await step("open button with the right PIN", async () => {
    await u.fill("#pin", "2580");
    await u.click("#unlock");
    await waitText(u, "#owner", x.yourCard);
    await u.context().close();
    return "letter + owner controls on the second phone";
  });

  screen("owner card");
  await step("delete button → dialog → Cancel keeps it", async () => {
    const d = nextDialog(p, false);
    await p.click("#del");
    const msg = await d;
    assert(msg.includes(x.confirmDel), `dialog said "${msg}"`);
    await p.waitForTimeout(300);
    await waitText(p, "#owner", x.yourCard);
    return `dialog "${msg.slice(0, 20)}…", card still there`;
  });
  await step("delete button → dialog → OK deletes", async () => {
    const d = nextDialog(p, true);
    await p.click("#del");
    await d;
    await p.waitForURL(/\/\?deleted=1/);
    await toast(p, x.deleted);
    assert(new URL(p.url()).searchParams.get("lang") === lang, "language lost after delete");
    return `back on the start page: "${x.deleted}"`;
  });

  screen("deleted card / 404");
  await step("deleted card link shows the gone page", async () => {
    const r = await p.goto(cardUrl);
    assert(r?.status() === 404, `status ${r?.status()}`);
    return waitText(p, "main", x.gone);
  });
  await audit(p, lang, "gone");
  await step(`gone page language link "${x.switchTo}"`, async () => {
    await p.click("#langSwitch");
    return waitText(p, "main", o.gone);
  });
  await step("gone page home button", async () => {
    await p.click("#home");
    return waitText(p, "h1", o.h1);
  });
  await step("unknown page → 404 page + home button", async () => {
    const r = await p.goto(`${B}/nope?lang=${lang}`);
    assert(r?.status() === 404, `status ${r?.status()}`);
    await waitText(p, "main", x.noPage);
    await p.click("#home");
    return waitText(p, "h1", x.h1);
  });
  await audit(p, lang, "start page after delete");

  // ===== Flow 2: early finish, picture fallback, stranger with PIN lockout =====
  const { page: q } = await newPhone(lang);
  screen("early finish");
  await step("home page tells returning writers where their letter is", async () => {
    await q.goto(`${B}/?lang=${lang}`);
    return waitText(q, "#returning", x.returning);
  });
  await step(`"${x.early}" button → draft with built-in picture`, async () => {
    await q.route("**/api/image", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":false,"reason":"quota"}' }));
    await q.goto(`${B}/?lang=${lang}`);
    await q.click("#start");
    for (const a of x.answers.slice(0, 2)) {
      await q.waitForFunction(() => !document.querySelector(".typing") && document.querySelectorAll(".msg.ai").length > 0);
      await q.fill("#input", a);
      await q.click("#sendBtn");
      await waitText(q, ".msg.me", a);
    }
    await visible(q, "#early");
    await q.click("#early");
    await visible(q, "#s-choices");
    await q.click("#writeIt");
    await visible(q, "#draftView", 10_000);
    await waitText(q, "#artTag", x.artTag);
    return `draft from 2 answers, "${x.artTag}"`;
  });
  let card2 = "";
  await step("seal with the built-in picture", async () => {
    await q.fill("#pin", "1357");
    await q.check("#agree");
    await q.click("#save");
    await q.waitForURL(/\/c\/[A-Za-z0-9_-]{22}(\?.*)?$/, { timeout: 10_000 });
    card2 = q.url().split("?")[0];
    return waitText(q, ".art-tag", x.art);
  });

  screen("thin answers");
  await step(`thin answer → nudge + "${x.skip}" chip → skip moves on`, async () => {
    const { page: n } = await newPhone(lang);
    await n.goto(`${B}/?lang=${lang}`);
    await n.click("#start");
    await n.waitForFunction(() => !document.querySelector(".typing") && document.querySelectorAll(".msg.ai").length === 1);
    await n.fill("#input", x.thin[0]);
    await n.click("#sendBtn");
    await waitText(n, ".msg.ai", x.nudge);
    await waitText(n, "#skipNudge", x.skip);
    await n.waitForTimeout(400);
    const nb = await n.evaluate(() => { const l = document.querySelector("#msgs")!.lastElementChild!.getBoundingClientRect(); return l.bottom <= document.querySelector("#composer .in")!.getBoundingClientRect().top + 1; });
    assert(nb, "nudge bubble hidden behind the composer");
    assert((await n.locator("#progress span.on").count()) === 0, "progress moved on a nudge");
    await n.click("#skipNudge");
    await waitText(n, ".msg.ai", x.q2);
    assert(await n.evaluate(() => document.activeElement?.id === "input"), "input lost focus after Skip");
    assert((await n.locator("#progress span.on").count()) === 1, "progress not 1/4 after skip");
    assert((await n.locator("#skipNudge").count()) === 0, "skip chip still shown");
    await n.context().close();
    return "nudge → skip → question 2, progress 1/4";
  });
  await step("thin answer → nudge → rich answer moves on (no second nag)", async () => {
    const { page: n } = await newPhone(lang);
    await n.goto(`${B}/?lang=${lang}`);
    await n.click("#start");
    await n.waitForFunction(() => !document.querySelector(".typing") && document.querySelectorAll(".msg.ai").length === 1);
    await n.fill("#input", x.thin[1]);
    await n.click("#sendBtn");
    await waitText(n, ".msg.ai", x.nudge);
    await n.fill("#input", x.answers[0]);
    await n.click("#sendBtn");
    await waitText(n, ".msg.ai", x.q2);
    assert(await n.evaluate(() => document.activeElement?.id === "input"), "input lost focus after Send");
    await n.waitForTimeout(500);
    const ok = await n.evaluate(() => { const l = document.querySelector("#msgs")!.lastElementChild!.getBoundingClientRect(); const c = document.querySelector("#composer .in")!.getBoundingClientRect(); const i = document.querySelector("#input")!.getBoundingClientRect(); return l.bottom <= c.top + 1 && l.bottom > 0 && i.bottom <= innerHeight; });
    assert(ok, "question 2 not in view above the composer");
    assert((await n.locator("#progress span.on").count()) === 1, "progress not 1/4");
    await n.context().close();
    return "nudge → detail → question 2";
  });

  screen("start over");
  await step(`"${x.restart}" button → fresh start page, old chat gone`, async () => {
    const { page: r } = await newPhone(lang);
    await r.route("**/api/image", (rt) => rt.fulfill({ status: 200, contentType: "application/json", body: '{"ok":false}' }));
    await r.goto(`${B}/?lang=${lang}`);
    await r.click("#start");
    for (const a of x.answers.slice(0, 2)) {
      await r.waitForFunction(() => !document.querySelector(".typing") && document.querySelectorAll(".msg.ai").length > 0);
      await r.fill("#input", a);
      await r.click("#sendBtn");
      await waitText(r, ".msg.me", a);
    }
    await visible(r, "#early");
    await r.click("#early");
    await visible(r, "#s-choices");
    await r.click("#writeIt");
    await visible(r, "#draftView", 10_000);
    await r.route("**/api/save", (rt) => rt.fulfill({ status: 410, contentType: "application/json", body: '{"error":"draft_expired"}' }));
    await r.fill("#pin", "2468");
    await r.check("#agree");
    await r.click("#save");
    await visible(r, "#draftGone");
    await r.click("#restart");
    await waitText(r, "h1", x.h1);
    await r.waitForTimeout(300);
    assert(await r.isHidden("#s-chat"), "chat still shown");
    assert((await r.evaluate(() => sessionStorage.getItem("capsule33"))) === null, "old session kept");
    await r.context().close();
    return "intro shown, session cleared";
  });

  screen("stranger sealed view");
  const { page: z } = await newPhone(lang);
  await step("stranger opens the card link", async () => {
    await z.goto(card2);
    await waitText(z, "main", x.sealed);
    assert((await z.content()).includes(x.answers[0].slice(0, 6)) === false, "letter leaked");
    const img = await z.evaluate(async (u) => (await fetch(u + "/img")).status, card2);
    assert(img === 403, `image status ${img}`);
    return "sealed, letter absent, picture 403";
  });
  await audit(z, lang, "stranger sealed");
  await step(`sealed page language link "${x.switchTo}"`, async () => {
    await z.click("#langSwitch");
    await waitText(z, "main", o.sealed);
    await z.click("#langSwitch");
    return waitText(z, "main", x.sealed);
  });
  await step(`"${x.writeOwn}" link`, async () => {
    await z.click("#writeOwn");
    await waitText(z, "h1", x.h1);
    await z.goBack();
    return "start page in the same language";
  });
  await step("5 wrong PINs lock the card; even the right PIN waits", async () => {
    await z.goto(card2);
    for (let i = 0; i < 5; i++) {
      await z.fill("#pin", "9999");
      await z.click("#unlock");
      await z.waitForLoadState();
    }
    await waitText(z, "#pinErr", x.lockedOut);
    await z.fill("#pin", "1357");
    await z.click("#unlock");
    return waitText(z, "#pinErr", x.lockedOut);
  });

  screen("guided tour");
  const { page: tp } = await newPhone(lang, { tour: true });
  await step("first visit opens the tour (welcome, not a numbered step)", async () => {
    await tp.goto(`${B}/?lang=${lang}`);
    await waitText(tp, "#tourText", x.tour0);
    return x.tour0;
  });
  await audit(tp, lang, "tour welcome");
  await step("tour Start → step 1 spotlights Start; tapping the spotlight does it", async () => {
    await tp.click("#tourNext");
    await waitText(tp, "#tourText", x.tour1);
    await visible(tp, "#tourHole");
    await tp.click("#tourHole");
    await waitText(tp, ".tour-n", "2 / 6");
    return "step 2";
  });
  await step("tour steps 2–5 with sample answers, no typing: chat → choices → draft → seal", async () => {
    for (const k of [3, 4, 5]) {
      await tp.click("#tourNext");
      await waitText(tp, ".tour-n", `${k} / 6`, 20_000);
    }
    await tp.click("#tourNext");
    await tp.waitForURL(/\/c\/[A-Za-z0-9_-]{22}/, { timeout: 20_000 });
    await waitText(tp, ".tour-n", x.tourStep6);
    await visible(tp, "#owner");
    return "card page, step 6 / 6";
  });
  await step("tour Done → finished, card is the sample letter", async () => {
    await tp.click("#tourNext");
    await hidden(tp, "#tourTip");
    await waitText(tp, ".letter", lang === "zh" ? "别再说等忙完这阵了" : "Stop waiting for the perfect time");
    return "done";
  });
  await step(`"${x.tourBtn}" link on the card replays the tour; Skip closes it`, async () => {
    await tp.click("#tourLink");
    await waitText(tp, "#tourText", x.tour0);
    await tp.click("#tourSkip");
    await hidden(tp, "#tourTip");
    await tp.reload();
    await tp.waitForTimeout(500);
    assert((await tp.locator("#tourTip").count()) === 0, "tour came back after Skip");
    return "replayed, skipped, stays closed";
  });
  await step(`"${x.tourBtn}" header button replays the tour`, async () => {
    await tp.click("#tourBtn");
    await waitText(tp, "#tourText", x.tour0);
    await tp.click("#tourSkip");
    return "replayed";
  });
  await tp.context().close();

  screen("organiser dashboard");
  for (const mac of [false, true]) {
    const { page: ap } = await newPhone(lang, { mac });
    const where = mac ? "Mac 1440×900" : "phone";
    await step(`/admin asks for the organiser PIN (${where})`, async () => {
      await ap.goto(`${B}/admin?lang=${lang}`);
      return waitText(ap, "h1", x.adminLogin);
    });
    if (!mac) await audit(ap, lang, "admin login");
    await step("wrong organiser PIN → message", async () => {
      await ap.fill("#apin", "0000");
      await ap.click("#adminEnter");
      return waitText(ap, "#adminErr", x.adminWrong);
    });
    await step("right PIN → headline numbers, privacy note", async () => {
      await ap.fill("#apin", "2033");
      await ap.click("#adminEnter");
      await waitText(ap, "h1", x.adminTitle);
      assert((await ap.locator(".tile").count()) === 6, "6 headline numbers");
      const text = await ap.evaluate(() => document.body.innerText);
      for (const bad of [x.answers[0].slice(0, 8), x.answers[1].slice(0, 8), lang === "zh" ? "这一句是我自己改的" : "I added this line myself", "2580", "1357"]) assert(!text.includes(bad), `dashboard shows letter content: "${bad}"`);
      return `${await ap.textContent("#kSealed .big")} sealed, no letter content`;
    });
    if (!mac) await audit(ap, lang, "admin");
    await step("date filter + tutorial toggle", async () => {
      await ap.check("#fTutorial");
      await ap.click("#fApply");
      await ap.waitForURL(/tutorial=1/);
      assert(await ap.isChecked("#fTutorial"), "toggle lost");
      return "filtered";
    });
    await step("drill-down: a day → its hours", async () => {
      await ap.locator("a.drill").first().click();
      await ap.waitForURL(/day=/);
      return `${await ap.locator("#hourTable tr").count() - 1} hour rows`;
    });
    await step("export → .xlsx download", async () => {
      const [dl] = await Promise.all([ap.waitForEvent("download"), ap.click("#export")]);
      const name = dl.suggestedFilename();
      const path = await dl.path();
      const { statSync } = await import("node:fs");
      assert(name.endsWith(".xlsx") && statSync(path!).size > 3000, `${name}`);
      return name;
    });
    await step("dashboard language switch", async () => {
      await ap.click("#langSwitch");
      await waitText(ap, "h1", o.adminTitle);
      await ap.click("#langSwitch");
      return waitText(ap, "h1", x.adminTitle);
    });
    await step("sign out → PIN page again", async () => {
      await ap.click("#adminLogout");
      return waitText(ap, "h1", x.adminLogin);
    });
    await ap.context().close();
  }
}

await browser.close();
srv.close();
for (const l of [...new Set(leaks)]) rows.push({ lang: "zh", screen: "responses", control: "no model/provider names in pages or API responses", ok: false, detail: l });
if (!leaks.length) rows.push({ lang: "zh", screen: "responses", control: "no model/provider names in any page or API response (zh + en)", ok: true, detail: "" });
const fails = rows.filter((r) => !r.ok);
const controls = rows.filter((r) => !r.control.startsWith("language audit"));
console.log(`\n${rows.length} checks (${controls.length} control clicks + ${rows.length - controls.length} language audits) in zh + en: ${rows.length - fails.length} passed, ${fails.length} failed`);
for (const f of fails) console.log(`  FAIL [${f.lang}] ${f.screen} › ${f.control}: ${f.detail}`);
process.exit(fails.length ? 1 : 0);
