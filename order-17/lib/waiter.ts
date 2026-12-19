import type { Menu, L10n } from "./types.ts";
import { findItem, findSpec, priceCart, yuan, type CartLine, type Priced } from "./pricing.ts";
import { clean } from "./guard.ts";
import type { Action, ChatIn, ChatOut, Lang, Picks, Rejected } from "./agent.ts";

export type Stage = "order" | "mode" | "confirm";
export type Mode = "dine" | "take";
export type WaiterIn = { q: string; lang: Lang; lines: CartLine[]; mode: Mode; modeSet: boolean; stage: Stage; expectedTotal: number | null; table: number; history: ChatIn["history"] };
export type WaiterOut = {
  say: string; lines: CartLine[]; mode: Mode; modeSet: boolean; stage: Stage; place: boolean;
  actions: Action[]; rejected: Rejected[]; suggest: { itemId: string; specId: string }[];
  quote: Priced; expectedTotal: number | null; intent: Intent; via: ChatOut["via"] | "script";
};
type Intent = "yes" | "no" | "done" | "readback" | "recommend" | "mode" | "ask";

const YES = /^(?:对|对的|是|是的|好|好的|行|可以|没错|没问题|嗯+|确定|确认|下单吧?|就这样|yes|yeah|yep|ok|okay|sure|correct|confirm|right|place it)(?:[，,。.！!\s]|$)/i;
const NO = /^(?:不对|不是|不行|不要|等一下|等等|错了|改一下|还要|no|nope|wait|not yet|change)/i;
const DONE = /就这些|就这样吧|点好了|好了[，,。]?下单|下单|结账|买单|没有了|不要别的|that'?s all|that is all|place (?:the |my )?order|check ?out|i'?m done|nothing else/i;
const READBACK = /我点了(?:什么|哪些)|点了啥|念一下|读一下|一共多少|总共多少|多少钱一共|合计多少|what did i order|read (?:it|my order) back|how much (?:in total|altogether)|what'?s the total/i;
const RECOMMEND = /推荐|有什么好吃|吃什么好|吃点什么|招牌|热卖|卖得好|点的人多|recommend|suggest|popular|what'?s good/i;
const TAKE = /打包|带走|外带|拿走|take ?away|to go/i;
const DINE = /在这吃|在这里吃|在店里|店里吃|堂食|坐着吃|这儿吃|eat(?:ing)? (?:here|in)|dine/i;
const HAS_DISH_WORD = /碗|份|个|杯|来|要|加|一人|双人|面|套餐|蛋|汤|酒|奶|烧卖|藕|黄瓜|bowl|noodle|set|egg|soup/i;

export function intentOf(q: string, stage: Stage): Intent {
  const text = q.trim();
  if (stage === "confirm" && YES.test(text) && !NO.test(text)) return "yes";
  if (stage === "confirm" && NO.test(text)) return "no";
  if (stage === "mode" && (TAKE.test(text) || DINE.test(text))) return "mode";
  if (READBACK.test(text)) return "readback";
  if (DONE.test(text) && !HAS_DISH_WORD.test(text.replace(DONE, ""))) return "done";
  if (RECOMMEND.test(text) && !/来|加|要一|帮我点|order|add/i.test(text)) return "recommend";
  if ((TAKE.test(text) || DINE.test(text)) && text.length <= 8) return "mode";
  return "ask";
}

const pick = (l: L10n, lang: Lang) => l[lang] || l.zh;
export const spokenMoney = (fen: number, lang: Lang) => (lang === "zh" ? `${yuan(fen)}元` : `${yuan(fen)} yuan`);
export const speakable = (text: string, lang: Lang) => text.replace(/¥\s?(\d+(?:\.\d+)?)/g, (_, n) => (lang === "zh" ? `${n}元` : `${n} yuan`)).replace(/[*#_`>~]/g, "");

export function cartPhrase(menu: Menu, lines: CartLine[], lang: Lang): string {
  return lines.map((l) => {
    const it = findItem(menu, l.itemId), sp = it && findSpec(it, l.specId);
    if (!it || !sp) return "";
    const size = it.specs.length > 1 ? pick(sp.name, lang) : "";
    return lang === "zh" ? `${pick(it.name, lang)}${size}${l.qty}份` : `${l.qty} × ${pick(it.name, lang)}${size ? ` (${size})` : ""}`;
  }).filter(Boolean).join(lang === "zh" ? "、" : ", ");
}

const modePhrase = (mode: Mode, table: number, lang: Lang) =>
  lang === "zh" ? (mode === "take" ? "打包带走" : table > 0 ? `在店里吃，${table}号桌` : "在店里吃") : mode === "take" ? "takeaway" : table > 0 ? `eating here at table ${table}` : "eating here";

export function readBack(menu: Menu, lines: CartLine[], mode: Mode, table: number, lang: Lang): { say: string; total: number } | null {
  const quote = priceCart(menu, lines);
  if (!quote.ok || !quote.count) return null;
  const items = cartPhrase(menu, lines, lang);
  const say = lang === "zh"
    ? `您点了：${items}。一共${spokenMoney(quote.total, lang)}，${modePhrase(mode, table, lang)}。对吗？说“对”我就帮您下单。`
    : `You have: ${items}. That's ${spokenMoney(quote.total, lang)} in total, ${modePhrase(mode, table, lang)}. Is that right? Say "yes" and I'll place the order.`;
  return { say, total: quote.total };
}

export function recommendSay(menu: Menu, picks: Picks, lang: Lang): { say: string; suggest: { itemId: string; specId: string }[] } {
  const names = (ids: string[]) => ids.map((id) => findItem(menu, id)).filter((i) => i && !i.soldOut).map((i) => i!);
  const rec = names(picks.recommended).slice(0, 2);
  const hot = names(picks.popular).filter((i) => !rec.includes(i)).slice(0, 1);
  const join = (xs: { name: L10n }[]) => xs.map((i) => pick(i.name, lang)).join(lang === "zh" ? "和" : " and ");
  const parts: string[] = [];
  if (rec.length) parts.push(lang === "zh" ? `店长推荐${join(rec)}。` : `The owner recommends the ${join(rec)}.`);
  if (hot.length) parts.push(lang === "zh" ? `今天点的人多的是${join(hot)}。` : `Lots of people are ordering the ${join(hot)} today.`);
  parts.push(lang === "zh" ? "想要哪个，跟我说“来一份”就行。" : `Just say "one of those, please".`);
  return { say: parts.join(lang === "zh" ? "" : " "), suggest: [...rec, ...hot].map((i) => ({ itemId: i.id, specId: i.specs[0].id })) };
}

export const LINES = {
  hello: (menu: Menu, picks: Picks, lang: Lang) => {
    const first = picks.recommended.map((id) => findItem(menu, id)).find((i) => i && !i.soldOut);
    return lang === "zh"
      ? `欢迎光临！我是这里的服务员。想吃什么直接跟我说，${first ? `今天店长推荐${pick(first.name, lang)}。` : "也可以问我推荐。"}`
      : `Welcome! I'm your waiter. Just tell me what you'd like${first ? ` — today the owner recommends the ${pick(first.name, lang)}.` : ", or ask me for a suggestion."}`;
  },
  askMode: { zh: "好的。您是在店里吃，还是打包带走？", en: "Sure. Are you eating here, or is it takeaway?" },
  emptyCart: { zh: "您还没点菜呢。想吃什么跟我说，或者问我推荐什么。", en: "You haven't ordered anything yet. Tell me what you'd like, or ask for a suggestion." },
  changeIt: { zh: "好的，您还要加什么、或者改什么，直接跟我说。", en: "Sure — tell me what to add or change." },
  priceMoved: { zh: "价格刚刚更新过，我再跟您核对一遍。", en: "The prices were just updated, so let me check again." },
  addedTotal: (count: number, total: number, lang: Lang) => (lang === "zh" ? `现在一共${count}份，${spokenMoney(total, lang)}。还要别的吗？点好了就说“就这些”。` : `That's ${count} item${count > 1 ? "s" : ""} so far, ${spokenMoney(total, lang)}. Anything else? Say "that's all" when you're done.`),
};

export async function waiterTurn(menu: Menu, inp: WaiterIn, picks: Picks, askAgent: (c: ChatIn) => Promise<ChatOut>): Promise<WaiterOut> {
  const lang = inp.lang;
  const intent = intentOf(inp.q, inp.stage);
  const base = { lines: inp.lines, mode: inp.mode, modeSet: inp.modeSet, actions: [] as Action[], rejected: [] as Rejected[], suggest: [] as WaiterOut["suggest"], place: false, intent, expectedTotal: null as number | null };
  const out = (say: string, stage: Stage, extra: Partial<WaiterOut> = {}): WaiterOut => {
    const lines = extra.lines ?? base.lines;
    const cleaned = clean(speakable(say, lang), lang).text;
    return { ...base, ...extra, say: cleaned, stage, lines, quote: priceCart(menu, lines), via: extra.via ?? "script" };
  };
  const confirmTurn = (mode: Mode, lead = "") => {
    const rb = readBack(menu, inp.lines, mode, inp.table, lang);
    if (!rb) return out(LINES.emptyCart[lang], "order", { mode, modeSet: true });
    return out(lead + rb.say, "confirm", { mode, modeSet: true, expectedTotal: rb.total });
  };

  if (intent === "yes") {
    const quote = priceCart(menu, inp.lines);
    if (!quote.ok || !quote.count) return out(LINES.emptyCart[lang], "order");
    if (inp.expectedTotal !== quote.total) return confirmTurn(inp.mode, LINES.priceMoved[lang]);
    return out("", "order", { place: true, expectedTotal: quote.total });
  }
  if (intent === "no") return out(LINES.changeIt[lang], "order");
  if (intent === "mode") {
    const mode: Mode = TAKE.test(inp.q) ? "take" : "dine";
    if (inp.stage === "mode" || inp.stage === "confirm") return confirmTurn(mode);
    return out(lang === "zh" ? (mode === "take" ? "好的，给您打包。想吃什么？" : "好的，在店里吃。想吃什么？") : mode === "take" ? "Takeaway it is. What would you like?" : "Eating here it is. What would you like?", "order", { mode, modeSet: true });
  }
  if (intent === "done") {
    if (!priceCart(menu, inp.lines).ok || !inp.lines.length) return out(LINES.emptyCart[lang], "order");
    const saidMode: Mode | null = TAKE.test(inp.q) ? "take" : DINE.test(inp.q) ? "dine" : null;
    if (saidMode) return confirmTurn(saidMode);
    if (!inp.modeSet) return out(LINES.askMode[lang], "mode");
    return confirmTurn(inp.mode);
  }
  if (intent === "readback") {
    const rb = readBack(menu, inp.lines, inp.mode, inp.table, lang);
    if (!rb) return out(LINES.emptyCart[lang], "order");
    return out(rb.say, "confirm", { modeSet: true, expectedTotal: rb.total });
  }
  if (intent === "recommend") {
    const r = recommendSay(menu, picks, lang);
    return out(r.say, "order", { suggest: r.suggest });
  }

  const ai = await askAgent({ q: inp.q, lang, lines: inp.lines, mode: inp.mode, history: inp.history, persona: "waiter", picks });
  const added = ai.actions.some((a) => a.op === "add" || a.op === "remove");
  const quote = priceCart(menu, ai.lines);
  let say = ai.reply;
  if (added && quote.ok && quote.count) {
    const withoutQuestion = say.replace(/[^。.!！?？]*(?:还要|别的|再来|anything else|something else)[^。.!！?？]*[?？]\s*$/i, "").trim();
    const ended = withoutQuestion && !/[。.!！?？]$/.test(withoutQuestion) ? `${withoutQuestion}${lang === "zh" ? "。" : ". "}` : withoutQuestion;
    say = `${ended}${lang === "zh" ? "" : " "}${LINES.addedTotal(quote.count, quote.total, lang)}`.trim();
  }
  const modeChanged = ai.mode !== inp.mode;
  return out(say, "order", { lines: ai.lines, mode: ai.mode, modeSet: inp.modeSet || modeChanged || TAKE.test(inp.q) || DINE.test(inp.q), actions: ai.actions, rejected: ai.rejected, suggest: ai.suggest, via: ai.via });
}
