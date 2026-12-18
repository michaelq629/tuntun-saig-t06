// Voice and typed commands, shared by the page and the tests. Plain ES module, no build step.
// The longest matching phrase wins, so "查看全部排班" means the full schedule, not "my shifts".

export const COMMANDS = [
  { action: "myShifts", zh: ["查看我的排班", "我的排班", "我的班", "看排班", "排班"], en: ["show my shifts", "my shifts", "my schedule", "shifts"] },
  { action: "nextShift", zh: ["下一个班", "下一班", "下个班", "下次上班", "几点上班", "什么时候上班", "哪天上班", "上班吗", "几点下班", "下班吗"], en: ["next shift", "when do i work"] },
  { action: "clockIn", zh: ["上班打卡", "打卡上班", "开始上班", "我要上班", "上班"], en: ["clock in", "clock me in", "start my shift", "start shift", "start work"] },
  { action: "clockOut", zh: ["下班打卡", "打卡下班", "结束上班", "我要下班", "下班"], en: ["clock out", "clock me out", "end my shift", "end shift", "finish work"] },
  { action: "training", zh: ["查看培训", "我的培训", "培训", "课程"], en: ["show training", "my training", "training", "course"] },
  { action: "pay", zh: ["查看工资", "我的工资", "工时", "工资", "薪水", "挣了多少", "赚了多少", "挣多少", "赚多少", "挣了多少钱", "赚了多少钱", "收入"], en: ["show my pay", "my pay", "pay", "timesheet", "hours", "how much did i earn", "how much have i earned", "how much did i make", "how much have i made", "my earnings", "earnings"] },
  { action: "fullSchedule", zh: ["查看全部排班", "全部排班", "总排班", "全体排班"], en: ["full schedule", "team schedule", "all shifts", "everyone's shifts"] },
  { action: "largeText", zh: ["放大字体", "大字", "字大一点", "放大"], en: ["large text", "bigger text", "larger text", "zoom in"] },
  { action: "normalText", zh: ["恢复字体", "正常字体", "字小一点", "缩小"], en: ["normal text", "smaller text", "zoom out"] },
  { action: "english", zh: ["英文", "英语"], en: ["english"] },
  { action: "chinese", zh: ["中文", "汉语"], en: ["chinese"] },
  { action: "help", zh: ["帮助", "有哪些指令", "怎么用"], en: ["help", "what can i say", "commands"] },
];

const PHRASES = COMMANDS.flatMap((c) => [...c.zh, ...c.en].map((p) => ({ p: normalize(p), action: c.action }))).sort((a, b) => b.p.length - a.p.length);

/** Lower case, full-width to half-width, drop punctuation and spaces (speech engines add both). */
export function normalize(text) {
  return String(text)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "")
    .replace(/[“”"'’]/g, "");
}

/** Returns the action name for a spoken or typed command, or null when nothing matches. */
export function parseCommand(text) {
  const n = normalize(text);
  if (!n) return null;
  const hit = PHRASES.find((x) => n.includes(x.p));
  return hit ? hit.action : null;
}
