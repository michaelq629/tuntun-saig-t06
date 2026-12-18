// The interview: 10 questions, asked one at a time. Fixed so the check-up always fits in 20 minutes.
export type Lang = "en" | "zh";
// nudge: asked once if the answer is too thin to build on; it is the same question, not an extra one
export type Question = { id: string; en: string; zh: string; chipsEn?: string[]; chipsZh?: string[]; nudgeEn?: string; nudgeZh?: string };

export const QUESTIONS: Question[] = [
  {
    id: "business",
    en: "What's the company called, and what does it do?",
    zh: "公司叫什么名字？主要做什么业务？",
    nudgeEn: "Could you add a little more? For example: \"Acme Parts, we machine car parts for three car makers.\"",
    nudgeZh: "能再具体一点吗？比如：“某某零件厂，给三家车厂做机加工零件。”",
  },
  {
    id: "team",
    en: "How many people work there, and roughly how are they split (sales, service, operations, office)?",
    zh: "公司有多少人？大致怎么分工（销售、客服、生产运营、行政财务）？",
    chipsEn: ["Under 10", "10–50", "50–200", "200+"],
    chipsZh: ["10人以下", "10–50人", "50–200人", "200人以上"],
  },
  {
    id: "customers",
    en: "Who are your customers, and how do they reach you (phone, WeChat, website, stores, platforms)?",
    zh: "客户是谁？他们一般通过什么渠道找你们（电话、微信、官网、门店、电商平台）？",
  },
  {
    id: "timesink",
    en: "Which repetitive work eats the most staff time each week?",
    zh: "每周最占员工时间的重复性工作是什么？",
    chipsEn: ["Answering the same customer questions", "Data entry and reports", "Quotes and orders", "Writing content"],
    chipsZh: ["回答重复的客户问题", "录数据、做报表", "报价和下单", "写文案和内容"],
    nudgeEn: "Could you name one concrete task? For example: \"Customer service answers 'where is my order' all day.\"",
    nudgeZh: "能举一件具体的事吗？比如：“客服整天回答‘我的货到哪了’。”",
  },
  {
    id: "volume",
    en: "How often does that happen, and how long does each one take? A rough number is fine.",
    zh: "这类工作大概多久一次、每次花多长时间？给个大概数字就行。",
    nudgeEn: "A rough guess is fine, for example \"about 50 a day, 5 minutes each\".",
    nudgeZh: "估个数就行，比如“每天50个左右，每个5分钟”。",
  },
  {
    id: "tools",
    en: "What software do you use today, and where does your data live (ERP, CRM, Excel, WeCom, DingTalk, Feishu, paper)?",
    zh: "现在用哪些软件？数据都存在哪里（ERP、CRM、Excel、企业微信、钉钉、飞书、纸质）？",
    nudgeEn: "Even \"Excel and WeChat\" helps. Where do orders, customers and documents live?",
    nudgeZh: "哪怕只是“Excel加微信”也有用。订单、客户和文件都存在哪里？",
  },
  {
    id: "tried",
    en: "Have you tried any AI tools yet? What worked and what didn't?",
    zh: "用过哪些AI工具吗？哪些好用，哪些不好用？",
    chipsEn: ["Not yet", "Staff use ChatGPT-style chat on their own", "We tried a tool and dropped it"],
    chipsZh: ["还没有", "员工自己用豆包、DeepSeek之类聊天", "试过某个工具，后来没用了"],
  },
  {
    id: "limits",
    en: "Is there data that must not leave the company, or rules you must follow (customer privacy, finance, industry rules)?",
    zh: "有没有不能出公司的数据，或必须遵守的规定（客户隐私、财务、行业监管）？",
    chipsEn: ["Nothing special", "Customer data must stay in-house", "We're in a regulated industry"],
    chipsZh: ["没什么特别的", "客户数据不能外传", "我们是受监管行业"],
  },
  {
    id: "budget",
    en: "What budget do you have in mind for a first AI project, and when would you want it running?",
    zh: "第一个AI项目大概预算多少？希望什么时候用上？",
    chipsEn: ["Under ¥30k", "¥30k–100k", "¥100k–300k", "Not sure yet"],
    chipsZh: ["3万以下", "3–10万", "10–30万", "还没想好"],
  },
  {
    id: "people",
    en: "Who would look after it day to day? Do you have anyone technical in-house?",
    zh: "日常谁来管这个系统？公司里有懂技术的人吗？",
    chipsEn: ["No tech staff", "One IT person", "A small dev team"],
    chipsZh: ["没有技术人员", "有一个IT", "有开发团队"],
  },
];

export type Answers = Record<string, string>;

// too thin to build on: empty, "不知道", "trade", "n/a" and the like
export function thin(answer: string): boolean {
  const a = answer.trim();
  if (!a) return false; // skipping is allowed, so a skip is never nudged
  if (/^(不知道|不清楚|没有|无|都有|不确定|随便|n\/?a|none|no idea|not sure|dunno|idk|nothing)[。.!！]*$/i.test(a)) return true;
  const cjk = (a.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const words = a.split(/\s+/).filter(Boolean).length;
  return cjk ? cjk < 5 : words < 3;
}
