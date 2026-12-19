// Browser click-through of the voice waiter chat. Every chip and button in every stage, on a phone, a narrow Mac window and
// a full Mac screen, with Chrome's real autoplay rule (sound must follow a tap) — not the "autoplay anything" test flag.
// For every reply it checks: the customer's words appear as their bubble, the waiter's full reply appears as a bubble,
// the transcript is scrolled to the newest bubble, and the voice actually played (the page's "playing" counter went up).
// Also: Safari-style strict sound blocking → a big "点这里听" button that plays on tap; slow speech recognition → a visible
// "正在听懂… N 秒" bubble; recognition failure → a visible "没听清" line; barge-in; close/reopen; EN view.
// Runs inside `npm run accept`, or alone: BASE=http://localhost:5770 npm run waiter   (SHOTS=<dir> saves screenshots)
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { findChrome, ctx, BASE, PHONE, MAC } from "./browser.ts";

type Rec = (rubric: string, check: string, measured: string, pass: boolean) => void;
const R = "语音服务员";
// Same browser as the other tests, but with Chrome's normal rule that sound needs a user gesture first.
const launch = () =>
  chromium.launch({ executablePath: findChrome(), headless: true, args: ["--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=user-gesture-required"] });
const NARROW = { viewport: { width: 500, height: 820 }, deviceScaleFactor: 2 };
const spoke = (p: Page) => p.evaluate(() => (window as any).__waiterSpoke || 0);
const bubbles = (p: Page) => p.evaluate(() => [...document.querySelectorAll("#wLog .w-msg")].map((e) => ({ cls: e.className.replace(/\s*new\b/, ""), text: (e.querySelector(".w-txt") || e).textContent!.trim() })));
const idle = (p: Page) => p.waitForFunction(() => { const s = document.getElementById("waiterSheet")!; return s.hidden || (s.dataset.state !== "think" && s.dataset.state !== "hear"); }, null, { timeout: 40000 });
const atBottom = (p: Page) => p.evaluate(() => { const l = document.getElementById("wLog")!; return l.scrollHeight - l.scrollTop - l.clientHeight < 4; });
const lastBot = (p: Page) => p.evaluate(() => { const b = [...document.querySelectorAll("#wLog .w-msg.bot[data-entry]")].pop(); if (!b) return null; const r = b.getBoundingClientRect(); return { text: b.querySelector(".w-txt")!.textContent!.trim(), replay: b.querySelector(".w-replay")?.textContent?.trim() || "", sugs: b.querySelectorAll("[data-sug]").length, acts: b.querySelector(".w-acts")?.textContent || "", visible: r.bottom <= innerHeight && r.height > 0 }; });
const chipKeys = (p: Page) => p.$$eval("#wChips [data-wsay]", (els) => els.map((e) => (e as HTMLElement).dataset.wsay));

// One turn: run `act` (a click), then wait for the reply and the voice. Returns what the screen shows.
async function turn(p: Page, act: () => Promise<unknown>, { audio = true } = {}) {
  const n0 = (await bubbles(p)).length, s0 = await spoke(p);
  // Remember whether a "…" (thinking) or "正在听懂" bubble ever showed between the tap and the reply.
  await p.evaluate(() => { const w = window as any; w.__sawWait = false; w.__mo?.disconnect(); w.__mo = new MutationObserver(() => { if (document.querySelector("#wLog .think, #wHearing")) w.__sawWait = true; }); w.__mo.observe(document.getElementById("wLog")!, { childList: true, subtree: true }); });
  await act();
  await p.waitForFunction((n) => document.querySelectorAll("#wLog .w-msg").length > n, n0, { timeout: 10000 }).catch(() => null);
  await idle(p).catch(() => null);
  const thinking = await p.evaluate(() => (window as any).__sawWait);
  if (audio) await p.waitForFunction((s) => ((window as any).__waiterSpoke || 0) > s, s0, { timeout: 20000 }).catch(() => null);
  const playing = await p.evaluate(() => !(window as any).__waiterAudio().paused);
  return { all: (await bubbles(p)).slice(n0), bot: await lastBot(p), played: (await spoke(p)) > s0, playing, thinking, bottom: await atBottom(p) };
}

export async function waiterChecks(rec: Rec, shots = process.env.SHOTS) {
  const b = await launch();
  try {
    for (const [vname, opts] of [["phone390", PHONE], ["mac500", NARROW], ["mac1440", MAC]] as const) {
      const c = await ctx(b, opts); const p = await c.newPage();
      const errs: string[] = []; p.on("pageerror", (e) => errs.push(e.message));
      const shot = (n: string) => (shots ? p.screenshot({ path: join(shots, `waiter-${n}-${vname}.png`), timeout: 90000 }).catch((e) => console.log(`(screenshot ${n} skipped: ${e.message.split("\n")[0]})`)) : null);
      const ok = (check: string, measured: string, pass: boolean) => rec(R, `${vname}：${check}`, measured, pass);
      await p.goto(`${BASE}/m?t=1&s=qr&lang=zh`, { waitUntil: "domcontentloaded", timeout: 60000 }); await p.waitForSelector("#items .item");
      await p.evaluate(() => sessionStorage.clear());
      await p.reload({ waitUntil: "domcontentloaded", timeout: 60000 }); await p.waitForSelector("#items .item");

      // 1. Open: greeting bubble on screen, nothing spoken or requested (the customer speaks first).
      let talked = 0; const onReq = (r: any) => { if (/\/api\/(waiter|tts)/.test(r.url())) talked++; }; p.on("request", onReq);
      await p.click("#waiterBtn"); await p.waitForTimeout(1200); p.off("request", onReq);
      const open = await p.evaluate(() => ({ hello: document.querySelector("#wLog .hello")?.textContent || "", label: document.getElementById("wTalkTxt")!.textContent, st: document.getElementById("waiterSheet")!.dataset.state, chips: [...document.querySelectorAll("#wChips button")].map((b) => b.textContent), type: document.getElementById("wTypeBtn")!.textContent, cart: !document.getElementById("wCart")!.hidden }));
      ok("打开：屏幕上有问候气泡、三个按钮和麦克风，不自动说话", `问候「${open.hello.slice(0, 14)}…」按钮 ${open.chips.join("/")}，${open.label}，请求 ${talked} 次`, talked === 0 && /想吃点什么/.test(open.hello) && open.chips.join() === "有什么推荐？,我点了什么？,就这些，下单" && open.label === "点一下，说您想吃什么" && open.type === "打字" && !open.cart && open.st === "idle");
      await shot("1-open");

      // Layout: nothing outside the screen; mic and chips visible.
      const out = await p.evaluate(() => [...document.querySelectorAll("#waiterSheet .sheet-in, #waiterSheet .sheet-in *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) && !e.closest(".w-chips") && !e.closest(".w-log"); }).map((e) => e.id || e.className).slice(0, 5));
      ok("面板完整在屏幕里（关闭、按钮、麦克风都看得见）", out.length ? `超出：${out.join(",")}` : "全部在屏幕内", !out.length);

      // 2. 我点了什么？ with an empty cart → visible answer + voice.
      let r = await turn(p, () => p.click("[data-wsay=wcRead]"));
      ok("空购物车点“我点了什么？”：我的气泡 + 服务员回答气泡 + 声音", `我：「${r.all[0]?.text}」 服务员：「${r.bot?.text}」 声音 ${r.played}`, r.all[0]?.text === "我点了什么？" && /没点菜/.test(r.bot?.text || "") && r.played && r.bottom && !!r.bot?.visible);
      ok("等回答时有“…”气泡（不是空白）", `${r.thinking}`, r.thinking);
      await shot("2-read-empty");

      // 3. 有什么推荐？ → dish buttons in the reply; tap one → cart line appears, button turns into ✓.
      r = await turn(p, () => p.click("[data-wsay=wcRec]"));
      ok("点“有什么推荐？”：回答气泡里有可点的菜，并念出来", `「${r.bot?.text.slice(0, 24)}…」 菜按钮 ${r.bot?.sugs} 个，声音 ${r.played}`, (r.bot?.sugs || 0) >= 1 && r.played && r.bottom);
      await shot("3-recommend");
      const sugName = await p.evaluate(() => { const b = document.querySelector("#wLog .w-msg.bot:last-of-type [data-sug]")!.cloneNode(true) as HTMLElement; b.querySelector(".pic")?.remove(); return b.textContent!.trim(); });
      await p.click("#wLog .w-msg.bot:last-of-type [data-sug]"); await p.waitForTimeout(300);
      const after = await p.evaluate(() => ({ cart: document.getElementById("wCart")!.textContent || "", shown: !document.getElementById("wCart")!.hidden, inBtn: document.querySelector("#wLog .w-msg.bot:last-of-type .dish-sug.in")?.textContent || "", count: document.getElementById("cartCount")!.textContent }));
      ok("点推荐里的菜：加入购物车，按钮变成“✓ 已加入”，底部出现“您点的 · 合计”", `按钮「${sugName?.trim()}」→「${after.inBtn.trim()}」，底部「${after.cart}」`, after.shown && /已加入/.test(after.inBtn) && /您点的/.test(after.cart) && /¥\d/.test(after.cart) && after.count === "1");
      await shot("4-added");

      // 4. 我点了什么？ with items.
      r = await turn(p, () => p.click("[data-wsay=wcRead]"));
      const dish = (sugName || "").replace(/^[＋+]\s*/, "").split(/\s/)[0];
      ok("有菜时点“我点了什么？”：回答里念出点的菜", `「${r.bot?.text}」 声音 ${r.played}`, !!dish && (r.bot?.text || "").includes(dish) && r.played);

      // 5. 再说一遍 (the replay button on the reply) → plays again; while playing it reads 停下 and stops the voice.
      await p.waitForFunction(() => (window as any).__waiterAudio().paused, null, { timeout: 20000 }).catch(() => null);
      const s0 = await spoke(p);
      await p.click("#wLog .w-msg.bot:last-of-type .w-replay");
      await p.waitForFunction((s) => ((window as any).__waiterSpoke || 0) > s, s0, { timeout: 15000 }).catch(() => null);
      const lab = (await p.textContent("#wLog .w-msg.bot:last-of-type .w-replay"))?.trim();
      ok("回答下面的“再说一遍”：重新念一遍，念的时候按钮变成“停下”", `声音 ${(await spoke(p)) > s0}，按钮「${lab}」`, (await spoke(p)) > s0 && lab === "停下");
      await p.click("#wLog .w-msg.bot:last-of-type .w-replay"); await p.waitForTimeout(200);
      const stopped = await p.evaluate(() => (window as any).__waiterAudio().paused);
      ok("点“停下”：声音马上停", `已停 ${stopped}，按钮「${(await p.textContent("#wLog .w-msg.bot:last-of-type .w-replay"))?.trim()}」`, stopped);

      // 6. Typing: 打字 swaps the mic row for an input; Enter sends; focus stays; 说话 brings the mic back.
      await p.click("#wTypeBtn");
      const typeUi = await p.evaluate(() => ({ input: !document.getElementById("wCompose")!.hidden, mic: getComputedStyle(document.getElementById("wTalkRow")!).display !== "none" }));
      ok("点“打字”：出现输入框，麦克风那排收起", JSON.stringify(typeUi), typeUi.input && !typeUi.mic);
      r = await turn(p, async () => { await p.fill("#wQ", "再来一个卤蛋"); await p.press("#wQ", "Enter"); });
      const focused = await p.evaluate(() => document.activeElement?.id);
      ok("打字“再来一个卤蛋”回车：我的气泡、回答气泡、加入购物车、念出来，光标还在输入框", `我：「${r.all[0]?.text}」 回答「${r.bot?.text.slice(0, 20)}…」 ${r.bot?.acts} 声音 ${r.played} 焦点 ${focused}`, r.all[0]?.text === "再来一个卤蛋" && /卤蛋/.test((await p.textContent("#wCart")) || "") && r.played && focused === "wQ" && r.bottom);
      await shot("5-typed");
      r = await turn(p, async () => { await p.fill("#wQ", "有什么不辣的"); await p.click("#wSend"); });
      ok("点“发送”按钮也能发", `我：「${r.all[0]?.text}」 回答「${r.bot?.text.slice(0, 20)}…」`, r.all[0]?.text === "有什么不辣的" && !!r.bot?.text && r.played);
      await p.click("#wVoiceBtn");
      ok("点“说话”：回到麦克风", "", await p.isVisible("#wTalk") && !(await p.isVisible("#wCompose")));

      // 7. 就这些，下单 → (eat here / takeaway) → confirm → 不对，要改 → again → 对，下单.
      let chips = await chipKeys(p);
      if (chips.includes("wcDone")) r = await turn(p, () => p.click("[data-wsay=wcDone]"));
      chips = await chipKeys(p);
      if (chips.includes("wcDine")) {
        ok("点“就这些，下单”：问在店里吃还是打包，按钮换成这两个", `「${r.bot?.text}」 按钮 ${chips}`, chips.join() === "wcDine,wcTake" && r.played);
        await shot("6-mode");
        r = await turn(p, () => p.click("[data-wsay=wcTake]"));
        chips = await chipKeys(p);
      }
      ok("选“打包带走”后：念出合计，按钮换成“对，下单 / 不对，要改”", `「${r.bot?.text}」 按钮 ${chips}`, chips.join() === "wcYes,wcNo" && /¥|元/.test(r.bot?.text || "") && r.played);
      await shot("7-confirm");
      r = await turn(p, () => p.click("[data-wsay=wcNo]"));
      chips = await chipKeys(p);
      ok("点“不对，要改”：回到点菜，按钮回到三个", `「${r.bot?.text}」 按钮 ${chips}`, chips.join() === "wcRec,wcRead,wcDone" && r.played);

      // 8. Voice turn through the real mic button (fake microphone), with speech recognition taking 6 s.
      await p.route("**/api/stt**", async (rt) => { await new Promise((ok2) => setTimeout(ok2, 6000)); await rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: "来一碗鱼籽炸酱面", ms: 6000 }) }); });
      await p.click("#wTalk");
      await p.waitForFunction(() => document.getElementById("waiterSheet")!.dataset.state === "listen", null, { timeout: 5000 }).catch(() => null);
      const lis = await p.evaluate(() => ({ st: document.getElementById("waiterSheet")!.dataset.state, label: document.getElementById("wTalkTxt")!.textContent, status: document.getElementById("wStatus")!.textContent }));
      ok("点麦克风：开始听（红色，“正在听…再点一下结束”）", JSON.stringify(lis), lis.st === "listen" && lis.label === "正在听…再点一下结束");
      await shot("8-listen");
      await p.waitForTimeout(800);
      const s1 = await spoke(p), n1 = (await bubbles(p)).length;
      await p.click("#wTalk");
      await p.waitForSelector("#wHearing", { timeout: 3000 }).catch(() => null);
      await p.waitForTimeout(2700);
      const hear = await p.evaluate(() => ({ txt: document.getElementById("wHearing")?.textContent || "", status: document.getElementById("wStatus")!.textContent, mic: (document.getElementById("wTalk") as HTMLButtonElement).disabled, label: document.getElementById("wTalkTxt")!.textContent }));
      ok("说完再点：马上出现“正在听懂您说的话…（N 秒）”气泡，秒数在走", JSON.stringify(hear), /正在听懂.*[2-9] 秒/.test(hear.txt) && hear.status === "正在听懂…" && hear.mic);
      await shot("9-hearing");
      await idle(p).catch(() => null);
      await p.waitForFunction((s) => ((window as any).__waiterSpoke || 0) > s, s1, { timeout: 20000 }).catch(() => null);
      const vb = (await bubbles(p)).slice(n1);
      ok("听懂后：我说的话变成我的气泡，服务员回答并念出来，购物车加了鱼籽炸酱面", vb.map((x) => x.text.slice(0, 16)).join(" | "), vb[0]?.text === "来一碗鱼籽炸酱面" && vb.some((x) => x.cls.includes("bot")) && (await spoke(p)) > s1 && /鱼籽/.test((await p.textContent("#wCart")) || ""));
      await shot("10-voice");
      // Barge-in while it speaks, then recognition fails → visible "没听清".
      await p.unroute("**/api/stt**");
      await p.route("**/api/stt**", (rt) => rt.fulfill({ status: 502, contentType: "application/json", body: '{"error":{"zh":"x","en":"x"}}' }));
      const s2 = await spoke(p);
      await turn(p, () => p.click("#wLog .w-msg.bot:last-of-type .w-replay"), { audio: false });
      await p.waitForFunction((s) => ((window as any).__waiterSpoke || 0) > s, s2, { timeout: 15000 }).catch(() => null);
      await p.click("#wTalk");
      const bi = await p.evaluate(() => (window as any).__waiterAudio().paused);
      await p.waitForFunction(() => document.getElementById("waiterSheet")!.dataset.state === "listen", null, { timeout: 5000 }).catch(() => null);
      ok("服务员说话时点麦克风：声音马上停，开始听", `声音停 ${bi}，状态 ${await p.evaluate(() => document.getElementById("waiterSheet")!.dataset.state)}`, bi && (await p.evaluate(() => document.getElementById("waiterSheet")!.dataset.state)) === "listen");
      await p.waitForTimeout(500); await p.click("#wTalk");
      await idle(p).catch(() => null);
      const miss = (await bubbles(p)).pop();
      ok("听不清：显示“没听清，再说一次或点‘打字’”，不卡住", `「${miss?.text}」 状态 ${await p.evaluate(() => document.getElementById("waiterSheet")!.dataset.state)}`, !!miss?.cls.includes("sys") && /没听清/.test(miss.text) && (await p.evaluate(() => document.getElementById("waiterSheet")!.dataset.state)) === "idle");
      await p.unroute("**/api/stt**");

      // 9. Close and reopen: voice stops, transcript is kept, scrolled to the newest bubble.
      const before = (await bubbles(p)).length;
      await p.click("[data-close=waiterSheet]");
      ok("点“关闭”：面板关上，声音停", "", !(await p.isVisible("#waiterSheet")) && (await p.evaluate(() => (window as any).__waiterAudio().paused)));
      await p.click("#waiterBtn"); await p.waitForTimeout(400);
      ok("再打开：刚才的对话还在，停在最新一条", `${before} → ${(await bubbles(p)).length} 条，底部 ${await atBottom(p)}`, (await bubbles(p)).length === before && (await atBottom(p)));

      // 10. 就这些，下单 → confirm → 对，下单: order placed, number shown.
      r = await turn(p, () => p.click("[data-wsay=wcDone]"));
      chips = await chipKeys(p);
      if (chips.includes("wcDine")) { r = await turn(p, () => p.click("[data-wsay=wcDine]")); chips = await chipKeys(p); }
      ok("再点“就这些，下单”：直接到确认（念出合计）", `「${r.bot?.text}」 按钮 ${chips}`, chips.join() === "wcYes,wcNo" && r.played);
      await p.click("[data-wsay=wcYes]");
      const placed = await p.waitForSelector("#doneView:not([hidden])", { timeout: 30000 }).then(() => true).catch(() => false);
      ok("点“对，下单”：下单成功，显示取餐号", `${placed} 取餐号 ${await p.textContent("#doneNo").catch(() => "")}`, placed && !(await p.isVisible("#waiterSheet")) && !!(await p.textContent("#doneNo")));
      await p.waitForTimeout(1500); await shot("11-placed");

      // 11. EN view: close-free path — the language button sits on the page, so switch, then reopen the waiter.
      await p.click("#again"); await p.waitForSelector("#menuView:not([hidden])");
      await p.click("[data-act=lang]");
      await p.click("#waiterBtn"); await p.waitForTimeout(300);
      const en = await p.evaluate(() => ({ hello: document.querySelector("#wLog .hello")?.textContent || "", chips: [...document.querySelectorAll("#wChips button")].map((b) => b.textContent).join("/"), label: document.getElementById("wTalkTxt")!.textContent, type: document.getElementById("wTypeBtn")!.textContent, title: document.getElementById("wH")!.textContent }));
      ok("EN：问候、按钮、麦克风提示都变成英文", JSON.stringify(en), /What would you like/.test(en.hello) && en.chips === "What do you recommend?/What did I order?/That's all, place it" && en.type === "Type" && !/[一-鿿]/.test(en.chips + en.label + en.type + en.title));
      r = await turn(p, () => p.click("[data-wsay=wcRec]"));
      ok("EN：点“What do you recommend?”得到英文回答并念出来", `「${r.bot?.text.slice(0, 40)}…」 replay「${r.bot?.replay}」 声音 ${r.played}`, /[a-z]{3}/i.test(r.bot?.text || "") && /^(Say that again|Stop)$/.test(r.bot?.replay || "") && r.played);
      await shot("12-en");
      await p.click("[data-close=waiterSheet]"); await p.click("[data-act=lang]");
      ok("页面没有脚本错误", errs.join(" | ") || "无", !errs.length);
      await c.close();
    }

    // 12. Safari-style strict sound blocking: sound only plays when started inside the tap itself, and no Web Audio.
    //     The reply must still be fully on screen, with a big "点这里听" that plays when tapped.
    for (const [label, webAudio] of [["strict", false], ["webaudio", true]] as const) {
      const c = await ctx(b, PHONE); const p = await c.newPage();
      await c.addInitScript((keepWA: boolean) => {
        let tap = false;
        document.addEventListener("click", () => { tap = true; setTimeout(() => { tap = false; }, 0); }, true);
        const orig = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { return tap ? orig.call(this) : Promise.reject(new DOMException("blocked", "NotAllowedError")); };
        if (!keepWA) { (window as any).AudioContext = undefined; (window as any).webkitAudioContext = undefined; }
      }, webAudio);
      await p.goto(`${BASE}/m?t=1&s=qr&lang=zh`, { waitUntil: "domcontentloaded", timeout: 60000 }); await p.waitForSelector("#items .item");
      await p.click("#waiterBtn");
      const r = await turn(p, () => p.click("[data-wsay=wcRec]"), { audio: webAudio });
      await p.waitForTimeout(1500);
      const st = await p.evaluate(() => ({ via: (window as any).__waiterVoiceVia || "", n: (window as any).__waiterSpoke || 0 }));
      if (!webAudio) {
        const btn = await p.evaluate(() => { const b = document.querySelector("#wLog .w-msg.bot:last-of-type .w-replay") as HTMLElement; return { txt: b?.textContent?.trim(), loud: b?.classList.contains("loud") }; });
        rec(R, "浏览器不让自动出声（像 Safari）：回答整句照样显示，按钮变成大的“点这里听”", `「${r.bot?.text.slice(0, 20)}…」 按钮「${btn.txt}」 loud=${btn.loud} 自动声音 ${st.n}`, !!r.bot?.text && btn.txt === "点这里听" && !!btn.loud && st.n === 0);
        if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "waiter-13-blocked-phone390.png") });
        await p.click("#wLog .w-msg.bot:last-of-type .w-replay");
        await p.waitForFunction(() => ((window as any).__waiterSpoke || 0) > 0, null, { timeout: 15000 }).catch(() => null);
        rec(R, "点“点这里听”：声音放出来", `声音次数 ${await spoke(p)}，正在放 ${!(await p.evaluate(() => (window as any).__waiterAudio().paused))}`, (await spoke(p)) > 0);
      } else {
        rec(R, "<audio> 被拒但 Web Audio 已在点按时解锁：自动改用 Web Audio 念出来", `声音次数 ${st.n}，方式 ${st.via}`, st.n > 0 && st.via === "webaudio");
      }
      await c.close();
    }
  } finally { await b.close(); }
}

if (import.meta.main ?? process.argv[1]?.endsWith("waiter-ui.ts")) {
  let pass = 0, total = 0; const rows: string[] = [];
  await waiterChecks((r, ch, m, ok) => { total++; if (ok) pass++; rows.push(`| ${ok ? "PASS" : "FAIL"} | ${ch} | ${m.replace(/\|/g, "/")} |`); console.log(`${ok ? "PASS" : "FAIL"} [${r}] ${ch} — ${m}`); });
  if (process.env.TABLE) (await import("node:fs")).writeFileSync(process.env.TABLE, rows.join("\n") + "\n");
  console.log(`\n${pass}/${total} passed`); process.exit(pass === total ? 0 : 1);
}
