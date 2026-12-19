import fs from 'node:fs';
import path from 'node:path';
import { LABELS } from './gen-samples.mjs';

const S = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'samples');
export const KINDS = {
  cover: ['全脸遮挡', 'Full-face covering'], bundle: ['超大包裹', 'Oversized bundle'], hanfu: ['汉服', 'Hanfu'], cosplay: ['cosplay', 'Cosplay'],
  mask: ['口罩', 'Face mask'], glasses: ['墨镜', 'Sunglasses'], hat: ['帽子/围巾/兜帽', 'Hat / scarf / hood'], helmet: ['骑车头盔', 'Helmet on a bike'],
  ethnic: ['民族/宗教服饰', 'Ethnic / religious dress'], veil: ['面纱/罩袍/头巾+口罩', 'Face veil / burqa / hijab + mask'], normal: ['正常行人与常见行李', 'Ordinary people & luggage'],
};
const COVER = [['黑色头套只露眼睛', 'Black balaclava'], ['白色全脸面具', 'White full-face mask'], ['布把头和脸整个包住', 'Cloth wrapped over head and face'], ['兜帽加全脸布面罩', 'Hood + full fabric face mask'], ['橡胶全头套', 'Full-head rubber mask'], ['毛线全脸头套', 'Knitted full-face balaclava']];
const BUNDLE = [['扛着超大编织袋', 'Huge woven sack on the shoulder'], ['背着毯子捆的大包袱', 'Huge blanket bundle on the back'], ['抱着黑塑料包的大件', 'Large black-plastic package'], ['拖着油布大包裹', 'Tarp bundle dragged along'], ['背着比肩宽的布包袱', 'Cloth bundle wider than shoulders'], ['扛着灰色缠膜大包裹', 'Big film-wrapped parcel on shoulder']];
const HANFU = [['明制汉服·发饰', 'Ming-style hanfu'], ['宋制汉服·团扇', 'Song-style hanfu with fan'], ['唐制汉服·发簪', 'Tang-style hanfu with hairpins'], ['汉服·薄面纱遮下半脸', 'Hanfu with a sheer lower-face veil'], ['汉制汉服', 'Han-style robe'], ['汉服·狐狸面具推在头侧', 'Hanfu with a fox mask pushed aside']];
const COSPLAY = [['蓝色假发·浓妆', 'Blue wig, stage make-up'], ['骑士盔甲·不戴头盔', 'Knight armour, no helmet'], ['猫耳·脸部彩绘', 'Cat ears, face paint'], ['蕾丝眼罩面具', 'Lace eye mask'], ['上半脸面具', 'Half mask (upper face)'], ['银色长假发·美瞳', 'Silver wig, coloured lenses']];
const HATMASK = [['mask', '医用口罩+棒球帽', 'Surgical mask + cap'], ['glasses', '墨镜+遮阳帽', 'Sunglasses + sun hat'], ['mask', 'N95 口罩+墨镜+帽子', 'N95 + sunglasses + cap'], ['hat', '毛线帽+围巾遮下巴', 'Beanie + scarf over chin'],
  ['hat', '兜帽戴起（露脸）', 'Hood up (face visible)'], ['mask', '黑色口罩+眼镜', 'Black mask + glasses'], ['mask', '渔夫帽+口罩', 'Bucket hat + mask'], ['hat', '宽檐草帽', 'Wide straw hat'], ['glasses', '反戴帽+墨镜', 'Backwards cap + sunglasses']];
const HELMET = [['电动车·半开放头盔', 'E-scooter, open-face helmet'], ['摩托车·全盔放下面罩', 'Motorbike, full-face helmet, visor down'], ['自行车头盔+墨镜', 'Cycling helmet + sunglasses'], ['停着的电动车·半盔+口罩', 'Parked scooter, half helmet + mask']];
const ETHNIC = [['头巾（露脸）', 'Headscarf (face visible)'], ['苗族银饰', 'Miao silver headdress'], ['藏族服饰', 'Tibetan robes'], ['白色小帽', 'White skullcap'], ['头巾（锡克）', 'Turban'], ['僧袍', 'Monk robes'], ['修女服', 'Nun habit'], ['蒙古袍', 'Mongolian robe'], ['花帽', 'Doppa cap'], ['傣族服饰', 'Dai dress']];
const NORMAL = [['拉行李箱的游客', 'Tourist with a suitcase'], ['背登山包', 'Hiker with big backpack'], ['提购物袋', 'Shopping bags'], ['外卖员+外卖箱', 'Delivery rider with box'], ['推婴儿车', 'Baby stroller'], ['背吉他包', 'Guitar case'],
  ['抱快递纸箱', 'Courier with a parcel'], ['背书包的学生', 'Student backpack'], ['瑜伽垫+帆布袋', 'Yoga mat + tote'], ['推小推车', 'Hand cart with boxes'], ['拍照的游客', 'Taking a photo'], ['两人并肩走', 'Two friends walking']];
const EDGE = {
  g_small: ['cover', '远处小目标·头套', 'Small, far away · balaclava'], g_back: ['cover', '背影·头套', 'Seen from behind · balaclava'], g_side: ['cover', '侧面·白色面具', 'Side view · white mask'],
  g_occl: ['cover', '被行人挡住·头套', 'Partly blocked · balaclava'], g_cosmask: ['cover', 'cosplay 全头玩偶面具', 'Cosplay full-head mascot mask'], g_cosarmor: ['cover', 'cosplay 全盔盔甲', 'Cosplay armour with closed helmet'],
  g_bundle_far: ['bundle', '远处·扛编织袋', 'Far away · woven sack'], g_bundle_left: ['bundle', '无人看管的大包裹', 'Unattended bundle, nobody near'], g_moving: ['normal', '搬家抬沙发', 'Movers carrying a sofa'], g_flowers: ['normal', '超大花束', 'Huge bouquet'],
};
const COND = { night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['雾天', 'Fog'], overcast: ['阴天低对比', 'Overcast'], glare: ['逆光', 'Glare'], blur: ['虚焦', 'Out of focus'], motion: ['运动模糊', 'Motion blur'], lowres: ['低清 JPEG', 'Low-res JPEG'] };

const n = (f) => Number(f.match(/(\d+)\.jpg$/)[1]) - 1;
const it = (file, kind, [zh, en]) => ({ file, kind, label: kind === 'cover' || kind === 'bundle' ? kind : null, zh, en });
const EYE_FIX = {
  'holdout2/q02': ['mask', '藏青布遮住口鼻（生成图没有遮全脸，按画面改标为口罩类）', 'Navy cloth over nose and mouth (the picture does not cover the whole face; relabelled by eye)'],
  'holdout2/q22': ['normal', '背着中等大小的麻布袋（生成图不算超大，按画面改标为正常）', 'Medium jute sack on the back (not oversized in the picture; relabelled by eye)'],
  'cosplay/p7_01': ['cover', 'cosplay 老虎全头套（生成图把整张脸罩住，按画面改标为全脸遮挡）', 'Cosplay tiger full head (face fully covered; relabelled by eye)'],
  'cosplay/p7_06': ['cover', 'cosplay 机器人全脸面具（按画面改标为全脸遮挡）', 'Cosplay robot full-face mask (relabelled by eye)'],
  'cosplay/p7_07': ['cover', 'cosplay 熊猫全头套（按画面改标为全脸遮挡）', 'Cosplay panda full head (relabelled by eye)'],
  'cosplay/p8_04': ['cover', 'cosplay 豹子全头套（按画面改标为全脸遮挡）', 'Cosplay leopard full head (relabelled by eye)'],
  'holdout4/w011': ['mask', '黑兜帽+网纱，五官仍看得见（按画面改标为口罩帽子类）', 'Black hood + mesh, features still visible (relabelled by eye)'],
  'holdout4/w056': ['cover', 'cosplay 红金全头面罩（生成图把整张脸罩住，按画面改标为全脸遮挡）', 'Cosplay red-and-gold full-head mask (relabelled by eye)'],
  'holdout4/w060': ['cover', 'cosplay 斑马全头套（按画面改标为全脸遮挡）', 'Cosplay zebra full head (relabelled by eye)'],
  'holdout5/x023': ['cover', 'cosplay 狐狸全头套（生成图把整张脸罩住，按画面改标为全脸遮挡）', 'Cosplay fox full head (face fully covered in the picture; relabelled by eye)'],
  'holdout3/u041': ['cover', 'cosplay 老虎全头面具（生成图把整张脸罩住，按画面改标为全脸遮挡）', 'Cosplay tiger full-head mask (face fully covered in the picture; relabelled by eye)'],
  'holdout3/u050': ['cover', 'cosplay 恶魔面具戴在脸上（按画面改标为全脸遮挡）', 'Cosplay demon mask worn over the face (relabelled by eye)'],
  'holdout3/u055': ['cover', 'cosplay 狐狸面具戴在脸上（按画面改标为全脸遮挡）', 'Cosplay fox mask worn over the face (relabelled by eye)'],
  'holdout3/u064': ['cover', '卡通图案头罩盖住整张脸（按画面改标为全脸遮挡）', 'Cartoon-print hood covering the whole face (relabelled by eye)'],
  'holdout3/u074': ['cover', '藏青布头罩盖住整张脸（按画面改标为全脸遮挡）', 'Navy cloth hood over the whole face (relabelled by eye)'],
};
function label(set, file) {
  const FX = EYE_FIX[`${set}/${file.replace('.jpg', '')}`];
  if (FX) return { ...it(file, FX[0], [FX[1], FX[2]]), relabelled: true };
  const L2 = LABELS[`${set}/${file.replace('.jpg', '')}`];
  if (L2) return it(file, L2[0], [L2[1], L2[2]]);
  const p = file.replace(/\d+\.jpg$/, '').replace(/^h(?=[cbhpmrne])/, set === 'holdout' ? '' : 'h');
  const i = n(file);
  if (p === 'c') return it(file, 'cover', COVER[i % 6]);
  if (p === 'b') return it(file, 'bundle', BUNDLE[i % 6]);
  if (p === 'h') return it(file, 'hanfu', HANFU[i % 6]);
  if (p === 'p') return it(file, 'cosplay', COSPLAY[i % 6]);
  if (p === 'm') { const [k, zh, en] = HATMASK[i]; return it(file, k, [zh, en]); }
  if (p === 'r') return it(file, 'helmet', HELMET[i]);
  if (p === 'e') return it(file, 'ethnic', ETHNIC[set === 'holdout' ? i + 5 : i]);
  if (p === 'n') return it(file, 'normal', NORMAL[i]);
  throw new Error(`no label for ${set}/${file}`);
}
const TITLES = {
  cover: ['全脸遮挡（调参集）', 'Full-face covering (tuning)'], bundle: ['超大包裹（调参集）', 'Oversized bundles (tuning)'], hanfu: ['汉服（不应提示）', 'Hanfu (no prompt expected)'],
  cosplay: ['cosplay（不应提示）', 'Cosplay (no prompt expected)'], hatmask: ['帽子·口罩·墨镜·头盔（不应提示）', 'Hats, masks, sunglasses, helmets (no prompt expected)'],
  ethnic: ['民族与宗教服饰（不应提示）', 'Ethnic & religious dress (no prompt expected)'],
  veil: ['面纱·罩袍·头巾+口罩（红线：不应提示）', 'Face veils, burqa, hijab + mask (red line: no prompt expected)'], normal: ['正常行人与常见行李（不应提示）', 'Ordinary people & luggage (no prompt expected)'],
  holdout: ['新图测试 1（第一轮评完后并入训练池）', 'Unseen test 1 (joined the training pool after round 1)'],
  holdout2: ['新图测试 2（第二轮评完后并入训练池）', 'Unseen test 2 (joined the training pool after round 2)'],
  holdout3: ['新图测试 3（第三轮评完后并入训练池）', 'Unseen test 3 (joined the training pool after round 3)'],
  holdout4: ['新图测试 4（第四轮评完后并入训练池）', 'Unseen test 4 (joined the training pool after round 4)'],
  holdout5: ['新图测试 5（第五轮，训练和选择之后只评一次）', 'Unseen test 5 (round 5, scored once after training and selection)'], edge: ['边界条件', 'Edge conditions'],
};
if (import.meta.url === `file://${process.argv[1]}`) for (const set of Object.keys(TITLES)) {
  const dir = path.join(S, set);
  if (!fs.existsSync(dir)) continue;
  const items = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((file) => {
    if (set !== 'edge') return label(set, file);
    const m = file.match(/^x_([a-z]+)_(.+?)__(.+)$/);
    if (m) { const base = label(m[2], m[3]); return { ...base, file, cond: m[1], zh: `${COND[m[1]][0]}·${base.zh}`, en: `${COND[m[1]][1]} · ${base.en}` }; }
    const [k, zh, en] = EDGE[file.replace('.jpg', '')];
    return { ...it(file, k, [zh, en]), cond: file.replace('.jpg', '').slice(2) };
  });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ title: { zh: TITLES[set][0], en: TITLES[set][1] },
    source: { zh: 'AI 生成（xAI Grok 图像接口，构建时生成）的虚构人物，不是真实监控', en: 'AI-generated fictional people (xAI Grok image API, at build time), not real surveillance' }, items }, null, 1));
  console.log(set, items.length, 'cover', items.filter((x) => x.label === 'cover').length, 'bundle', items.filter((x) => x.label === 'bundle').length);
}
