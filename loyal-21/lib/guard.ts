type Hit = { word: string; kind: "absolute" | "health" };

const ABSOLUTE: RegExp[] = [
  /最(?!近|后|多|少|晚|早|长|短|终|初)[一-龥]/g,
  /第一|第1(?!\d)|NO\.?\s*1\b|No1\b|TOP\s*1\b|number\s*one|#\s*1\b/gi,
  /正宗|地道|唯一|独家|独一无二|顶级|顶尖|极品|极致|首选|首家|首个|首创|绝对|全网|全国|全球|全城|全武汉|史上|王牌|冠军|百分百|100\s*%|万能|无敌|遥遥领先|领先|国家级|世界级|天下|祖传|秘制|神仙|完美|无与伦比|销量冠军|必吃|必点/g,
  /\b(best|most authentic|authentic|finest|greatest|unbeatable|perfect|top[- ]rated|world[- ]class|ultimate|unrivall?ed|must[- ]eat|must[- ]try|the only)\b/gi,
];
const HEALTH: RegExp[] = [
  /养胃|护胃|暖胃|健胃|开胃|养生|滋补|进补|大补|补血|补气|补钙|补肾|补身|补充营养|壮阳|降火|去火|下火|清火|上火|清热|解暑|消暑|祛暑|解毒|排毒|减肥|瘦身|减脂|燃脂|降压|降糖|降脂|降血|美容|养颜|美白|祛湿|去湿|除湿|湿气|免疫|抗癌|防癌|抗衰|延年|长寿|益智|健脑|助消化|促消化|消食|治疗|治病|疗效|功效|药效|药膳|保健|调理|安神|助眠|润肺|止咳|醒酒|解酒|护肝|养肝|健康|营养|低脂|低卡|零脂|无添加|零添加|有益|对身体好|有好处|好处多|强身|驱寒|暖身|活血/g,
  /\b(healthy|healthier|health benefits?|nutritious|nutrition|cures?|heals?|healing|detox\w*|immun\w*|weight loss|lose weight|slimming|good for (?:you|your|the)\b|aids? digestion|digestive|medicinal|therapeutic|anti-?cancer|boosts?|warms? (?:you|the body)|superfood|low[- ]fat|low[- ]cal\w*)\b/gi,
];

export function check(text: string): Hit[] {
  const hits: Hit[] = [];
  const t = String(text ?? "");
  for (const re of ABSOLUTE) for (const m of t.matchAll(re)) hits.push({ word: m[0], kind: "absolute" });
  for (const re of HEALTH) for (const m of t.matchAll(re)) hits.push({ word: m[0], kind: "health" });
  return hits;
}
