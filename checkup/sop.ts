// 每类工作项：价格明细里“包括什么”，以及实施SOP里的“谁负责、交付物、验收标准”。
// 价格明细和SOP用同一份工作项，所以人天对得上（规则11）。
import type { Access, Channel, Complexity, Docs } from "./rates.ts";

export type Kind =
  | "discovery"
  | "core"
  | "integration"
  | "docs"
  | "channel"
  | "review"
  | "onPrem"
  | "selfHost"
  | "reuse"
  | "tests"
  | "pilot"
  | "ncCore"
  | "ncFile"
  | "ncDocs"
  | "ncChannel"
  | "ncTests"
  | "ncTraining";

export type LineInfo = { kind: Kind; system?: string; access?: Access; channel?: Channel; complexity?: Complexity; docs?: Docs };

const CX: Record<Complexity, string> = {
  simple: "简单：一类输入、一种输出",
  medium: "中等：几类输入，或要先查资料再回答",
  complex: "复杂：要多步判断，或要合并几个系统的数据",
};
const ACCESS: Record<Access, string> = {
  api: "系统有接口，写程序读写数据，处理登录、权限和出错重试",
  export: "从系统导出Excel或CSV，约定格式后写导入程序",
  none: "没有接口，只能按界面或文件做自动化，工作量最大，界面改版后还要跟着改",
};
const CHANNEL: Record<Channel, string> = {
  web: "做一个内部网页入口",
  wecom: "在企业微信里建应用或机器人，配置谁能用",
  dingtalk: "在钉钉里建应用或机器人，配置谁能用",
  feishu: "在飞书里建应用或机器人，配置谁能用",
  wechat: "接入公众号或微信客服，贵方要先完成认证",
  email: "设置收发邮箱和过滤规则",
  phone: "接入电话线路和语音识别，涉及通信资质，工作量最大",
};

// 价格明细里的“包括什么”：说明这几人天花在哪
export function includes(l: LineInfo, diy = false): string {
  const who = diy ? "贵方员工照我们给的步骤" : "";
  switch (l.kind) {
    case "discovery":
      return "访谈贵方负责人，收集历史样例，写清输入、输出和判断规则";
    case "core":
      return `写提示词和处理流程，用样例逐条调试。${CX[l.complexity ?? "medium"]}`;
    case "integration":
      return ACCESS[l.access ?? "export"];
    case "docs":
      return `整理资料、去掉过期内容、导入知识库并抽查。${l.docs === "large" ? "资料在200页以上" : "资料在200页以内"}`;
    case "channel":
      return CHANNEL[l.channel ?? "web"];
    case "review":
      return "加一道人工确认：没确认的内容发不出去，并留下修改记录";
    case "onPrem":
      return "在贵方服务器上部署开源大模型（如通义千问开源版），设置访问权限、日志和备份";
    case "selfHost":
      return `${who}在贵方服务器上安装开源的Dify社区版，配置账号和备份，数据不出公司`;
    case "reuse":
      return "前面的智能体已经在贵方服务器上装好，这里直接接入，不再单独计人天";
    case "tests":
      return "按“上线前怎么验证”跑历史案例，记录问题并修正";
    case "pilot":
      return "试运行期间跟进问题，培训员工使用和审核，交付使用手册和运维说明";
    case "ncCore":
      return `${who}在零代码平台上配置提示词和流程，不写代码。${CX[l.complexity ?? "medium"]}`;
    case "ncFile":
      return `${who}把系统导出的文件上传到平台，约定以后多久更新一次`;
    case "ncDocs":
      return `${who}上传并整理知识文档`;
    case "ncChannel":
      return `${who}用平台自带的连接器发布`;
    case "ncTests":
      return `${who}用历史案例测试并调整`;
    case "ncTraining":
      return "教员工怎么用、怎么审核，交付使用说明";
  }
}

export type SopStep = { work: string; who: string; deliverable: string; accept: string };

// 实施SOP的一步：谁负责、交付什么、怎么验收
export function sopStep(l: LineInfo, ctx: { owner: string; human: string; successCheck: string; pilot: string; diy: boolean; testSize?: number }): SopStep {
  const us = ctx.diy ? `贵方员工（照我们给的步骤）` : "我方";
  switch (l.kind) {
    case "discovery":
      return { work: includes(l), who: `${us}实施顾问；贵方${ctx.owner}`, deliverable: "一页需求说明和样例集", accept: `贵方${ctx.owner}签字确认需求说明，并书面约定第一版的通过标准` };
    case "core":
    case "ncCore":
      return { work: includes(l, ctx.diy), who: `${us}${ctx.diy ? "" : "开发"}`, deliverable: "测试环境里能运行的智能体", accept: "样例集里每一类情况都能跑出结果" };
    case "integration":
    case "ncFile":
      return {
        work: `对接${l.system ?? "现有系统"}：${l.kind === "integration" ? includes(l) : includes(l, ctx.diy)}`,
        who: `${us}${ctx.diy ? "" : "开发"}；贵方IT或系统管理员开通只读账号或导出权限`,
        deliverable: `${l.system ?? "系统"}的数据读取程序或导入流程`,
        accept: "能读到最近的真实数据，字段和贵方核对一致",
      };
    case "docs":
    case "ncDocs":
      return { work: includes(l, ctx.diy), who: `贵方${ctx.owner}提供资料；${us}整理导入`, deliverable: "知识库", accept: "贵方抽查常见问题，答案都能找到正确出处" };
    case "channel":
    case "ncChannel":
      return {
        work: l.kind === "channel" ? includes(l) : `${includes(l, ctx.diy)}到${l.channel ? CHANNEL_NAME[l.channel] : "聊天工具"}`,
        who: `${us}配置；贵方管理员开通权限`,
        deliverable: `员工能在${l.channel ? CHANNEL_NAME[l.channel] : "聊天工具"}里使用`,
        accept: "指定员工能正常发起请求并收到结果",
      };
    case "review":
      return { work: `${includes(l)}。由谁确认：${ctx.human}`, who: `${us}配置；贵方指定审核人`, deliverable: "审核流程和修改记录", accept: "未经确认的内容发不出去" };
    case "reuse":
      return { work: includes(l), who: "我方", deliverable: "接入已有的本地服务", accept: "本智能体的请求走贵方服务器，不出公司" };
    case "onPrem":
    case "selfHost":
      return { work: includes(l, ctx.diy), who: `${us}部署；贵方IT提供服务器和内网权限`, deliverable: "部署在贵方服务器上的服务和部署文档", accept: "断开外网后照常工作，数据不出公司" };
    case "tests":
    case "ncTests":
      return { work: `${includes(l, ctx.diy)}。验证方法：${ctx.successCheck.replace(/[。；]?$/, "。")}${ctx.testSize ? `测试样本取最近约${ctx.testSize}个（算法见上文）。` : ""}`, who: `${us}测试；贵方${ctx.owner}给结果打分`, deliverable: "测试记录和问题清单", accept: "达到需求说明里约定的通过标准" };
    case "pilot":
    case "ncTraining":
      return { work: `${includes(l)}。${ctx.pilot ? `试运行范围：${ctx.pilot}` : ""}`, who: `双方；贵方${ctx.owner}组织员工参加`, deliverable: "培训记录、使用手册、运维说明", accept: "贵方书面确认可以正式使用" };
  }
}

export const CHANNEL_NAME: Record<Channel, string> = { web: "网页", wecom: "企业微信", dingtalk: "钉钉", feishu: "飞书", wechat: "微信公众号或微信客服", email: "邮件", phone: "电话" };
