import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { chat, type Msg, type ToolCall } from "./llm.ts";
import { findItem, findSpec, mergeLines, priceCart, yuan, MAX_QTY, type CartLine } from "./pricing.ts";
import { clean, check, BODY_REPLY, type Hit } from "./guard.ts";
import { DATA, writeJson } from "./store.ts";
import type { Menu, L10n } from "./types.ts";

export type Lang = "zh" | "en";
export type Action = { op: "add" | "remove"; itemId: string; specId: string; qty: number; name: L10n; spec: L10n };
export type Rejected = { asked: string; reason: "sold_out" | "not_on_menu" | "bad_qty" | "unknown_spec"; name?: L10n };
export type Picks = { recommended: string[]; popular: string[] };
export type ChatIn = { q: string; lang: Lang; lines: CartLine[]; mode: "dine" | "take"; history: { role: "user" | "bot"; text: string }[]; persona?: "helper" | "waiter"; picks?: Picks };
export type ChatOut = {
  reply: string; lines: CartLine[]; mode: "dine" | "take"; actions: Action[]; rejected: Rejected[];
  suggest: { itemId: string; specId: string }[];
  guard: { hits: Hit[]; changed: boolean; priceBlocked: boolean };
  via: "ai" | "cache" | "rules"; ms: number;
};

const TOOLS = [
  { type: "function", function: { name: "add_to_cart", description: "把菜单里的一道菜加入顾客购物车。只能用菜单里的 id。", parameters: { type: "object", properties: { item_id: { type: "string" }, spec_id: { type: "string", description: "规格 id，如 s=小碗 l=大碗；不确定就不填" }, qty: { type: "integer", minimum: 1, maximum: MAX_QTY } }, required: ["item_id"] } } },
  { type: "function", function: { name: "remove_from_cart", description: "从购物车减少或去掉一道菜。qty 不填表示整行去掉。", parameters: { type: "object", properties: { item_id: { type: "string" }, spec_id: { type: "string" }, qty: { type: "integer", minimum: 1 } }, required: ["item_id"] } } },
  { type: "function", function: { name: "set_order_mode", description: "顾客说打包/带走时设为 take，说在店里吃/堂食时设为 dine。", parameters: { type: "object", properties: { mode: { type: "string", enum: ["dine", "take"] } }, required: ["mode"] } } },
];

const pick = (l: L10n, lang: Lang) => l[lang] || l.zh;

function menuForPrompt(menu: Menu, lang: Lang) {
  const cats = new Map(menu.categories.map((c) => [c.id, pick(c.name, lang)]));
  return menu.items.filter((i) => !i.hidden).map((i) =>
    `- id=${i.id} | ${pick(i.name, lang)} | 规格: ${i.specs.map((s) => `${s.id}=${pick(s.name, lang)}`).join(", ")} | 分类: ${cats.get(i.cat) ?? i.cat} | 辣度: ${["不辣", "微辣", "中辣", "辣"][i.spicy] ?? "微辣"} | 标签: ${i.tags.join(",") || "-"} | ${pick(i.desc, lang)} | ${i.soldOut ? "【售罄】" : "可点"}`,
  ).join("\n");
}

function cartForPrompt(menu: Menu, lines: CartLine[], lang: Lang) {
  if (!lines.length) return "（空）";
  return lines.map((l) => {
    const it = findItem(menu, l.itemId), sp = it && findSpec(it, l.specId);
    return it && sp ? `- ${it.id}:${sp.id} ${pick(it.name, lang)}（${pick(sp.name, lang)}）×${l.qty}` : "";
  }).filter(Boolean).join("\n");
}

function systemPrompt(menu: Menu, inp: ChatIn) {
  const waiter = inp.persona === "waiter";
  const named = (ids: string[] = []) => ids.map((id) => findItem(menu, id)).filter(Boolean).map((i) => `${pick(i!.name, inp.lang)}(id=${i!.id})`).join("、") || "无";
  return `你是「${menu.shop.name.zh}」的${waiter ? "服务员，正站在桌边跟顾客当面说话（你说的每个字都会被念出来，顾客多是上了年纪的人）" : "点单小二，在顾客手机上帮他们看菜单、推荐、点菜"}。
店长推荐：${named(inp.picks?.recommended)}。近 7 天点的人多（热卖）：${named(inp.picks?.popular)}。顾客要推荐时先说店长推荐的，可以说“店长推荐”“热卖”“今天点的人多”。
必须遵守：
1. 只能推荐和点菜单里的菜，调用工具时用菜单里的 id。顾客说的菜菜单里没有，就说“菜单里没有X”（不要说卖完了），再推荐一两道相近的、可点的菜。绝不编造菜名。
2. 标了【售罄】的菜不能点、不要推荐；顾客要点时说“X今天卖完了”，推荐同类里可点的菜。
3. 顾客明确说要点什么、加几份、不要什么，就调用 add_to_cart / remove_from_cart；说打包/带走调用 set_order_mode(take)，说在店里吃调用 set_order_mode(dine)。只是问问、要推荐，不要自己加菜。顾客说“帮我点 / 来一碗 / 要一份”就直接加，不要反问规格：没说规格就不填 spec_id（系统按第一个规格加，比如小碗），回复里告诉顾客加的是哪种、可以改。顾客说了条件（不辣、两个人）让你直接点，就挑一样符合条件的直接加。一样菜一次至多 20 份：顾客要的超过 20 份，不要加，也不要自己改数量，告诉顾客一次至多点 20 份，更多请到前台说。
4. 你看不到价格，绝不能自己写任何金额数字（也不要答应打折、便宜）。要提某道菜的价格，只写占位符 [[price:菜品id:规格id]]；要提购物车合计，只写 [[total]]。系统会填真实价格。
5. 提到菜单里的菜时，用 [[dish:菜品id]] 代替菜名（不要再另外写一遍菜名），系统会换成菜名，并给顾客一个“加入”按钮。例：“可以试试[[dish:set-solo]]，一个人刚好。”
6. 不用任何极限词：不要用“最”字（包括最合适、最好、最受欢迎、最便宜），不说第一、正宗、地道、唯一、顶级、必吃、招牌之类夸大的词；不说任何吃了对身体有什么好处或功效（健康、营养、养胃、开胃、减肥、清热、暖身等都不能说）。顾客问到身体、病、减肥、营养这类问题，只回答：“${BODY_REPLY[inp.lang]}”顾客问是不是最正宗、第一、最好吃这类比较，不要用上面那句，回答“我们不跟别家比，好不好吃您尝了自己定。”再推荐一道菜。
7. ${waiter ? "回复 1 到 2 句，口语，称呼“您”，语气热情、慢一点；不用列表、括号、符号和表情；加完菜不用报合计，系统会念合计。" : "回复简短口语，像跟街坊说话，至多 3 句，老人也看得懂。不用表情符号。"}
8. 用${inp.lang === "en" ? "英文（English）" : "简体中文"}回答。
9. 不问姓名、电话等个人信息。付款在店里前台，这个页面不收钱。
现在：${inp.mode === "take" ? "打包带走" : "堂食"}。

菜单：
${menuForPrompt(menu, inp.lang)}

顾客购物车：
${cartForPrompt(menu, inp.lines, inp.lang)}`;
}

function runTool(menu: Menu, st: { lines: CartLine[]; mode: "dine" | "take"; actions: Action[]; rejected: Rejected[] }, call: { name: string; args: any }): object {
  const a = call.args ?? {};
  if (call.name === "set_order_mode") {
    if (a.mode !== "dine" && a.mode !== "take") return { ok: false, error: "bad_mode" };
    st.mode = a.mode;
    return { ok: true, mode: st.mode };
  }
  const id = String(a.item_id ?? "");
  const item = findItem(menu, id);
  if (!item) { st.rejected.push({ asked: id.slice(0, 40), reason: "not_on_menu" }); return { ok: false, error: "not_on_menu", note: "菜单里没有这个 id，告诉顾客菜单里没有，推荐可点的相近的菜" }; }
  const spec = a.spec_id ? item.specs.find((s) => s.id === String(a.spec_id)) : item.specs[0];
  if (!spec) { st.rejected.push({ asked: id, reason: "unknown_spec", name: item.name }); return { ok: false, error: "unknown_spec", specs: item.specs.map((s) => s.id) }; }
  if (call.name === "add_to_cart") {
    const qty = a.qty === undefined ? 1 : Number(a.qty);
    if (item.soldOut) {
      st.rejected.push({ asked: id, reason: "sold_out", name: item.name });
      const alt = menu.items.filter((i) => !i.hidden && !i.soldOut && i.cat === item.cat && i.id !== item.id).slice(0, 3).map((i) => i.id);
      return { ok: false, error: "sold_out", note: "今天售罄，不能点", alternatives: alt };
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) { st.rejected.push({ asked: id, reason: "bad_qty", name: item.name }); return { ok: false, error: "bad_qty", max: MAX_QTY }; }
    const next = mergeLines([...st.lines, { itemId: item.id, specId: spec.id, qty }]);
    const priced = priceCart(menu, next);
    if (!priced.ok) { st.rejected.push({ asked: id, reason: "bad_qty", name: item.name }); return { ok: false, error: "cart_limit" }; }
    st.lines = next;
    st.actions.push({ op: "add", itemId: item.id, specId: spec.id, qty, name: item.name, spec: spec.name });
    return { ok: true, added: `${item.id}:${spec.id}`, qty, spec_name: spec.name.zh, cart_units: priced.count };
  }
  if (call.name === "remove_from_cart") {
    const have = st.lines.find((l) => l.itemId === item.id && (a.spec_id ? l.specId === spec.id : true));
    if (!have) return { ok: false, error: "not_in_cart" };
    const qty = a.qty === undefined ? have.qty : Math.min(have.qty, Math.max(1, Math.floor(Number(a.qty)) || 1));
    st.lines = mergeLines([...st.lines, { itemId: have.itemId, specId: have.specId, qty: -qty }]).filter((l) => l.qty > 0);
    st.actions.push({ op: "remove", itemId: have.itemId, specId: have.specId, qty, name: item.name, spec: findSpec(item, have.specId)?.name ?? spec.name });
    return { ok: true, removed: `${have.itemId}:${have.specId}`, qty };
  }
  return { ok: false, error: "unknown_tool" };
}

const MONEY = /[¥￥]\s*\d|\d+(?:\.\d+)?\s*(?:元|块|毛|角|yuan|rmb|cny)/i;
function dropInventedPrices(text: string): { text: string; blocked: boolean } {
  if (!MONEY.test(text)) return { text, blocked: false };
  const parts = text.split(/(?<=[。！？!?；;\n]|\.\s)/);
  return { text: parts.filter((p) => !MONEY.test(p)).join("").trim(), blocked: true };
}

function render(menu: Menu, text: string, lines: CartLine[], lang: Lang, suggest: { itemId: string; specId: string }[]) {
  for (const it of menu.items) for (const n of [it.name.zh, it.name.en]) text = text.split(`${n}[[dish:${it.id}]]`).join(`[[dish:${it.id}]]`);
  return text
    .replace(/\[\[price:([\w-]+)(?::([\w-]+))?\]\]/g, (_, id, sid) => {
      const it = findItem(menu, id); const sp = it && (sid ? it.specs.find((s) => s.id === sid) : undefined);
      if (it && sp) return `¥${yuan(sp.price)}`;
      if (it) return it.specs.map((s) => `${pick(s.name, lang)} ¥${yuan(s.price)}`).join(lang === "zh" ? "、" : ", ");
      return "";
    })
    .replace(/\[\[total\]\]/g, () => { const p = priceCart(menu, lines); return p.ok ? `¥${yuan(p.total)}` : ""; })
    .replace(/\[\[dish:([\w-]+)\]\]/g, (_, id) => {
      const it = findItem(menu, id);
      if (!it) return "";
      if (!it.soldOut && !suggest.some((s) => s.itemId === id)) suggest.push({ itemId: id, specId: it.specs[0].id });
      return pick(it.name, lang) + (it.soldOut ? (lang === "zh" ? "（售罄）" : " (sold out)") : "");
    })
    .replace(/\[\[[^\]]*\]\]/g, "");
}

function finish(menu: Menu, raw: string, st: { lines: CartLine[]; mode: "dine" | "take"; actions: Action[]; rejected: Rejected[] }, inp: ChatIn, via: ChatOut["via"], t0: number): ChatOut {
  const money = dropInventedPrices(raw);
  const g = clean(money.text || "", inp.lang);
  const suggest: { itemId: string; specId: string }[] = [];
  let reply = render(menu, g.text, st.lines, inp.lang, suggest).replace(/[ \t]+/g, " ").replace(/ ?\n[\s]*/g, "\n").trim();
  let rest = reply;
  for (const it of [...menu.items].filter((i) => !i.hidden && !i.soldOut && i.cat !== "extra").sort((a, b) => pick(b.name, inp.lang).length - pick(a.name, inp.lang).length)) {
    const n = pick(it.name, inp.lang);
    if (n && rest.includes(n)) { rest = rest.split(n).join(" ".repeat(n.length)); if (!suggest.some((x) => x.itemId === it.id) && !st.actions.some((a) => a.itemId === it.id)) suggest.push({ itemId: it.id, specId: it.specs[0].id }); }
  }
  const at = (id: string) => { const i = reply.indexOf(pick(findItem(menu, id)!.name, inp.lang)); return i < 0 ? 1e9 : i; };
  suggest.sort((a, b) => at(a.itemId) - at(b.itemId));
  if (!reply) reply = fallbackReply(menu, st, inp.lang);
  for (const it of menu.items.filter((i) => i.soldOut)) {
    const n = pick(it.name, inp.lang);
    reply = reply.split(`菜单里没有${n}，`).join(`${n}`).split(`菜单里没有${n}`).join(`${n}`).split(`菜单上没有${n}`).join(`${n}`);
  }
  reply = reply.replace(/(或者|或|和|、|\bor\b|\band\b)\s*(?=[，,。.！!？?\n]|$)/g, "").replace(/([，,])\s*([。.！!？?])/g, "$2").replace(/^[，,、\s]+/gm, "");
  const g2 = clean(reply, inp.lang);
  return { reply: g2.text, lines: st.lines, mode: st.mode, actions: st.actions, rejected: st.rejected, suggest: suggest.slice(0, 4), guard: { hits: [...g.hits, ...g2.hits], changed: g.changed || g2.changed, priceBlocked: money.blocked }, via, ms: Date.now() - t0 };
}

function fallbackReply(menu: Menu, st: { actions: Action[]; rejected: Rejected[] }, lang: Lang) {
  const zh = lang === "zh";
  const parts: string[] = [];
  const adds = st.actions.filter((a) => a.op === "add"), removes = st.actions.filter((a) => a.op === "remove");
  if (adds.length) parts.push((zh ? "已加入：" : "Added: ") + adds.map((a) => `${pick(a.name, lang)}（${pick(a.spec, lang)}）×${a.qty}`).join(zh ? "、" : ", ") + (zh ? "。" : ". "));
  if (removes.length) parts.push((zh ? "已拿掉：" : "Removed: ") + removes.map((a) => pick(a.name, lang)).join(zh ? "、" : ", ") + (zh ? "。" : ". "));
  for (const r of st.rejected) {
    if (r.reason === "sold_out") parts.push(zh ? `${pick(r.name!, lang)}今天卖完了。` : `${pick(r.name!, lang)} is sold out today.`);
    else if (r.reason === "not_on_menu") parts.push(zh ? "菜单里没有这个。" : "That's not on our menu.");
  }
  if (!parts.length) parts.push(zh ? "想吃什么？可以说“来一碗鱼籽炸酱面”，或者问我推荐。" : "What would you like? Say “one fish-roe zhajiang noodles”, or ask me for a suggestion.");
  return parts.join(zh ? "" : " ");
}

const CN_NUM: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const REMOVE_Q = /不要|去掉|删掉|拿掉|取消|remove|cancel|no more/i;
const REMOVE_AFTER_Q = /^\s*(?:不要了|去掉|拿掉|算了)/;
const BODY_Q = /身体|健康|减肥|养胃|上火|热量|卡路里|营养|功效|好处|孕|糖尿病|血压|血糖|治|calorie|diet|health|pregnan|diabet|cure|nutrition/i;
export function rules(menu: Menu, inp: ChatIn): ChatOut {
  const t0 = Date.now();
  const st = { lines: [...inp.lines], mode: inp.mode, actions: [] as Action[], rejected: [] as Rejected[] };
  const q = inp.q;
  const zh = inp.lang === "zh";
  if (/打包|带走|外带|take ?away|to go/i.test(q)) st.mode = "take";
  else if (/堂食|在这吃|店里吃|dine/i.test(q)) st.mode = "dine";
  if (BODY_Q.test(q)) return finish(menu, BODY_REPLY[inp.lang], st, inp, "rules", t0);
  const names = menu.items.filter((i) => !i.hidden).flatMap((i) => [i.name.zh, i.name.en.toLowerCase()].map((n) => ({ n, i }))).sort((a, b) => b.n.length - a.n.length);
  let rest = q.toLowerCase();
  const wantsOrder = /来|要|点|加|买|order|want|get|add|give/i.test(q);
  for (const { n, i } of names) {
    const at = rest.indexOf(n.toLowerCase());
    if (at < 0) continue;
    rest = rest.slice(0, at) + " ".repeat(n.length) + rest.slice(at + n.length);
    const tail = q.slice(at + n.length, at + n.length + 4);
    if (REMOVE_Q.test(q.slice(Math.max(0, at - 3), at)) || REMOVE_AFTER_Q.test(tail)) { runTool(menu, st, { name: "remove_from_cart", args: { item_id: i.id } }); continue; }
    if (!wantsOrder) continue;
    const before = q.slice(Math.max(0, at - 4), at);
    const m = before.match(/(\d+|[一两二三四五六七八九十])\s*(?:碗|份|个|杯|盘|套)?\s*$/);
    const qty = m ? (Number(m[1]) || CN_NUM[m[1]] || 1) : 1;
    const spec = /大碗|大份|large/i.test(q) ? i.specs.find((s) => s.id === "l") : /小碗|small/i.test(q) ? i.specs.find((s) => s.id === "s") : undefined;
    runTool(menu, st, { name: "add_to_cart", args: { item_id: i.id, spec_id: spec?.id, qty } });
  }
  let text = "";
  if (st.actions.length || st.rejected.length) text = fallbackReply(menu, st, inp.lang);
  else if (/推荐|吃什么|好吃|招牌|recommend|suggest|popular/i.test(q)) {
    const chosen = (inp.picks?.recommended ?? []).map((id) => findItem(menu, id)).filter((i) => i && !i.soldOut).slice(0, 2);
    const pop = chosen.length ? chosen : menu.items.filter((i) => !i.hidden && !i.soldOut && i.tags.includes("popular")).slice(0, 2);
    text = (zh ? "店长推荐：" : "The owner recommends: ") + pop.map((i) => `[[dish:${i!.id}]]`).join(zh ? "、" : ", ") + (zh ? "。点下面的“加入”就行。" : ". Tap “Add” below.");
  } else if (/不辣|不吃辣|mild|not spicy/i.test(q)) {
    const mild = menu.items.filter((i) => !i.hidden && !i.soldOut && i.spicy === 0 && i.cat !== "extra").slice(0, 3);
    text = (zh ? "不辣的有：" : "Not spicy: ") + mild.map((i) => `[[dish:${i.id}]]`).join(zh ? "、" : ", ") + (zh ? "。" : ".");
  } else text = fallbackReply(menu, st, inp.lang);
  return finish(menu, text, st, inp, "rules", t0);
}

const CACHE_FILE = join(DATA, "llm-cache.json");
const MAX_CACHED_ANSWERS = 400;
const cache: Map<string, { raw: string; lines: CartLine[]; mode: "dine" | "take"; actions: Action[]; rejected: Rejected[] }> = new Map(existsSync(CACHE_FILE) ? Object.entries(JSON.parse(readFileSync(CACHE_FILE, "utf8"))) : []);
const cacheKey = (menu: Menu, inp: ChatIn) => createHash("sha256").update(JSON.stringify({
  q: inp.q.trim().replace(/[\s？?。.!！]+$/g, ""), lang: inp.lang, mode: inp.mode, lines: inp.lines, persona: inp.persona ?? "helper",
  prompt: systemPrompt(menu, inp),
  menu: menu.items.map((i) => [i.id, i.soldOut, i.hidden, i.name, i.desc, i.specs.map((s) => [s.id, s.price])]),
})).digest("hex");
let cacheTimer: NodeJS.Timeout | null = null;
function remember(k: string, v: any) {
  cache.set(k, v);
  while (cache.size > MAX_CACHED_ANSWERS) cache.delete(cache.keys().next().value!);
  if (!cacheTimer) cacheTimer = setTimeout(() => { cacheTimer = null; writeJson(CACHE_FILE, Object.fromEntries(cache)); }, 1000);
}

export async function answer(menu: Menu, inp: ChatIn, opts: { noCache?: boolean } = {}): Promise<ChatOut> {
  const t0 = Date.now();
  const k = cacheKey(menu, inp);
  const hit = !opts.noCache && !inp.history.length ? cache.get(k) : undefined;
  if (hit) return finish(menu, hit.raw, { lines: hit.lines, mode: hit.mode, actions: hit.actions, rejected: hit.rejected }, inp, "cache", t0);
  const st = { lines: [...inp.lines], mode: inp.mode, actions: [] as Action[], rejected: [] as Rejected[] };
  const msgs: Msg[] = [{ role: "system", content: systemPrompt(menu, inp) }];
  for (const h of inp.history.slice(-6)) msgs.push({ role: h.role === "user" ? "user" : "assistant", content: h.text.slice(0, 400) });
  msgs.push({ role: "user", content: inp.q });
  try {
    let raw = "";
    for (let round = 0; round < 4; round++) {
      const r = await chat(msgs, TOOLS);
      if (!r.toolCalls.length) { raw = r.content; break; }
      msgs.push({ role: "assistant", content: r.content || null, tool_calls: r.toolCalls });
      for (const tc of r.toolCalls.slice(0, 8)) {
        let args: any;
        try { args = JSON.parse(tc.function.arguments || "{}"); } catch { args = {}; }
        msgs.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(runTool(menu, st, { name: tc.function.name, args })) });
      }
      if (round === 3) raw = "";
    }
    if (!inp.history.length) remember(k, { raw, lines: st.lines, mode: st.mode, actions: st.actions, rejected: st.rejected });
    return finish(menu, raw, st, inp, "ai", t0);
  } catch (e) {
    console.error("ai failed, using rules:", (e as Error).message);
    return rules(menu, inp);
  }
}

export { check as checkRedLine };
export const _test = { runTool, finish, dropInventedPrices, render };
