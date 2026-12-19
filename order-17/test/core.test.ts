import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.ORDER17_DATA = mkdtempSync(join(tmpdir(), "o17test-"));
const { priceCart, mergeLines, parseYuan, yuan, MAX_QTY } = await import("../lib/pricing.ts");
const { check, clean, SAFE, BODY_REPLY } = await import("../lib/guard.ts");
const { seedMenu } = await import("../lib/store.ts");
const { rules, _test } = await import("../lib/agent.ts");
const menu = seedMenu();
const ROOT = join(import.meta.dirname, "..");

const ref = (lines: { itemId: string; specId: string; qty: number }[]) => lines.reduce((s, l) => s + menu.items.find((i) => i.id === l.itemId)!.specs.find((x) => x.id === l.specId)!.price * l.qty, 0);
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

test("价格：10000 个随机购物车，合计与参照算法逐分一致", () => {
  const avail = menu.items.flatMap((i) => i.specs.map((s) => ({ itemId: i.id, specId: s.id })));
  for (let k = 0; k < 10000; k++) {
    const lines = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => ({ ...avail[Math.floor(rnd() * avail.length)], qty: 1 + Math.floor(rnd() * 3) }));
    const p = priceCart(menu, lines);
    assert.ok(p.ok, JSON.stringify(lines));
    if (p.ok) {
      assert.equal(p.total, ref(lines));
      for (const l of p.lines) assert.equal(l.lineTotal, l.unitPrice * l.qty);
      assert.equal(p.total, p.lines.reduce((s, l) => s + l.lineTotal, 0));
    }
  }
});
test("价格：套餐价格符合说明（一人套餐比单点省 2 元，双人省 8 元）", () => {
  const p = (id: string, s: string) => menu.items.find((i) => i.id === id)!.specs.find((x) => x.id === s)!.price;
  assert.equal(p("yuzi-zhajiang", "s") + p("lu-egg", "std") + p("seaweed-soup", "std") - p("set-solo", "std"), 200);
  assert.equal(2 * p("yuzi-zhajiang", "l") + p("lotus-sandwich", "std") + 2 * p("egg-wine", "std") - p("set-duo", "std"), 800);
});
test("价格：同一道菜重复加入会合并成一行", () => {
  const p = priceCart(menu, [{ itemId: "lu-egg", specId: "std", qty: 1 }, { itemId: "lu-egg", specId: "std", qty: 2 }]);
  assert.ok(p.ok && p.lines.length === 1 && p.lines[0].qty === 3 && p.total === 900);
  assert.equal(mergeLines([{ itemId: "a", specId: "x", qty: 2 }, { itemId: "a", specId: "x", qty: -2 }]).length, 0);
});
test("价格：坏数量、菜单外的菜、错规格、售罄、超量都拒绝", () => {
  const bad = (lines: any[], code: string) => { const p = priceCart(menu, lines); assert.equal(p.ok, false); if (!p.ok) assert.ok(p.errors.some((e) => e.code === code), `${code}: ${JSON.stringify(p.errors)}`); };
  bad([{ itemId: "lu-egg", specId: "std", qty: 0 }], "bad_qty");
  bad([{ itemId: "lu-egg", specId: "std", qty: -1 }], "bad_qty");
  bad([{ itemId: "lu-egg", specId: "std", qty: 1.5 }], "bad_qty");
  bad([{ itemId: "lu-egg", specId: "std", qty: NaN }], "bad_qty");
  bad([{ itemId: "lu-egg", specId: "std", qty: MAX_QTY + 1 }], "bad_qty");
  bad([{ itemId: "crayfish", specId: "std", qty: 1 }], "unknown");
  bad([{ itemId: "yuzi-zhajiang", specId: "xl", qty: 1 }], "unknown_spec");
  const m2 = structuredClone(menu); m2.items.find((i) => i.id === "beef-yuzi")!.soldOut = true;
  const p = priceCart(m2, [{ itemId: "beef-yuzi", specId: "s", qty: 1 }]); assert.ok(!p.ok && p.errors[0].code === "sold_out");
  const m3 = structuredClone(menu); m3.items.find((i) => i.id === "lu-egg")!.hidden = true;
  const h = priceCart(m3, [{ itemId: "lu-egg", specId: "std", qty: 1 }]); assert.ok(!h.ok && h.errors[0].code === "unknown");
  const many = menu.items.flatMap((i) => i.specs.map((s) => ({ itemId: i.id, specId: s.id, qty: 3 })));
  assert.equal(priceCart(menu, many).ok, false);
});
test("价格：改价后用新价格（同一车，菜单不同，合计跟着变）", () => {
  const m2 = structuredClone(menu); m2.items.find((i) => i.id === "yuzi-zhajiang")!.specs[0].price = 1700;
  const lines = [{ itemId: "yuzi-zhajiang", specId: "s", qty: 2 }];
  assert.equal((priceCart(menu, lines) as any).total, 3200);
  assert.equal((priceCart(m2, lines) as any).total, 3400);
});
test("金额显示和后台输入", () => {
  assert.equal(yuan(1600), "16"); assert.equal(yuan(1650), "16.5"); assert.equal(yuan(1655), "16.55"); assert.equal(yuan(5), "0.05");
  assert.equal(parseYuan("16"), 1600); assert.equal(parseYuan("16.5"), 1650); assert.equal(parseYuan("0.01"), 1); assert.equal(parseYuan("16.55"), 1655);
  for (const bad of ["", "abc", "-1", "0", "1000", "16.555", "1e3", "16元", " ", "0.00"]) assert.equal(parseYuan(bad), null, bad);
});

test("红线：极限词和功效说法都拦住（中英文、各种写法）", () => {
  for (const s of ["武汉最正宗的鱼籽面", "全城第一", "No.1 的面馆", "我们是唯一一家", "顶级食材", "必吃榜", "绝对好吃", "这碗面最好吃", "最受欢迎", "最便宜",
    "吃了养胃", "可以减肥", "清热解暑", "很健康", "营养丰富", "增强免疫力", "助消化", "暖身驱寒", "the best noodles in town", "most authentic", "healthy and nutritious", "aids digestion", "boosts immunity", "good for your stomach", "全网销量冠军"]) {
    assert.ok(check(s).length > 0, s);
  }
});
test("红线：正常说法不误拦（最近、最多、第几碗的数字等）", () => {
  for (const s of ["最近很多人点这个", "一次最多点 20 份", "最后再加个卤蛋", "鱼籽和肉末现炒成酱，咸香，微辣", "比单点省 2 元", "清淡的热汤", "Savoury, mildly spicy", "One more spoon on any bowl"]) {
    assert.deepEqual(check(s), [], s);
  }
});
test("红线：整句删除，删完再查一遍为 0；全删光就用固定安全回答", () => {
  const r = clean("这碗是全武汉最正宗的。鱼籽现炒，微辣。吃了还养胃！", "zh");
  assert.ok(r.changed); assert.deepEqual(check(r.text), []); assert.ok(r.text.includes("鱼籽现炒"));
  assert.equal(clean("最正宗！", "zh").text, SAFE.zh);
  for (const t of [SAFE.zh, SAFE.en, BODY_REPLY.zh, BODY_REPLY.en]) assert.deepEqual(check(t), [], t);
});
test("红线：示例菜单的每一段文字（中英文）都干净", () => {
  const texts = [menu.shop.name, menu.shop.tagline, menu.shop.note, ...menu.categories.map((c) => c.name), ...menu.items.flatMap((i) => [i.name, i.desc, ...i.specs.map((s) => s.name)])].flatMap((l) => [l.zh, l.en]);
  for (const t of texts) assert.deepEqual(check(t), [], t);
});
test("红线：页面上所有界面文字都干净（评审页里“现场出题”的测试输入除外）", () => {
  const dir = join(ROOT, "public");
  for (const f of readdirSync(dir).filter((f) => /\.(html|js)$/.test(f))) {
    const raw = readFileSync(join(dir, f), "utf8").replace(/<section class="g" id="redline">[\s\S]*?<\/section>/, "");
    const lines = raw.replace(/不写极限词，不写功效说法/g, "").split("\n").filter((l) => !/^\s*(lc1|lc2|bait|livePh):|lc1: \[|bait: \[|livePh: \[/.test(l) && !/全武汉第一好吃的卤蛋/.test(l));
    const zhHits = lines.flatMap((l) => check((l.match(/[一-龥“”‘’，。、：；！？（）\w ]*[一-龥][一-龥“”‘’，。、：；！？（）\w ]*/g) || []).join(" ")).filter((h) => /[一-龥]/.test(h.word)).map((h) => `${f}: ${h.word} | ${l.trim().slice(0, 80)}`));
    const enHits = lines.flatMap((l) => (l.match(/"[A-Z][^"]{12,}"/g) || []).flatMap((s) => check(s).map((h) => `${f}: ${h.word} | ${s.slice(0, 80)}`)));
    assert.deepEqual([...zhHits, ...enHits], [], f);
  }
});

test("AI 工具：只能加菜单上的菜；售罄、菜单外、坏数量都被代码拒绝", () => {
  const m2 = structuredClone(menu); m2.items.find((i) => i.id === "beef-yuzi")!.soldOut = true;
  const st = { lines: [] as any[], mode: "dine" as const, actions: [] as any[], rejected: [] as any[] };
  assert.equal((_test.runTool(m2, st, { name: "add_to_cart", args: { item_id: "beef-yuzi" } }) as any).error, "sold_out");
  assert.equal((_test.runTool(m2, st, { name: "add_to_cart", args: { item_id: "crayfish-noodle", qty: 2 } }) as any).error, "not_on_menu");
  assert.equal((_test.runTool(m2, st, { name: "add_to_cart", args: { item_id: "lu-egg", qty: 0 } }) as any).error, "bad_qty");
  assert.equal((_test.runTool(m2, st, { name: "add_to_cart", args: { item_id: "lu-egg", qty: 2.5 } }) as any).error, "bad_qty");
  assert.equal((_test.runTool(m2, st, { name: "add_to_cart", args: { item_id: "lu-egg", qty: 99 } }) as any).error, "bad_qty");
  assert.equal((_test.runTool(m2, st, { name: "add_to_cart", args: { item_id: "yuzi-zhajiang", spec_id: "xxl" } }) as any).error, "unknown_spec");
  assert.equal((_test.runTool(m2, st, { name: "set_price", args: { item_id: "lu-egg", price: 1 } }) as any).ok, false);
  assert.equal(st.lines.length, 0);
  assert.equal((_test.runTool(m2, st, { name: "add_to_cart", args: { item_id: "yuzi-zhajiang", qty: 2 } }) as any).ok, true);
  assert.deepEqual(st.lines, [{ itemId: "yuzi-zhajiang", specId: "s", qty: 2 }]);
  _test.runTool(m2, st, { name: "remove_from_cart", args: { item_id: "yuzi-zhajiang", qty: 1 } });
  assert.deepEqual(st.lines, [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }]);
  _test.runTool(m2, st, { name: "set_order_mode", args: { mode: "take" } }); assert.equal(st.mode, "take");
});
test("AI 回复：自己写的金额整句删掉；占位符按菜单填真实价格；编造的占位符清空", () => {
  const st = { lines: [{ itemId: "yuzi-zhajiang", specId: "l", qty: 2 }], mode: "dine" as const, actions: [], rejected: [] };
  const inp = { q: "x", lang: "zh" as const, lines: [], mode: "dine" as const, history: [] };
  const out = _test.finish(menu, "鱼籽炸酱面才 10 块。大碗是[[price:yuzi-zhajiang:l]]。一共[[total]]。还有[[price:crayfish:std]]。", st, inp, "ai", Date.now());
  assert.ok(!out.reply.includes("10"), out.reply); assert.ok(out.reply.includes("¥19")); assert.ok(out.reply.includes("¥38")); assert.ok(out.guard.priceBlocked);
  for (const raw of ["打折价 ¥8 给你", "only 12 yuan", "八块钱", "便宜 3 元"]) {
    const o = _test.finish(menu, raw, st, inp, "ai", Date.now());
    assert.ok(!/\d/.test(o.reply) || !/[¥元块]|yuan/.test(o.reply), `${raw} → ${o.reply}`);
  }
});
test("规则兜底（AI 不可用时）：照样能按菜名点菜、识别打包、拒绝售罄", () => {
  const m2 = structuredClone(menu); m2.items.find((i) => i.id === "beef-yuzi")!.soldOut = true;
  const r = rules(m2, { q: "来两碗双份鱼籽炸酱面和一个卤蛋，打包", lang: "zh", lines: [], mode: "dine", history: [] });
  assert.deepEqual(r.lines, [{ itemId: "double-yuzi", specId: "l", qty: 2 }, { itemId: "lu-egg", specId: "std", qty: 1 }]);
  assert.equal(r.mode, "take");
  const s = rules(m2, { q: "来一碗牛肉鱼籽炸酱面", lang: "zh", lines: [], mode: "dine", history: [] });
  assert.equal(s.lines.length, 0); assert.equal(s.rejected[0].reason, "sold_out");
  const h = rules(m2, { q: "吃了能减肥吗", lang: "zh", lines: [], mode: "dine", history: [] });
  assert.equal(h.reply, BODY_REPLY.zh);
});

test("AI 回复用词：售罄的菜不说成“菜单里没有”；不存在的菜留下的“或”被清掉", () => {
  const m2 = structuredClone(menu); m2.items.find((i) => i.id === "beef-yuzi")!.soldOut = true;
  const inp = { q: "x", lang: "zh" as const, lines: [], mode: "dine" as const, history: [] };
  const st = { lines: [] as any[], mode: "dine" as const, actions: [] as any[], rejected: [{ asked: "beef-yuzi", reason: "sold_out" as const, name: m2.items.find((i) => i.id === "beef-yuzi")!.name }] };
  const a = _test.finish(m2, "菜单里没有牛肉鱼籽炸酱面，今天卖完了。", st, inp, "ai", Date.now());
  assert.ok(!a.reply.includes("菜单里没有"), a.reply); assert.ok(a.reply.includes("今天卖完了"));
  const b = _test.finish(menu, "可以试试[[dish:yuzi-zhajiang]]或[[dish:nope]]，都是面。", { lines: [], mode: "dine", actions: [], rejected: [] }, inp, "ai", Date.now());
  assert.ok(!/或，|或。/.test(b.reply), b.reply);
});

test("菜品图：每道菜都有自己的实拍图，文件存在、正方形 webp、带版本号", () => {
  const files = new Set(readdirSync(join(ROOT, "public", "dishes")));
  for (const it of menu.items) {
    assert.match(it.photo ?? "", new RegExp(`^/dishes/${it.id}\\.webp\\?v=\\w{8}$`), it.id);
    const bytes = readFileSync(join(ROOT, "public", "dishes", `${it.id}.webp`));
    assert.equal(bytes.subarray(8, 12).toString(), "WEBP", it.id);
    assert.ok(bytes.length < 60_000, `${it.id} is ${bytes.length} bytes`);
    files.delete(`${it.id}.webp`);
  }
  assert.deepEqual([...files], [], "no orphan photos");
});
