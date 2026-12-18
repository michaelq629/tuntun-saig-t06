// Three invented companies for the sample reports (the order says to make them up). Any match with a real company is accidental.
import type { Answers, Lang } from "../questions.ts";

export type Sample = { slug: string; lang: Lang; answers: Answers };

export const SAMPLES: Sample[] = [
  {
    slug: "chuguang-parts",
    lang: "zh",
    answers: {
      business: "楚光精密零件有限公司，在武汉经开区，给汽车厂和一级供应商做机加工零件（支架、轴类、壳体），来图来样加工。",
      team: "大约120人，车间90人，销售和报价4个人，质检8个人，采购计划5个人，财务行政十来个人。",
      customers: "客户是汽车主机厂和一级供应商，大概40家活跃客户。询价基本是邮件发图纸（PDF和STEP）加一个Excel需求表，催货和改单多在微信群里。",
      timesink: "报价。每个询价要看图纸、算材料、算工时、问外协价格，再填我们自己的报价模板。",
      volume: "每周大约30个询价，一个询价平均2小时，复杂的半天。报价慢了客户就找别人了。",
      tools: "金蝶云星空做ERP（物料、库存、订单），报价用Excel模板，历史报价都在共享盘的文件夹里，图纸也在共享盘。沟通用企业微信和邮件。",
      tried: "销售自己用过DeepSeek写邮件，挺好用。没有正式用过AI系统。",
      limits: "客户图纸是保密的，签过保密协议，不能传到外网的公共AI上。",
      budget: "10到30万，希望明年二季度前能用起来。",
      people: "有一个IT，管网络和金蝶，不会写程序。",
    },
  },
  {
    slug: "qinghe-crossborder",
    lang: "en",
    answers: {
      business: "Qinghe Home Goods, a cross-border e-commerce seller in Wuhan. We sell kitchen storage and small home organisers on Amazon US, Amazon EU and our own Shopify store.",
      team: "35 people: 6 in customer service, 8 running listings and ads, 5 in product sourcing, 10 in the warehouse, 6 in finance and admin.",
      customers: "Consumers in the US, Germany, France and Spain. They write to us through Amazon buyer messages, Shopify chat and email, in English, German, French and Spanish.",
      timesink: "Answering the same buyer questions (where is my order, sizes, returns) and writing product listings in four languages.",
      volume: "About 200 buyer messages a day, most take 3 to 5 minutes. We launch around 40 new products a month, and each listing takes half a day across the four languages.",
      tools: "Amazon Seller Central, Shopify, Feishu for internal chat and docs, a shared Excel product sheet with specs, and 店小秘 for order management.",
      tried: "Staff use ChatGPT-style chat on their own to translate. Quality varies a lot between people.",
      limits: "Nothing special, but we must follow Amazon's rules on messaging buyers.",
      budget: "¥30k–100k, ideally running before the Christmas returns peak next year.",
      people: "No tech staff. One operations lead is good with spreadsheets.",
    },
  },
  {
    slug: "mingxin-accounting",
    lang: "zh",
    answers: {
      business: "明信财税，武汉的一家代理记账公司，给小微企业做记账报税、工商年报、社保代缴。",
      team: "18个人，12个会计，3个客服兼外勤，老板、主管和行政3个人。",
      customers: "大约300家小微企业客户，大多是餐饮、零售和小贸易公司老板。都是加微信，每家一个微信群，有问题就在群里问。",
      timesink: "每月月初催客户交票据、整理发票和银行流水；还有客户在微信群里反复问一样的问题，比如“这个月要交多少税”“发票怎么开”。",
      volume: "月初那10天最忙，每个会计每天要回几十条微信，一个会计管25家左右。整理票据每家每月大概1到2小时。",
      tools: "金蝶精斗云记账，电子税务局报税，Excel台账记客户进度，微信沟通，纸质票据也不少。",
      tried: "还没有。",
      limits: "客户的财务数据和税务信息不能外传，要保密。",
      budget: "3万以下，想先小范围试一下。",
      people: "没有技术人员。",
    },
  },
];
