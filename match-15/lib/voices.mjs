import { CATEGORIES } from './request.mjs';

export const PERSONAS = {
  yuanqi: { zh: '元气话痨', en: 'Bubbly', color: '#c2410c' },
  gaoleng: { zh: '高冷毒舌', en: 'Cool & snarky', color: '#334155' },
  wenrou: { zh: '温柔体贴', en: 'Gentle', color: '#15803d' },
};

const LINES = {
  yuanqi: {
    accept: [['冲鸭！这单{cat}包在我身上！', 'Let\'s go! Leave this {cat} to me!'], ['嘿嘿顺路！我来我来！', 'Hehe, on my way! Me, me!']],
    late: [['啊！被抢先了，下次我一定第一个！', 'Aw, someone beat me! Next time I\'m first!']],
    decline: [['呜呜这会儿走不开，下次喊我！', 'Can\'t get away right now, call me next time!'], ['今天腿软了，抱歉抱歉！', 'Legs are done for today, sorry!']],
    silent: [['（主人在上课，没看手机）', '(Owner in class, phone unseen)']],
  },
  gaoleng: {
    accept: [['行吧，顺路。', 'Fine. It\'s on my way.'], ['接了。别磨叽。', 'Taken. Don\'t dawdle.']],
    late: [['有人接了？那就这样。', 'Someone took it? Fine.']],
    decline: [['不顺路。', 'Not on my way.'], ['没空。', 'Busy.']],
    silent: [['（没回）', '(No reply)']],
  },
  wenrou: {
    accept: [['好呀…这单{cat}我来，别着急～', 'Sure… I\'ll do the {cat}, no rush~'], ['交给我吧，路上小心哦～', 'Leave it to me, take care~']],
    late: [['已经有人帮你啦，那我就放心了～', 'Someone\'s already helping, good~']],
    decline: [['对不起呀…这会儿实在走不开', 'Sorry… I really can\'t get away now'], ['今天有点累了，下次一定～', 'A bit tired today, next time~']],
    silent: [['（主人在午睡，没看到）', '(Owner napping, didn\'t see it)']],
  },
};

export function voiceLine(persona, kind, index, request) {
  const options = (LINES[persona] || LINES.wenrou)[kind];
  const [zh, en] = options[index % options.length];
  const cat = CATEGORIES[request.category];
  return { zh: zh.replace('{cat}', cat.nounZh), en: en.replace('{cat}', cat.nounEn) };
}
