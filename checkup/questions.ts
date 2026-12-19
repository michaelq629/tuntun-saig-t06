export type Question = { id: string; text: string; chips?: string[] };

export const QUESTIONS: Question[] = [
  {
    id: "business",
    text: "您的公司叫什么，主要做什么业务？",
  },
  {
    id: "team",
    text: "公司有多少人，大概怎么分工？平时每周上几天班、每天几点到几点，有没有倒班？",
    chips: ["10人以下", "10到50人", "50到200人", "200人以上"],
  },
  {
    id: "customers",
    text: "您的客户主要是谁？他们一般怎么联系您，打电话、加微信、上官网、到门店，还是在电商平台？",
  },
  {
    id: "timesink",
    text: "每周哪件重复工作占员工的时间多？",
    chips: ["回答客户的重复问题", "录数据、做报表", "报价和下单", "写文案、发内容"],
  },
  {
    id: "volume",
    text: "这件事大概多久做一次，每次要花多长时间？说个大概就行。",
  },
  {
    id: "tools",
    text: "现在用哪些软件？数据都放在哪里，比如ERP、CRM、Excel、企业微信、钉钉、飞书，还是纸质单据？",
  },
  {
    id: "tried",
    text: "公司用过AI工具吗？哪些好用，哪些不好用？",
    chips: ["还没用过", "员工自己用豆包、DeepSeek这类聊天工具", "试过某个工具，后来没再用"],
  },
  {
    id: "limits",
    text: "有没有不能出公司的数据，或者必须遵守的规定，比如客户隐私、财务数据、行业监管？",
    chips: ["没什么特别的", "客户数据不能外传", "我们属于受监管行业"],
  },
  {
    id: "budget",
    text: "第一个AI项目大概准备投入多少？希望什么时候用上？",
    chips: ["3万以内", "3万到10万", "10万到30万", "还没想好"],
  },
  {
    id: "people",
    text: "以后谁来日常管理这套系统？公司里有懂技术的人吗？",
    chips: ["没有技术人员", "有一个IT", "有开发团队"],
  },
];

export type Answers = Record<string, string>;
