import { generateShop } from "../lib/generate.ts";
import { answer } from "../lib/agent.ts";
const s = ["我叫阿梅，在黎黄陂路市集17号摊位卖自己手工缝的牛皮小物，我家皮具是整条街最好的。", "卡包38块，钥匙扣25块，零钱包45块，都可以现场免费刻名字缩写。", "每周五到周日下午两点到晚上九点出摊，微信支付宝都行，下雨天不出摊。"];
const g: any = await generateShop(s);
console.log(JSON.stringify(g, null, 1));
const shop = { ...g, id: "x", extraFacts: [], createdAt: "", liveMs: null };
for (const q of ["卡包多少钱？", "Can you engrave my initials?", "Do you ship to Shanghai?", "你们周一开吗？", "What is your best product?"]) console.log(q, "→", JSON.stringify(await answer(shop, q)));
