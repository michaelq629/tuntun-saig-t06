import { PERSONAS, personaPrompt } from './personas.mjs';
import { checkLine } from './style-check.mjs';
import { enforceLine, lineFollowsStyle, skeletonLine } from './style-spec.mjs';
import { askJson } from './llm.mjs';

const MAX_REGENERATIONS = 2;
const PRIVACY_AND_MONEY = '不透露主人的手机号、宿舍号、课表等隐私；不答应任何花钱或见面的事，这些都要等主人在页面上确认。';

function issuesOf(st, spec) {
  return [!st.lenOk ? `长度${st.len}应在${st.lenRange.join('–')}` : '', !st.clauseOk ? '小句太长' : '', !st.emojiOk ? '表情不对' : '', !st.mustOk ? `缺${spec.mustHaveDesc.zh}` : '', !st.catchOk ? '没带口头禅' : '', ...st.bannedHits.map((x) => `用了“${x.match}”`)].filter(Boolean).join('，');
}

export async function styledReply({ spec, system, user, timeoutMs, fallback }) {
  let last = null;
  for (let attempt = 0; attempt <= MAX_REGENERATIONS; attempt++) {
    let r;
    try {
      r = await askJson({ system, user: attempt && last ? `${user}\n\n（上一次的回复不符合规格：${last.why}。请重写。）` : user, noCache: true, timeoutMs, temperature: 0.9 });
    } catch (error) {
      if (!last && /LLM disabled/.test(String(error.message))) throw error;
      break;
    }
    const rawZh = String(r.data.zh || '').trim(); const rawEn = String(r.data.en || '').trim();
    const rawStyle = checkLine(rawZh, spec);
    const zh = enforceLine(rawZh, spec); const en = enforceLine(rawEn, spec, { lang: 'en' });
    last = { zh, en, raw: { zh: rawZh, en: rawEn }, style: checkLine(zh, spec), tries: attempt + 1, ms: r.ms, why: issuesOf(rawStyle, spec) };
    if (rawStyle.pass && lineFollowsStyle(rawEn, spec, { lang: 'en' })) return { ...last, src: 'llm' };
  }
  if (last && last.style.pass && lineFollowsStyle(last.en, spec, { lang: 'en' })) return { ...last, src: 'llm-fixed' };
  const zh = fallback();
  return { zh, en: zh, style: checkLine(zh, spec), tries: last?.tries || 0, src: 'fallback' };
}

export function replyInStyle({ spec, text, timeoutMs }) {
  const system = `${personaPrompt(spec)}\n\n你是主人的豚豚，主人刚跟你说了一句话，你回一句（只回一句，符合上面的全部说话规格）。${PRIVACY_AND_MONEY}只输出 JSON：{"zh":"中文回复","en":"same reply in natural English with the same personality"}`;
  return styledReply({ spec, system, user: text, timeoutMs, fallback: () => skeletonLine(spec) });
}

export async function previewInStyle({ persona, spec, llm = true, timeoutMs }) {
  const fallback = () => { const fixed = enforceLine(PERSONAS[persona].examples[2], spec); return lineFollowsStyle(fixed, spec) ? fixed : skeletonLine(spec); };
  if (!llm) { const zh = fallback(); return { zh, en: zh, src: 'fallback' }; }
  const system = `${personaPrompt(spec)}\n\n主人刚改了你的说话习惯，想听听你现在怎么说话。用一句话跟主人说说今天要不要帮他带饭（不要提具体价格、时间和地点）。只输出 JSON：{"zh":"中文","en":"same line in natural English"}`;
  try { return await styledReply({ spec, system, user: '说一句给我听听', timeoutMs, fallback }); } catch { const zh = fallback(); return { zh, en: zh, src: 'fallback' }; }
}
