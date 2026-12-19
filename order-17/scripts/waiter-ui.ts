// Browser test of the voice waiter's behaviour: silent on open, tap-to-toggle mic, spoken reply with one short caption,
// barge-in (tapping the mic stops the waiter's voice), STT failure never leaves a stuck state, and the panel fits the screen.
// Runs inside `npm run accept`, or alone: BASE=https://shop-t03.besafr.app npm run waiter  (SHOTS=<dir> also saves screenshots)
import { join } from "node:path";
import { launch, ctx, BASE, PHONE, MAC } from "./browser.ts";

type Rec = (rubric: string, check: string, measured: string, pass: boolean) => void;
const R = "语音服务员";
const state = (p: any) => p.evaluate(() => document.getElementById("waiterSheet")!.dataset.state);

export async function waiterChecks(rec: Rec, shots = process.env.SHOTS) {
  const b = await launch();
  try {
    for (const [vname, opts] of [["1440", MAC], ["390", PHONE]] as const) {
      const c = await ctx(b, opts); const p = await c.newPage();
      const shot = (n: string) => (shots ? p.screenshot({ path: join(shots, `waiter-${n}-${vname}.png`) }) : null);
      await p.goto(`${BASE}/m?t=1&s=qr&lang=zh`); await p.waitForSelector("#items .item");
      let talked = 0; p.on("request", (r: any) => { if (/\/api\/(waiter|tts)/.test(r.url())) talked++; });
      await p.click("#waiterBtn"); await p.waitForTimeout(1500);
      const open = await p.evaluate(() => ({ say: document.getElementById("wSay")!.textContent, label: document.getElementById("wTalkTxt")!.textContent, st: document.getElementById("waiterSheet")!.dataset.state, spoke: (window as any).__waiterSpoke || 0 }));
      rec(R, `${vname}：打开后不说话，不出大段字，只有“点一下，说您想吃什么”`, `请求 ${talked} 次，文字「${open.say}」，提示「${open.label}」`, talked === 0 && !open.say && open.spoke === 0 && open.st === "idle" && open.label === "点一下，说您想吃什么");
      await shot("open");

      // Layout: every element of the panel is inside the viewport (nothing clipped at the right edge).
      for (const vp of vname === "1440" ? [{ width: 1440, height: 900 }, { width: 1280, height: 800 }] : [{ width: 390, height: 844 }]) {
        await p.setViewportSize(vp); await p.waitForTimeout(300);
        const out = await p.evaluate(() => [...document.querySelectorAll("#waiterSheet .sheet-in, #waiterSheet .sheet-in *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) && !e.closest(".w-chips"); }).map((e) => e.id || e.className).slice(0, 5));
        rec(R, `${vp.width}×${vp.height}：服务员面板完整在屏幕里，“关闭”按钮没被切掉`, out.length ? `超出：${out.join(",")}` : "全部在屏幕内", !out.length);
      }

      // STT fails → short "didn't catch that" message, never stuck. (Fake mic; STT answered with an error.)
      await p.route("**/api/stt**", (r: any) => r.fulfill({ status: 502, contentType: "application/json", body: '{"error":{"zh":"x","en":"x"}}' }));
      await p.click("#wTalk"); await p.waitForFunction(() => document.getElementById("waiterSheet")!.dataset.state === "listen", null, { timeout: 5000 }).catch(() => null);
      const listenLabel = await p.textContent("#wTalkTxt"); const st1 = await state(p);
      await shot("listen");
      await p.waitForTimeout(400); await p.click("#wTalk");
      const t0 = Date.now();
      await p.waitForFunction(() => document.getElementById("waiterSheet")!.dataset.state === "idle", null, { timeout: 9000 }).catch(() => null);
      const note = await p.textContent("#wNote");
      rec(R, `${vname}：点一下开始听，再点一下结束；没听清时 8 秒内提示，不卡住`, `听：${st1}「${listenLabel}」→ ${Date.now() - t0}ms 后「${note}」`, st1 === "listen" && listenLabel === "正在听…再点一下结束" && (await state(p)) === "idle" && /没听清/.test(note || "") && Date.now() - t0 < 8500);
      await p.unroute("**/api/stt**");

      // Spoken reply: audio plays, only one short caption on screen.
      const before = await p.evaluate(() => (window as any).__waiterSpoke || 0);
      await p.evaluate(() => (window as any).__waiterSay("来一碗鱼籽炸酱面"));
      await p.waitForFunction((n) => ((window as any).__waiterSpoke || 0) > n, before, { timeout: 40000 }).catch(() => null);
      const sp = await p.evaluate(() => ({ spoke: (window as any).__waiterSpoke || 0, st: document.getElementById("waiterSheet")!.dataset.state, status: document.getElementById("wStatus")!.textContent, cap: document.getElementById("wSay")!.textContent || "", playing: !(window as any).__waiterAudio().paused, longest: Math.max(0, ...[...document.querySelectorAll("#waiterSheet .w-body p")].map((e) => (e.textContent || "").length)) }));
      rec(R, `${vname}：回答用声音念出来（正在说…），屏幕上最多一行短字`, `播放 ${sp.playing}，状态「${sp.status}」，字幕「${sp.cap}」(${sp.cap.length} 字)`, sp.spoke > before && sp.playing && sp.st === "speak" && sp.status === "正在说…" && sp.cap.length <= 20 && sp.longest <= 20);
      await shot("speak");

      // Barge-in: tapping the mic while the waiter is talking stops the voice at once and starts listening.
      await p.click("#wTalk");
      const bi = await p.evaluate(() => ({ paused: (window as any).__waiterAudio().paused }));
      await p.waitForFunction(() => document.getElementById("waiterSheet")!.dataset.state === "listen", null, { timeout: 5000 }).catch(() => null);
      rec(R, `${vname}：服务员说话时点麦克风，声音马上停，开始听`, `声音停 ${bi.paused}，状态 ${await state(p)}`, bi.paused && (await state(p)) === "listen");
      await p.click("[data-close=waiterSheet]");
      await c.close();
    }
  } finally { await b.close(); }
}

if (import.meta.main ?? process.argv[1]?.endsWith("waiter-ui.ts")) {
  let pass = 0, total = 0;
  await waiterChecks((r, ch, m, ok) => { total++; if (ok) pass++; console.log(`${ok ? "PASS" : "FAIL"} [${r}] ${ch} — ${m}`); });
  console.log(`\n${pass}/${total} passed`); process.exit(pass === total ? 0 : 1);
}
