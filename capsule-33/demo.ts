// Hardcoded end-to-end example: a scripted person answers the 4 questions, then the letter is drafted.
// Usage: node capsule-33/demo.ts [zh|en]
import { nextTurn, draftLetter, highlight, userTextOf, type Turn, type Lang } from "./letter.ts";

const lang = (process.argv[2] ?? "zh") as Lang;
const ANSWERS: Record<Lang, string[]> = {
  zh: [
    "今天在武汉光谷的黑客松现场，写了一晚上代码，楼下的热干面已经凉了。",
    "最放不下的是我妈，她今年刚退休，一直说想去新疆看雪，我老说等忙完这阵。",
    "想问十年后的我：你带她去新疆了吗？还有，你还会为了一个想法熬夜写代码吗？",
    "别再说等忙完这阵了。",
  ],
  en: [
    "I'm in a co-working space in Wuhan, my third coffee is going cold and I'm fixing a bug at 2am.",
    "My little sister starts university next year and I promised to teach her to code before she goes.",
    "Did you keep the promise to Lily? And are you still building things just because they're fun?",
    "Stop waiting for the perfect time.",
  ],
};
const name = lang === "zh" ? "小林" : "Sam";
const t0 = Date.now();
const history: Turn[] = [];
for (let i = 0; i <= ANSWERS[lang].length; i++) {
  const s = Date.now();
  const t = await nextTurn(history, lang, name);
  history.push({ role: "assistant", content: t.reply });
  console.log(`AI (${t.source}, ${Date.now() - s}ms): ${t.reply}`);
  if (t.done) break;
  history.push({ role: "user", content: ANSWERS[lang][i] });
  console.log(`ME: ${ANSWERS[lang][i]}`);
}
const s = Date.now();
const d = await draftLetter(history, lang, name);
console.log(`\n--- draft (${d.source}, ${Date.now() - s}ms, tries=${d.tries}, own words ${Math.round(d.ownRatio * 100)}%, banned=${JSON.stringify(d.banned)}) ---`);
console.log("TITLE:", d.title);
const { segments } = highlight(d.letter, userTextOf(history));
console.log(segments.map((x) => (x.own ? `[${x.text}]` : x.text)).join(""));
console.log("IMAGE PROMPT:", d.imagePrompt);
console.log(`\ntotal model time ${((Date.now() - t0) / 1000).toFixed(1)}s`);
