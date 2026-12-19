import { writeFileSync } from "node:fs";
import { askJson, SMART } from "../lib/llm.mjs";

const system = `你是数据标注员，为一家虚构的外卖小店“陶仙居鱼籽炸酱面”写模拟的外卖平台顾客评价，用于测试评价分类软件。
菜单：招牌鱼籽炸酱面、双倍鱼籽炸酱面、老北京炸酱面、鱼籽拌饭、凉拌黄瓜、卤蛋、酸梅汤、儿童面。
标签规则：差评 = 顾客明显不满或需要店家补救（严重投诉、食品安全、没法吃、再也不点）；中评 = 褒贬参半或不冷不热（还行、一般、好吃但有实在的毛病）；好评 = 整体满意（小建议不影响满意）。星级和文字矛盾时以文字为准。
只输出 JSON：{"reviews":[{"stars":1-5,"text":"...","label":"好评|中评|差评","tags":["..."]}]}`;

const asks = [
  ["好评", "写 20 条好评。要真实多样：长短不一，有口语、错别字、方言（东北话/四川话/粤语用字）、网络用语、纯表情、夸骑手的、夸包装的、带一点小建议但整体满意的、反话式夸奖（如“气死了怎么这么好吃”）、星级给低了但文字是夸的（2 条）。"],
  ["中评", "写 20 条中评。要真实多样：只有两三个字的（如“一般”“凑合”）、纯表情、好吃但送太慢、味道可以但贵、夸一样骂一样、星级给五星但文字很平淡、给一星但文字只是轻微抱怨的、外卖平台常见的敷衍评价。"],
  ["差评", "写 20 条差评。要真实多样：阴阳怪气的反话（如“真是谢谢您嘞”）、带表情的讽刺、食品安全（异物、拉肚子）、少送漏送、骑手送错送晚导致没法吃、包装洒漏、涨价缩量、态度差、星级给四五星但文字是严重投诉的（2 条）、只有两三个字的、纯表情、文字里留了自己电话或住址的（2 条，用明显虚构的号码和小区名）。"],
];

const out = [];
for (const [label, ask] of asks) {
  const { data } = await askJson({ system, user: ask, model: SMART, temperature: 0.9, timeoutMs: 120000 });
  for (const r of data.reviews) out.push({ ...r, label: r.label ?? label, intended: label });
}
const reviews = out.map((r, i) => ({ id: "g" + String(i + 1).padStart(2, "0"), platform: i % 3 ? "美团外卖" : "饿了么", stars: r.stars, nick: "匿名用户", text: r.text, label: r.label, intended: r.intended, tags: r.tags ?? [] }));
writeFileSync(new URL("../data/reviews-heldout.raw.json", import.meta.url), JSON.stringify({ reviews }, null, 1));
console.log(reviews.length, "written");
