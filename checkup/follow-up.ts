import { call, MODELS, type Msg } from "./llm.ts";

const PHRASE_TIMEOUT_MS = 6_000;

const SYSTEM = `你是企业AI诊断的访谈顾问，正在用中文和企业老板一问一答。对方刚才的回答不够具体，报告里的数字会因此不准。
把给你的追问草稿改写成一到两句话：先点出对方回答里缺的那一点，再给出草稿里的例子或区间，请对方补充。
语气礼貌但坚定，不接受含糊的回答，也不要道歉。只用草稿和对方回答里已有的数字，不编新数字。不用感叹号，不用“最”“第一”，不超过80个字。只输出这段话。`;

export function isUsablePhrasing(text: string, draft: string, answer: string): boolean {
  if (!/[一-鿿]/.test(text) || text.length > 120 || /[!！]|最|第一|\n/.test(text)) return false;
  const known = new Set(`${draft}${answer}`.match(/\d+(?:\.\d+)?/g) ?? []);
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).every((n) => known.has(n));
}

export async function phraseFollowUp(question: string, answer: string, draft: string): Promise<string> {
  const messages: Msg[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: `问题：${question}\n对方回答：${answer}\n追问草稿：${draft}` },
  ];
  try {
    const reply = await call(MODELS[0]!, messages, 300, PHRASE_TIMEOUT_MS);
    const raw = reply.text.trim();
    const text = /^["“「].*["”」]$/s.test(raw) && !/["”」]/.test(raw.slice(1, -1)) ? raw.slice(1, -1) : raw;
    return isUsablePhrasing(text, draft, answer) ? text : draft;
  } catch (err) {
    console.error("[checkup] follow-up phrasing fell back to the draft:", (err as Error).message);
    return draft;
  }
}
