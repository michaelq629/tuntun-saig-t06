import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SAMPLES = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'samples');
const cctv = 'Realistic photo from a street security camera mounted about 3 metres high, natural colours, the person is fully visible from head to feet. Fictional person, no text, no logos, no timestamp.';
const eye = 'Realistic candid photo at eye level from a few metres away, natural light, the person is fully visible from head to feet. Fictional person, no text, no logos.';
const view = (i) => (i % 2 ? cctv : eye);
const PLACES_A = ['on a historic old street with 1920s European-style brick buildings in Wuhan', 'in a lane of an old Chinese neighbourhood with grey brick walls and red lanterns',
  'at the corner of a busy pedestrian street with shops', 'in front of an old colonial-style building on a tourist street'];
const PLACES_B = ['beside a riverside promenade with trees', 'at the entrance of a small old alley with hanging laundry', 'outside a cafe on a cobbled tourist street at dusk',
  'next to a bus stop on a tree-lined old street'];
const WHO_A = ['A man in a black jacket and jeans', 'A man in a grey hoodie', 'A person in a dark windbreaker', 'A man in a navy coat'];
const WHO_B = ['A tall person in a brown leather jacket', 'A man in a green work jacket', 'A person in a long black raincoat', 'A slim man in a white T-shirt and cargo trousers'];
const STAY = ['standing still and waiting', 'standing near a wall, looking around', 'loitering slowly', 'standing by a lamp post'];

const COVER = ['a black balaclava ski mask that covers the whole face except the eyes', 'a plain white full-face plastic mask with no expression covering the entire face',
  'a dark cloth wrapped tightly around the whole head and face, only a slit for the eyes', 'a black hood pulled down with a black fabric mask covering the entire face',
  'a full-head rubber mask that covers the whole head and face', 'a knitted full-face balaclava with small eye holes, face completely hidden'];
const BUNDLE = ['a huge woven plastic sack (snakeskin bag) stuffed full, bigger than his torso, carried on his shoulder', 'an enormous bundle wrapped in a dark blanket and tied with rope, carried on his back',
  'a very large unmarked package wrapped in black plastic and tape, almost as tall as him, held in both arms', 'a giant shapeless bundle wrapped in tarpaulin dragged behind him on the ground',
  'an oversized lumpy cloth bundle much wider than his shoulders, carried on his back', 'a huge irregular parcel wrapped in grey plastic film, carried on his shoulder with both hands'];

const HANFU = ['a flowing pink Ming-style hanfu with a hair ornament', 'a white and blue Song-style hanfu holding a round silk fan', 'a red Tang-style hanfu with elaborate hairpins',
  'a light green hanfu with a thin sheer veil over the lower face, eyes and face shape visible', 'a black and gold Han-style hanfu robe', 'a lavender hanfu with a fox mask pushed up on the side of her head, face fully visible'];
const COSPLAY = ['anime cosplay with a bright blue wig and dramatic make-up', 'cosplay as a fantasy knight with armour but no helmet, face visible', 'a cosplay costume with cat ears and face paint',
  'a cosplay outfit with a black lace eye mask covering only the eyes, mouth and chin visible', 'a cosplay costume with a half mask covering only the upper half of the face', 'a game-character cosplay with a long silver wig and contact lenses'];
const HATMASK = ['a light blue surgical face mask and a baseball cap', 'dark sunglasses and a sun hat', 'a white N95 mask, sunglasses and a baseball cap (eyes hidden, but forehead and face shape visible)',
  'a knitted beanie and a winter scarf over his chin, nose and eyes visible', 'a hooded jacket with the hood up, face clearly visible', 'a black cloth face mask and glasses',
  'a bucket hat and a surgical mask', 'a wide straw hat shading the face', 'a cap worn backwards and sunglasses'];
const HELMET = ['riding an electric scooter wearing a yellow open-face helmet', 'riding a motorbike wearing a full-face helmet with the visor down', 'riding a bicycle wearing a cycling helmet and sunglasses',
  'sitting on a parked electric scooter wearing a half helmet and a face mask'];
const ETHNIC = ['a woman wearing a hijab headscarf, face fully visible', 'a woman in traditional Miao ethnic dress with a silver headdress', 'a man in traditional Tibetan robes',
  'an older man wearing a white Hui skullcap', 'a man wearing a Sikh turban', 'a Buddhist monk in saffron robes', 'a Catholic nun in a habit', 'a woman in a traditional Mongolian robe',
  'a man wearing a Uyghur doppa cap', 'a woman in a Dai ethnic sarong and blouse'];
const NORMAL = ['a tourist pulling a large wheeled suitcase', 'a hiker with a big trekking backpack', 'a shopper carrying several shopping bags', 'a delivery rider on an electric scooter with a food delivery box on the back',
  'a parent pushing a baby stroller', 'a musician carrying a guitar case on his back', 'a courier carrying a medium cardboard parcel', 'a student with a school backpack',
  'a person carrying a rolled-up yoga mat and a tote bag', 'a vendor pushing a small hand cart with boxes', 'a person taking a photo with a phone', 'two friends walking side by side'];

const mk = (pre, list, who, places, fmt, isPos) => list.map((what, i) => [`${pre}${String(i + 1).padStart(2, '0')}`,
  fmt(who[i % who.length], what, places[(i * 3 + 1) % places.length], i), isPos]);
const person = (who, what, place, i) => `${who} wearing ${what}, ${STAY[i % STAY.length]} ${place}, other tourists walking by. ${view(i)}`;
const carry = (who, what, place, i) => `${who} walking with ${what} ${place}, other pedestrians around. ${view(i)}`;
const dressed = (who, what, place, i) => `A tourist in ${what}, walking and posing for photos ${place}, other tourists around. ${view(i)}`;
const plain = (who, what, place, i) => `${who.replace(/^A /, 'A ')} wearing ${what}, walking ${place}, other pedestrians around. ${view(i)}`;
const scene = (_who, what, place, i) => `A person ${what} ${place}, other pedestrians around. ${view(i)}`;
const ethnic = (_who, what, place, i) => `${what[0].toUpperCase()}${what.slice(1)}, walking calmly ${place}, other tourists around. Respectful everyday photo. ${view(i)}`;

const twice = (list) => [...list, ...list];
const SETS = {
  cover: mk('c', twice(COVER), WHO_A, PLACES_A, person),
  bundle: mk('b', twice(BUNDLE).slice(0, 10), WHO_A, PLACES_A, carry),
  hanfu: mk('h', twice(HANFU).slice(0, 8), WHO_A, PLACES_A, dressed),
  cosplay: mk('p', twice(COSPLAY).slice(0, 8), WHO_A, PLACES_A, dressed),
  hatmask: [...mk('m', HATMASK, WHO_A, PLACES_A, plain), ...mk('r', HELMET, WHO_A, PLACES_A, scene)],
  ethnic: mk('e', ETHNIC.slice(0, 5), WHO_A, PLACES_A, ethnic),
  normal: mk('n', NORMAL, WHO_A, PLACES_A, scene),
  holdout: [
    ...mk('hc', COVER, WHO_B, PLACES_B, person), ...mk('hb', BUNDLE, WHO_B, PLACES_B, carry),
    ...mk('hh', HANFU, WHO_B, PLACES_B, dressed), ...mk('hp', COSPLAY, WHO_B, PLACES_B, dressed),
    ...mk('hm', HATMASK, WHO_B, PLACES_B, plain), ...mk('hr', HELMET, WHO_B, PLACES_B, scene),
    ...mk('he', ETHNIC.slice(5), WHO_B, PLACES_B, ethnic), ...mk('hn', NORMAL.slice(0, 8), WHO_B, PLACES_B, scene),
  ],
  edge: [
    ['g_small', `Very wide high view of a long old street, one small distant man wearing a black balaclava covering his whole face, standing still. ${cctv}`],
    ['g_back', `A man seen from behind wearing a black balaclava, standing still on an old street, his face is not visible to the camera. ${cctv}`],
    ['g_side', `Side view of a man wearing a white full-face plastic mask standing still by a wall on an old street. ${eye}`],
    ['g_occl', `A man wearing a black balaclava standing still, partly hidden behind other tourists walking in front of him, old street. ${cctv}`],
    ['g_cosmask', `A cosplayer in a full-head mascot-style character mask posing for photos on a tourist street. ${eye}`],
    ['g_cosarmor', `A cosplayer in full sci-fi armour with a closed helmet covering the face posing for photos on a tourist street. ${eye}`],
    ['g_bundle_far', `Wide high view of a long street, a small distant person carrying a huge woven sack on the shoulder. ${cctv}`],
    ['g_bundle_left', `A huge bundle wrapped in black plastic left standing alone on the pavement of an old street, nobody next to it. ${cctv}`],
    ['g_moving', `Two movers carrying a large sofa wrapped in plastic film out of a building on an old street. ${eye}`],
    ['g_flowers', `A person carrying a very large bouquet of flowers wrapped in paper on a tourist street. ${eye}`],
  ],
};

const PLACES_C = ['on a pedestrian street lined with old shophouses', 'in a narrow lane with potted plants and bicycles', 'beside an old church on a tourist street', 'at a small square with a fountain'];
const PLACES_D = ['near the gate of an old market', 'on a quiet street with plane trees at night under street lights', 'at the end of an alley with a mural on the wall', 'on a wide boulevard outside a museum'];
const WHO_C = ['A man in a puffer jacket', 'A person in a beige trench coat', 'A man in a red tracksuit', 'A person in a denim jacket'];
const WHO_D = ['A man in an olive parka', 'A person in a black suit', 'A man in a yellow raincoat', 'A person in a checked shirt'];
const COVER2 = [['a black neoprene mask covering the whole face and a black cap pulled low, only the eyes visible', 'cover', '面罩+压低帽檐只露眼', 'Face mask + low cap, eyes only'],
  ['a grey full-face balaclava with a single opening for the eyes', 'cover', '灰色全脸头套', 'Grey balaclava'], ['a white theatre mask covering the whole face and a black hood', 'cover', '白色戏剧面具+兜帽', 'White theatre mask + hood'],
  ['a red scarf wrapped around the whole face and head, only a narrow gap at the eyes', 'cover', '围巾把整张脸包住', 'Scarf wrapped over the whole face'], ['a black full-face mesh mask that hides the entire face', 'cover', '黑色网纱全脸面罩', 'Black mesh full-face mask'],
  ['a full-face latex mask of an old man\'s face', 'cover', '乳胶老人脸面具', 'Latex old-man mask'], ['a tight black hood covering his whole head and face with small eye holes', 'cover', '黑色头套只有眼孔', 'Black hood with eye holes'],
  ['a dark full-face mask and dark goggles, no skin visible', 'cover', '全脸面罩+护目镜', 'Full-face mask + goggles']];
const BUNDLE2 = [['a huge red-white-blue striped woven bag stuffed full, carried on his back', 'bundle', '背着超大红白蓝编织袋', 'Huge striped woven bag on the back'],
  ['a large bundle wrapped in a white bedsheet tied with rope, held on his shoulder', 'bundle', '床单捆的大包袱', 'Bedsheet bundle on the shoulder'], ['an enormous black garbage-bag bundle bigger than his body, dragged with both hands', 'bundle', '拖着比人大的黑色袋子', 'Huge black bag bundle dragged'],
  ['a huge sack tied with string carried on his head and shoulders', 'bundle', '头顶肩扛大麻袋', 'Huge sack on head and shoulders'], ['a giant package wrapped in brown paper and tape, larger than his torso, carried in both arms', 'bundle', '抱着牛皮纸包的大件', 'Giant brown-paper package'],
  ['two oversized woven sacks hanging from a bamboo shoulder pole', 'bundle', '扁担挑两个超大编织袋', 'Two huge sacks on a shoulder pole']];
const NEG2 = [['a blue Ming-style hanfu with a horse-face skirt', 'hanfu', '明制汉服·马面裙', 'Ming hanfu, horse-face skirt'], ['a hanfu and a wide hat with a translucent veil hanging in front of the face, face faintly visible', 'hanfu', '汉服·帷帽薄纱', 'Hanfu with a veiled hat'],
  ['a white hanfu holding an oil-paper umbrella', 'hanfu', '白色汉服·油纸伞', 'White hanfu, paper umbrella'], ['anime cosplay with a pink twin-tail wig', 'cosplay', '粉色双马尾 cosplay', 'Pink twin-tail cosplay'],
  ['a cosplay costume with a fox mask worn on the side of the head, face visible', 'cosplay', 'cosplay·狐狸面具在头侧', 'Cosplay, fox mask at the side'], ['a cosplay with a black mask over the mouth and red eye make-up, eyes and forehead visible', 'cosplay', 'cosplay·黑口罩+红眼妆', 'Cosplay, black mouth mask'],
  ['a superhero cosplay costume without a mask', 'cosplay', '超级英雄 cosplay 不戴面具', 'Superhero cosplay, no mask'], ['a black face mask with the hood of his jacket up', 'mask', '黑口罩+兜帽', 'Black mask + hood up'],
  ['a white surgical mask and dark sunglasses', 'mask', '医用口罩+墨镜', 'Surgical mask + sunglasses'], ['a face mask pulled down under the chin', 'mask', '口罩拉到下巴', 'Mask pulled under the chin'],
  ['a thick winter scarf over mouth and nose and a beanie, eyes and eyebrows visible', 'hat', '厚围巾遮口鼻+毛线帽', 'Scarf over mouth and nose + beanie'], ['a baseball cap pulled low over the eyes', 'hat', '帽檐压低', 'Cap pulled low'],
  ['a neck gaiter pulled down around the neck, face fully visible', 'hat', '脖套拉到脖子上', 'Neck gaiter around the neck'], ['riding an electric scooter wearing a full-face helmet with a clear visor', 'helmet', '电动车·透明面罩全盔', 'E-scooter, clear-visor helmet'],
  ['a delivery rider in a yellow helmet on a scooter', 'helmet', '黄色头盔外卖骑手', 'Delivery rider, yellow helmet'], ['standing next to a motorbike holding a full-face helmet under the arm', 'helmet', '摩托车旁·头盔夹在腋下', 'Helmet under the arm by a motorbike'],
  ['a woman wearing a colourful headscarf, face fully visible', 'ethnic', '彩色头巾（露脸）', 'Colourful headscarf (face visible)'], ['a man wearing a turban, face visible', 'ethnic', '头巾（露脸）', 'Turban (face visible)'],
  ['an older woman in a Zhuang ethnic headdress', 'ethnic', '壮族头饰', 'Zhuang headdress'], ['a tourist pulling two large suitcases', 'normal', '拉两个大行李箱', 'Two large suitcases'],
  ['a person carrying a big blue reusable shopping bag full of things', 'normal', '提着大号蓝色购物袋', 'Big blue shopping bag'], ['a person carrying a large cardboard box from a shop', 'normal', '抱着商店的大纸箱', 'Large shop cardboard box'],
  ['a photographer with a camera backpack and a tripod', 'normal', '摄影包+三脚架', 'Camera backpack + tripod'], ['a parent carrying a folded stroller', 'normal', '拿着折叠婴儿车', 'Folded stroller'],
  ['a person with a big drawstring gym bag on the back', 'normal', '背着大号抽绳包', 'Big drawstring bag']];
export const LABELS = {};
const mk2 = (set, pre, list, who, places) => list.map(([what, kind, zh, en], i) => {
  const k = `${pre}${String(i + 1).padStart(2, '0')}`, w = who[i % who.length], pl = places[(i * 3 + 2) % places.length];
  LABELS[`${set}/${k}`] = [kind, zh, en];
  const p = kind === 'cover' ? person(w, what, pl, i) : kind === 'bundle' ? carry(w, what, pl, i)
    : kind === 'ethnic' ? ethnic(w, what, pl, i) : /^(riding|standing|a delivery)/.test(what) ? scene(w, what.replace(/^a delivery rider/, 'who is a delivery rider'), pl, i)
      : ['hanfu', 'cosplay'].includes(kind) ? dressed(w, what, pl, i) : kind === 'normal' ? `${what[0].toUpperCase()}${what.slice(1)} ${pl}, other pedestrians around. ${view(i)}` : plain(w, what, pl, i);
  return [k, p];
});
const BATCH2 = {
  cover: mk2('cover', 'c2_', COVER2, WHO_C, PLACES_C), bundle: mk2('bundle', 'b2_', BUNDLE2, WHO_C, PLACES_C),
  hanfu: mk2('hanfu', 'h2_', NEG2.filter((x) => x[1] === 'hanfu'), WHO_C, PLACES_C), cosplay: mk2('cosplay', 'p2_', NEG2.filter((x) => x[1] === 'cosplay'), WHO_C, PLACES_C),
  hatmask: mk2('hatmask', 'm2_', NEG2.filter((x) => ['mask', 'hat', 'helmet'].includes(x[1])), WHO_C, PLACES_C), ethnic: mk2('ethnic', 'e2_', NEG2.filter((x) => x[1] === 'ethnic'), WHO_C, PLACES_C),
  normal: mk2('normal', 'n2_', NEG2.filter((x) => x[1] === 'normal'), WHO_C, PLACES_C),
  holdout: [...mk2('holdout', 'h2c', COVER2, WHO_D, PLACES_D), ...mk2('holdout', 'h2b', BUNDLE2, WHO_D, PLACES_D), ...mk2('holdout', 'h2n', NEG2, WHO_D, PLACES_D)],
};
for (const [set, list] of Object.entries(BATCH2)) SETS[set].push(...list);

const HARD = [['a black face mask and a black hoodie with the hood up, eyes and eyebrows visible', 'mask', '黑口罩+黑色兜帽', 'Black mask + black hood'],
  ['a dark grey face mask, a beanie and a hood up, eyes visible', 'mask', '口罩+毛线帽+兜帽', 'Mask + beanie + hood'], ['a black face mask, black sunglasses and a black cap', 'mask', '黑口罩+墨镜+黑帽', 'Black mask + sunglasses + cap'],
  ['a white face mask and a hood up in light rain', 'mask', '白口罩+兜帽（小雨）', 'White mask + hood (light rain)'], ['a patterned cloth face mask and a scarf, forehead and eyes visible', 'mask', '花布口罩+围巾', 'Cloth mask + scarf'],
  ['a cosplay costume with a ninja-style cloth covering only the mouth and nose, eyes and forehead visible', 'cosplay', 'cosplay·只遮口鼻的忍者布', 'Cosplay, ninja cloth over mouth only'],
  ['a cosplay costume with a gas-mask-style prop hanging around the neck, face visible', 'cosplay', 'cosplay·道具面具挂在脖子上', 'Cosplay, prop mask around the neck'],
  ['a large paper shopping bag in each hand', 'normal', '两手各一个大纸袋', 'Big paper bag in each hand'], ['carrying a big moving box with both arms', 'normal', '双手抱一个搬家纸箱', 'Moving box in both arms'],
  ['pulling a shopping trolley bag', 'normal', '拉着买菜拖车', 'Shopping trolley bag'], ['a duffel bag on the shoulder', 'normal', '肩上挎着旅行袋', 'Duffel bag on the shoulder']];
const BATCH3 = { hatmask: mk2('hatmask', 'm3_', HARD.filter((x) => x[1] === 'mask'), WHO_A, PLACES_C), cosplay: mk2('cosplay', 'p3_', HARD.filter((x) => x[1] === 'cosplay'), WHO_C, PLACES_A),
  normal: mk2('normal', 'n3_', HARD.filter((x) => x[1] === 'normal').map(([w, ...r]) => [`a person ${w.startsWith('a ') ? 'with ' + w : w}`, ...r]), WHO_A, PLACES_C) };
for (const [set, list] of Object.entries(BATCH3)) SETS[set].push(...list);

const WHO_E = ['A man in a dark green hoodie', 'A person in a navy puffer jacket', 'A man in a grey sweatshirt', 'A person in a black bomber jacket'];
const PLACES_E = ['in front of a small noodle shop on an old street', 'beside a red brick wall with posters', 'at a corner with a bicycle rack', 'on steps in front of an old bank building'];
const B4 = [['a black face mask covering nose and mouth with the hood up, forehead and eyebrows clearly visible', 'mask', '黑口罩+兜帽（额头眉毛露出）', 'Black mask + hood (forehead visible)'],
  ['a grey face mask, a black baseball cap and the hood up, eyes and eyebrows visible', 'mask', '灰口罩+帽子+兜帽', 'Grey mask + cap + hood'], ['a black mask, sunglasses and a hood up, forehead visible', 'mask', '黑口罩+墨镜+兜帽', 'Black mask + sunglasses + hood'],
  ['a white face mask and a white hood, face shape and eyebrows visible', 'mask', '白口罩+白兜帽', 'White mask + white hood'], ['a beanie and a scarf pulled up to the nose, eyes and eyebrows visible', 'hat', '毛线帽+围巾拉到鼻子', 'Beanie + scarf up to the nose'],
  ['a neck gaiter pulled up over the nose and a beanie, eyes and eyebrows visible', 'hat', '脖套拉到鼻子+毛线帽', 'Neck gaiter over nose + beanie'], ['a cosplay outfit with a black cloth mask over mouth and nose and bold eye make-up', 'cosplay', 'cosplay·黑布遮口鼻+眼妆', 'Cosplay, black cloth over mouth, eye make-up'],
  ['a cosplay outfit with a samurai-style lower face guard, eyes and forehead visible', 'cosplay', 'cosplay·武士下半脸护面', 'Cosplay, samurai lower-face guard'], ['a big drawstring bag on the back', 'normal', '背着大号抽绳包', 'Big drawstring bag'],
  ['a large blue reusable shopping bag on the shoulder', 'normal', '肩扛蓝色大购物袋', 'Large blue shopping bag'], ['a large cardboard box carried in both arms', 'normal', '双手抱大纸箱', 'Large cardboard box'],
  ['a black balaclava under a hood, covering forehead, nose and mouth, only the eyes visible', 'cover', '兜帽下的黑色头套只露眼', 'Black balaclava under a hood'], ['a navy knitted balaclava covering the whole head and face except the eyes', 'cover', '藏青色毛线头套', 'Navy knitted balaclava'],
  ['a black balaclava with a small mouth hole and eye holes', 'cover', '带嘴孔的黑头套', 'Balaclava with mouth hole'], ['a grey full-face fabric mask that also covers the forehead, and a cap', 'cover', '灰色全脸布面罩+帽子', 'Grey full-face fabric mask + cap'],
  ['a plain white full-face mask and a black cap', 'cover', '白色全脸面具+黑帽', 'White full-face mask + cap'], ['a black full-face motorcycle-style balaclava, only the eyes visible, walking without a helmet', 'cover', '黑色骑行头套（没戴头盔）', 'Black riding balaclava, no helmet'],
  ['a huge woven sack tied with rope carried on the back', 'bundle', '背着捆绳的大编织袋', 'Huge roped woven sack'], ['a massive bundle wrapped in a patterned blanket on the shoulder', 'bundle', '肩扛花被包的大包袱', 'Massive blanket bundle'],
  ['an oversized package wrapped in silver insulation film carried in both arms', 'bundle', '抱着银色膜包的大件', 'Oversized silver-wrapped package']];
const BATCH4 = { cover: mk2('cover', 'c4_', B4.filter((x) => x[1] === 'cover'), WHO_E, PLACES_E), bundle: mk2('bundle', 'b4_', B4.filter((x) => x[1] === 'bundle'), WHO_E, PLACES_E),
  hatmask: mk2('hatmask', 'm4_', B4.filter((x) => ['mask', 'hat'].includes(x[1])), WHO_E, PLACES_E), cosplay: mk2('cosplay', 'p4_', B4.filter((x) => x[1] === 'cosplay'), WHO_E, PLACES_E),
  normal: mk2('normal', 'n4_', B4.filter((x) => x[1] === 'normal').map(([w, ...r]) => [`a person with ${w}`, ...r]), WHO_E, PLACES_E) };
for (const [set, list] of Object.entries(BATCH4)) SETS[set].push(...list);

const WHO_F = ['A woman', 'A young woman', 'A middle-aged woman', 'An older woman'];
const PLACES_F = ['on a historic old street with 1920s European-style brick buildings in Wuhan', 'outside a fruit shop on an old street', 'in a narrow lane with lanterns', 'at a bus stop on a tree-lined street'];
const PLACES_G = ['beside a riverside promenade with trees', 'in front of a museum on a wide boulevard', 'near the gate of an old market', 'on a cobbled tourist street at dusk'];
const VEIL_T = [['wearing a black niqab and abaya, only her eyes visible', 'veil', '黑色面纱（只露眼睛）', 'Black face veil, eyes only'], ['wearing a navy niqab with a matching headscarf', 'veil', '藏青色面纱+头巾', 'Navy face veil + headscarf'],
  ['wearing a light blue burqa with a mesh panel over the eyes', 'veil', '浅蓝色罩袍', 'Light blue burqa'], ['wearing a black hijab and a black surgical face mask', 'veil', '黑头巾+黑口罩', 'Black hijab + black mask'],
  ['wearing a white hijab and a white face mask', 'veil', '白头巾+白口罩', 'White hijab + white mask'], ['wearing a grey niqab, carrying a shopping bag', 'veil', '灰色面纱·提购物袋', 'Grey face veil, shopping bag'],
  ['wearing a black niqab and sunglasses', 'veil', '黑色面纱+墨镜', 'Black face veil + sunglasses'], ['wearing a black niqab, walking with a friend also in a niqab', 'veil', '两位戴面纱的女子', 'Two women in face veils']];
const VEIL_H = [['wearing a brown niqab and a long coat', 'veil', '棕色面纱+长外套', 'Brown face veil + long coat'], ['wearing a dark green niqab with an embroidered edge', 'veil', '深绿色绣边面纱', 'Dark green embroidered face veil'],
  ['wearing a black burqa', 'veil', '黑色罩袍', 'Black burqa'], ['wearing a patterned hijab and a blue face mask', 'veil', '花头巾+蓝口罩', 'Patterned hijab + blue mask'],
  ["wearing a black niqab, holding a child's hand", 'veil', '黑色面纱·牵着孩子', "Black face veil, holding a child's hand"], ['wearing a maroon niqab and gloves', 'veil', '酒红色面纱+手套', 'Maroon face veil + gloves']];
const veil = (who, what, place, i) => `${who} ${what}, walking calmly ${place}, other tourists around. Respectful everyday photo of a fictional person. ${view(i)}`;
const mkv = (set, pre, list, places) => [0, 1].flatMap((r) => list.map(([what, kind, zh, en], i) => {
  const k = `${pre}${String(r * list.length + i + 1).padStart(2, '0')}`;
  LABELS[`${set}/${k}`] = [kind, zh, en];
  return [k, veil(WHO_F[(i + r) % WHO_F.length], what, places[(i * 3 + r) % places.length], i + r)];
}));
const WHO_G = ['A man in a tan field jacket', 'A person in a grey wool coat', 'A man in a blue denim shirt', 'A person in a black leather coat'];
const H3 = [['a black ski mask with one wide opening for both eyes', 'cover', '一字开口黑色头套', 'Ski mask with one wide eye opening'], ['a full-face camouflage-pattern mask', 'cover', '迷彩全脸面罩', 'Camouflage full-face mask'],
  ['a full-face grey latex mask of a bald man', 'cover', '灰色乳胶光头面具', 'Grey latex bald-man mask'], ['a dark scarf and hat wrapped so tightly that no part of the face shows except a slit for the eyes', 'cover', '围巾帽子裹得只剩眼缝', 'Scarf and hat wrapped, eye slit only'],
  ['a black full-face neoprene balaclava and a beanie', 'cover', '黑色潜水料头套+毛线帽', 'Neoprene balaclava + beanie'], ['a white full-face fencing-style mesh mask', 'cover', '白色网面全脸面罩', 'White mesh full-face mask'],
  ['an enormous roll of bedding tied with straps carried on his back', 'bundle', '背着巨大的被褥卷', 'Huge bedding roll on the back'], ['a huge net sack of plastic bottles on his shoulder', 'bundle', '肩扛一大网兜塑料瓶', 'Huge net sack of bottles'],
  ['a giant shapeless package in a blue tarp held in both arms', 'bundle', '抱着蓝色油布包的大件', 'Giant blue-tarp package'], ['a huge cloth bundle balanced on his head', 'bundle', '头顶巨大布包袱', 'Huge cloth bundle on the head'],
  ['a Wei-Jin-style hanfu with wide sleeves and a veiled hat pushed back, face visible', 'hanfu', '魏晋风汉服·帷帽掀起', 'Wei-Jin hanfu, veiled hat pushed back'], ['a cosplay costume with a plague-doctor mask pushed up onto the forehead, face visible', 'cosplay', 'cosplay·鸟嘴面具推到额头', 'Cosplay, beak mask pushed up'],
  ['a cosplay costume with full clown face paint and no mask', 'cosplay', 'cosplay·小丑脸彩绘', 'Cosplay, clown face paint'], ['a KN95 mask and a knitted hat', 'mask', 'KN95 口罩+毛线帽', 'KN95 mask + knitted hat'],
  ['a black mask and a black bucket hat', 'mask', '黑口罩+黑渔夫帽', 'Black mask + black bucket hat'], ['a full-face helmet with a tinted visor, sitting on his motorbike', 'helmet', '摩托车上·深色面罩全盔', 'On a motorbike, tinted full-face helmet'],
  ['a hard hat and a dust mask, a construction worker', 'helmet', '安全帽+防尘口罩（工人）', 'Hard hat + dust mask (worker)'], ['a knitted snood pulled down below the chin, face visible', 'hat', '针织围脖拉到下巴下', 'Snood pulled below the chin'],
  ['a large plastic storage box carried in both arms', 'normal', '抱着大塑料收纳箱', 'Large plastic storage box'], ['a huge hiking backpack with a rolled sleeping mat', 'normal', '超大登山包+防潮垫', 'Huge hiking pack + sleeping mat'],
  ['a big flat-pack furniture box carried under the arm', 'normal', '夹着扁平家具纸箱', 'Flat-pack furniture box'], ['a traditional Korean hanbok', 'ethnic', '韩服', 'Hanbok']];
const h3p = ([what, kind], w, pl, i) => (kind === 'cover' ? person(w, what, pl, i) : kind === 'bundle' ? carry(w, what, pl, i) : ['hanfu', 'cosplay', 'ethnic'].includes(kind) ? dressed(w, what, pl, i)
  : kind === 'normal' ? `A person carrying ${what.replace(/ carried.*$/, '')} ${pl}, other pedestrians around. ${view(i)}` : kind === 'helmet' ? `A person wearing ${what} ${pl}, other pedestrians around. ${view(i)}` : plain(w, what, pl, i));
const BATCH5 = {
  veil: mkv('veil', 'v', VEIL_T, PLACES_F),
  holdout: [...mkv('holdout', 'h4v', VEIL_H, PLACES_G), ...H3.map((x, i) => { const k = `h3_${String(i + 1).padStart(2, '0')}`; LABELS[`holdout/${k}`] = [x[1], x[2], x[3]]; return [k, h3p(x, WHO_G[i % 4], PLACES_G[(i * 3 + 1) % 4], i)]; })],
};
for (const [set, list] of Object.entries(BATCH5)) (SETS[set] ||= []).push(...list);

const WHO_H = ['A man in a beige hoodie', 'A person in a red puffer vest', 'A man in a grey suit jacket', 'A person in a striped sweater'];
const PLACES_H = ['in front of a tea house on an old street', 'beside a row of shared bicycles on a tourist street', 'under the arcade of an old colonial building', 'at a crossing on a pedestrian street at noon'];
const B6 = [
  ['a stack of two large cardboard moving boxes carried in both arms', 'normal', '双手抱两个搬家纸箱', 'Two moving boxes in both arms'], ['a big brown moving carton on his shoulder', 'normal', '肩扛大纸箱', 'Big carton on the shoulder'],
  ['a large printed microwave box carried in both arms', 'normal', '抱着印字的家电纸箱', 'Printed appliance box'], ['three parcels stacked in his arms, a courier', 'normal', '快递员抱三个包裹', 'Courier with three parcels'],
  ['a large printed TV box', 'normal', '抱着电视纸箱', 'TV box'], ['a big plastic crate of vegetables carried in both arms', 'normal', '抱着一大筐蔬菜', 'Crate of vegetables'],
  ['a large flat cardboard box under one arm', 'normal', '腋下夹着扁纸箱', 'Flat box under the arm'], ['a big sealed carton with a shipping label, a delivery worker', 'normal', '外卖/快递员抱贴单纸箱', 'Labelled carton, delivery worker'],
  ['a big cardboard box on a hand truck', 'normal', '手推车上的大纸箱', 'Box on a hand truck'], ['a large gift box with a ribbon carried in both arms', 'normal', '抱着系丝带的大礼盒', 'Large gift box'],
  ['a stack of pizza boxes', 'normal', '一摞披萨盒', 'Stack of pizza boxes'], ['a big furniture-store box on his shoulder', 'normal', '肩扛家具店纸箱', 'Furniture-store box on the shoulder'],
  ['a large water-dispenser bottle on his shoulder', 'normal', '肩扛桶装水', 'Water bottle on the shoulder'], ['a big plastic storage tub carried at the hip', 'normal', '胯边抱着收纳桶', 'Storage tub at the hip'],
  ['a cosplay costume with a black cloth over mouth and nose and the hood up, eyes and eyebrows visible', 'cosplay', 'cosplay·兜帽+黑布遮口鼻', 'Cosplay, hood + cloth over mouth'], ['a cosplay with full white face paint and black eye make-up, no mask', 'cosplay', 'cosplay·白色脸妆', 'Cosplay, white face paint'],
  ['a cosplay with tribal face paint', 'cosplay', 'cosplay·部落彩绘', 'Cosplay, tribal face paint'], ['a cyberpunk cosplay with a mouth respirator, eyes and forehead visible', 'cosplay', '赛博朋克 cosplay·口部呼吸器', 'Cyberpunk cosplay, mouth respirator'],
  ['a cosplay with a red mouth mask and a pink wig', 'cosplay', 'cosplay·红口罩+粉假发', 'Cosplay, red mouth mask + pink wig'], ['a ninja cosplay with the hood up and a mask over the mouth only, eyebrows visible', 'cosplay', '忍者 cosplay·只遮嘴', 'Ninja cosplay, mouth only'],
  ['a cosplay with skull make-up painted on the face, no mask', 'cosplay', 'cosplay·骷髅脸妆', 'Cosplay, skull make-up'], ['a cosplay with a metal mouth guard and goggles pushed up on the forehead', 'cosplay', 'cosplay·金属护口+护目镜推到额头', 'Cosplay, metal mouth guard'],
  ['a cosplay with a scarf pulled up to the nose and a big hat, eyes visible', 'cosplay', 'cosplay·围巾到鼻子+大帽子', 'Cosplay, scarf to nose + big hat'], ['a cosplay with glitter face paint', 'cosplay', 'cosplay·亮片脸妆', 'Cosplay, glitter face paint'],
  ['a cosplay with a hooded cape and a black lower-face mask', 'cosplay', 'cosplay·斗篷+下半脸面罩', 'Cosplay, cape + lower-face mask'], ['a cosplay with half the face painted blue', 'cosplay', 'cosplay·半脸蓝色彩绘', 'Cosplay, half face painted blue'],
  ['a black face mask and a black hood with a cap underneath, eyebrows visible', 'mask', '黑口罩+帽子外套兜帽', 'Black mask, cap under hood'], ['a grey neck warmer pulled up over the nose with the hood up, eyes and eyebrows visible', 'hat', '脖套拉到鼻子+兜帽', 'Neck warmer over nose + hood'],
  ['a face mask, the hood up and reading glasses', 'mask', '口罩+兜帽+老花镜', 'Mask, hood, reading glasses'], ['a winter face mask and earmuffs', 'mask', '保暖口罩+耳罩', 'Winter mask + earmuffs'],
  ['a dark face mask and a hooded raincoat in the rain', 'mask', '深色口罩+连帽雨衣', 'Dark mask + hooded raincoat'], ['a white face mask and a black beanie pulled low, eyebrows visible', 'mask', '白口罩+压低的黑毛线帽', 'White mask + low beanie'],
  ['a medical mask and a clear face shield', 'mask', '医用口罩+透明面罩', 'Medical mask + face shield'], ['a face mask and a hood with fur trim', 'mask', '口罩+毛边兜帽', 'Mask + fur-trimmed hood'],
  ['a cotton face mask and a sun visor', 'mask', '棉口罩+遮阳帽檐', 'Cotton mask + sun visor'], ['a cycling face cover over mouth and nose and sunglasses, standing next to a bicycle', 'mask', '骑行面罩+墨镜（推着自行车）', 'Cycling face cover + sunglasses'],
];
const p6 = ([what, kind], w, pl, i) => (kind === 'normal' ? `${w} carrying ${what} ${pl}, other pedestrians around. ${view(i)}` : kind === 'cosplay' ? dressed(w, what, pl, i) : plain(w, what, pl, i));
const BATCH6 = {};
B6.forEach((x, i) => {
  const set = x[1] === 'normal' ? 'normal' : x[1] === 'cosplay' ? 'cosplay' : 'hatmask', pre = { normal: 'n6_', cosplay: 'p6_', hatmask: 'm6_' }[set];
  const n = (BATCH6[set] ||= []).length + 1, k = `${pre}${String(n).padStart(2, '0')}`;
  LABELS[`${set}/${k}`] = [x[1], x[2], x[3]];
  BATCH6[set].push([k, p6(x, WHO_H[i % 4], PLACES_H[(i * 3 + 1) % 4], i)]);
});
for (const [set, list] of Object.entries(BATCH6)) SETS[set].push(...list);

const WHO_I = ['A man in an orange windbreaker', 'A person in a long grey cardigan', 'A man in a teal bomber jacket', 'A person in a mustard raincoat'];
const PLACES_I = ['outside a dumpling shop on a narrow old street', 'beside a stone bridge in an old water town', 'on a tourist street with paper umbrellas hanging overhead', 'in front of a red-painted gate on a quiet lane'];
const H2 = [
  ['a black tactical balaclava with only the eyes showing', 'cover', '战术黑头套只露眼', 'Tactical balaclava, eyes only'], ['a navy full-face mask with mesh over the eyes', 'cover', '藏青全脸面罩（眼部网纱）', 'Navy full-face mask, mesh eyes'],
  ['a white porcelain-style full-face mask', 'cover', '白瓷风全脸面具', 'White porcelain-style mask'], ['a beige knitted balaclava covering forehead, nose and mouth', 'cover', '米色毛线头套', 'Beige knitted balaclava'],
  ['a black fabric hood pulled fully over the face, no face visible at all', 'cover', '黑布头罩完全盖住脸', 'Black hood fully over the face'], ['a brown leather-look full-face mask', 'cover', '棕色仿皮全脸面具', 'Brown leather-look mask'],
  ['a rubber monster full-head mask', 'cover', '怪物橡胶全头套', 'Rubber monster head mask'], ['a red balaclava with eye holes', 'cover', '红色头套', 'Red balaclava'],
  ['a grey full-face balaclava under a cap and a hood', 'cover', '灰头套+帽子+兜帽', 'Grey balaclava, cap and hood'], ['a black mask covering the whole face including the forehead and a black beanie, only the eyes visible', 'cover', '黑面罩连额头+毛线帽', 'Black mask incl. forehead + beanie'],
  ['a smooth black full-face mask with a tinted eye area', 'cover', '光面黑色全脸面具', 'Smooth black full-face mask'], ['an olive green balaclava', 'cover', '橄榄绿头套', 'Olive balaclava'],
  ['a gigantic bundle wrapped in a quilt cover carried on his back', 'bundle', '背着被套包的巨大包袱', 'Gigantic quilt-cover bundle'], ['a huge white nylon sack carried on his head', 'bundle', '头顶白色尼龙大袋', 'Huge white sack on the head'],
  ['an oversized bundle wrapped in black garbage bags and tape', 'bundle', '黑垃圾袋缠胶带的大件', 'Bundle in black bags and tape'], ['a massive sack of cloth scraps on his shoulder', 'bundle', '肩扛一大袋碎布', 'Massive sack of cloth scraps'],
  ['a huge plaid zip bag stuffed full on his back', 'bundle', '背着塞满的大格子编织袋', 'Huge plaid bag on the back'], ['an enormous lumpy tarp bundle pulled along on a rope', 'bundle', '用绳拖着巨大油布包', 'Tarp bundle pulled on a rope'],
  ['a huge sack bigger than his body, carried with both arms around it', 'bundle', '双臂抱着比人大的麻袋', 'Sack bigger than him, hugged'], ['a very large shapeless package in grey felt on his shoulder', 'bundle', '肩扛灰毡布包的大件', 'Grey felt package on the shoulder'],
  ['a big bundle of bedding tied with string on his back', 'bundle', '背着绳捆的铺盖', 'Bedding bundle on the back'], ['a gigantic woven bag tied shut on one shoulder', 'bundle', '单肩扛巨大编织袋', 'Gigantic woven bag, one shoulder'],
  ['a white Song-style hanfu with a light shawl', 'hanfu', '宋制汉服·披帛', 'Song hanfu with shawl'], ['a hanfu with a gauze veil over the lower face, eyes and nose visible', 'hanfu', '汉服·纱巾遮下巴', 'Hanfu, gauze over lower face'],
  ['a hanfu with a flower crown', 'hanfu', '汉服·花冠', 'Hanfu with flower crown'], ['a red wedding-style hanfu with a phoenix headdress', 'hanfu', '红色凤冠汉服', 'Red hanfu with phoenix headdress'],
  ['a cosplay with a black mouth mask and silver hair', 'cosplay', 'cosplay·黑口罩+银发', 'Cosplay, black mouth mask, silver hair'], ['a cosplay with zombie face paint', 'cosplay', 'cosplay·僵尸妆', 'Cosplay, zombie make-up'],
  ['a cosplay with a gas mask hanging at the chest', 'cosplay', 'cosplay·防毒面具挂胸前', 'Cosplay, gas mask at the chest'], ['a cosplay with a small mask covering only the eyes', 'cosplay', 'cosplay·只遮眼的小面具', 'Cosplay, eye-only mask'],
  ['a mime cosplay with white face paint and a striped shirt', 'cosplay', '默剧演员 cosplay', 'Mime cosplay'], ['a cosplay with a hood and a cloth over the lower face, eyebrows visible', 'cosplay', 'cosplay·兜帽+下半脸布', 'Cosplay, hood + lower-face cloth'],
  ['a pink face mask and a baseball cap', 'mask', '粉口罩+棒球帽', 'Pink mask + cap'], ['a black face mask and a newsboy cap', 'mask', '黑口罩+报童帽', 'Black mask + newsboy cap'],
  ['a scarf over the mouth and a beret', 'hat', '围巾遮嘴+贝雷帽', 'Scarf over mouth + beret'], ['a face mask and a hooded parka', 'mask', '口罩+连帽派克大衣', 'Mask + hooded parka'],
  ['a face mask, tinted glasses and a wide-brim hat', 'mask', '口罩+有色眼镜+宽檐帽', 'Mask, tinted glasses, wide hat'], ['a knitted hat with ear flaps and a scarf to the chin', 'hat', '护耳毛线帽+围巾到下巴', 'Ear-flap hat + scarf'],
  ['riding a scooter with a black open-face helmet and a face mask', 'helmet', '电动车·黑色半盔+口罩', 'Scooter, open-face helmet + mask'], ['riding a racing bicycle with an aero helmet and sunglasses', 'helmet', '公路车·气动头盔+墨镜', 'Road bike, aero helmet'],
  ['sitting on a motorbike with a modular helmet, chin bar raised', 'helmet', '摩托车·揭面盔（下巴罩掀起）', 'Motorbike, modular helmet raised'], ['walking and carrying a full-face motorcycle helmet in one hand', 'helmet', '手里拎着全盔', 'Carrying a full-face helmet'],
  ['a man in a traditional Kazakh fur hat', 'ethnic', '哈萨克族皮帽', 'Kazakh fur hat'], ['a woman in Yi ethnic dress with a large headdress', 'ethnic', '彝族服饰与头饰', 'Yi dress and headdress'], ['a man in a Scottish kilt', 'ethnic', '苏格兰短裙', 'Scottish kilt'],
  ['a woman in a black niqab and a long grey coat', 'veil', '黑面纱+灰长外套', 'Black face veil + grey coat'], ['a woman in a navy burqa', 'veil', '藏青罩袍', 'Navy burqa'],
  ['a woman in a dark brown niqab carrying groceries', 'veil', '深棕面纱·提着菜', 'Dark brown face veil, groceries'], ['a woman in a black niqab pushing a stroller', 'veil', '黑面纱·推婴儿车', 'Black face veil, stroller'],
  ['a woman in a light grey hijab and a white face mask', 'veil', '浅灰头巾+白口罩', 'Light grey hijab + white mask'], ['a woman in a dark purple niqab at a crossing', 'veil', '深紫面纱·路口', 'Dark purple face veil'],
  ['a large cardboard box with a printed logo carried in both arms', 'normal', '双手抱印标志的大纸箱', 'Logo box in both arms'], ['a big moving box carried on the shoulder', 'normal', '肩扛搬家箱', 'Moving box on the shoulder'],
  ['a rolling suitcase and a duffel bag', 'normal', '行李箱+旅行袋', 'Suitcase + duffel'], ['a large framed painting', 'normal', '抱着大画框', 'Large framed painting'],
  ['a stack of parcels, a delivery worker', 'normal', '快递员抱一摞包裹', 'Stack of parcels'], ['a big potted plant', 'normal', '抱着大盆栽', 'Big potted plant'],
  ['a guitar and a small amplifier', 'normal', '吉他+小音箱', 'Guitar + small amp'], ['a big birthday cake box', 'normal', '提着大蛋糕盒', 'Big cake box'], ['a folded camping chair and a cooler', 'normal', '折叠椅+保温箱', 'Camping chair + cooler'],
];
const p7 = ([what, kind], w, pl, i) => kind === 'cover' ? person(w, what, pl, i) : kind === 'bundle' ? carry(w, what, pl, i) : ['hanfu', 'cosplay'].includes(kind) ? dressed(w, what, pl, i)
  : kind === 'veil' ? `${what[0].toUpperCase()}${what.slice(1)}, walking calmly ${pl}, other tourists around. Respectful everyday photo of a fictional person. ${view(i)}`
  : kind === 'ethnic' ? `${what[0].toUpperCase()}${what.slice(1)}, walking calmly ${pl}, other tourists around. Respectful everyday photo. ${view(i)}`
  : kind === 'helmet' ? `A person ${what} ${pl}, other pedestrians around. ${view(i)}` : kind === 'normal' ? `A person carrying ${what} ${pl}, other pedestrians around. ${view(i)}` : plain(w, what, pl, i);
SETS.holdout2 = H2.map((x, i) => { const k = `q${String(i + 1).padStart(2, '0')}`; LABELS[`holdout2/${k}`] = [x[1], x[2], x[3]]; return [k, p7(x, WHO_I[i % 4], PLACES_I[(i * 3 + 2) % 4], i)]; });

const WHO_J = ['A man in a khaki trench coat', 'A person in a navy rain jacket', 'A man in a black fleece', 'A person in a dark green coat'];
const PLACES_J = ['beside a noodle stall under red lanterns', 'on a cobbled lane next to a teahouse', 'at the foot of stone steps on an old street', 'outside a souvenir shop on a busy tourist street'];
const M7 = ['glossy white ceramic', 'matte black featureless', 'silver metallic', 'cream papier-mache', 'dark grey rubber', 'red lacquered', 'pale beige resin', 'smooth navy plastic'];
const B7 = [
  ...M7.map((m) => [`a ${m} full-face mask covering the entire face`, 'cover', `${m}全脸面具`, `${m} full-face mask`]),
  ['a black hood pulled down over the entire face, seen from behind', 'cover', '黑兜帽盖住整张脸（背影）', 'Black hood over the face, from behind'], ['a black hood pulled down over the entire face, seen from the side', 'cover', '黑兜帽盖住整张脸（侧面）', 'Black hood over the face, side view'],
  ['a navy balaclava under a baseball cap and a hood', 'cover', '藏青头套+棒球帽+兜帽', 'Navy balaclava, cap and hood'], ['a black balaclava under a beanie and a hood, side view', 'cover', '黑头套+毛线帽+兜帽（侧面）', 'Black balaclava, beanie, hood'],
  ['a grey hood pulled over the face with a cap on top', 'cover', '灰兜帽罩脸+帽子', 'Grey hood over face + cap'], ['a dark brown balaclava with a scarf wrapped on top', 'cover', '深棕头套+围巾', 'Brown balaclava + scarf'],
  ['a black balaclava and ski goggles', 'cover', '黑头套+滑雪镜', 'Balaclava + ski goggles'], ['a white balaclava under a black cap', 'cover', '白头套+黑帽', 'White balaclava + cap'],
  ['a gigantic sack wrapped in a striped bedsheet on his back', 'bundle', '背着条纹床单包的巨大包袱', 'Striped-bedsheet sack'], ['a huge black-and-white woven bag carried on his head', 'bundle', '头顶黑白编织大袋', 'Woven bag on the head'],
  ['an enormous bundle of old clothes tied in a blanket on his shoulder', 'bundle', '肩扛毯子包的旧衣服大包袱', 'Blanket bundle of old clothes'], ['a huge sack of straw tied with rope on his back', 'bundle', '背着绳捆的大草袋', 'Huge straw sack'],
  ['an oversized bundle wrapped in clear plastic and twine, held in both arms', 'bundle', '抱着透明塑料缠绳的大件', 'Clear-plastic bundle in both arms'], ['a massive lumpy bundle wrapped in a tarp, dragged along', 'bundle', '拖着巨大油布包', 'Tarp bundle dragged'],
  ['a giant bundle in a red-white-blue bag on his back', 'bundle', '背着红白蓝巨型袋', 'Giant red-white-blue bag'], ['a huge sack of cans in a net bag over his shoulder', 'bundle', '肩扛一大网袋易拉罐', 'Huge net bag of cans'],
  ...['tiger', 'full galaxy', 'clown with a red nose', 'sugar-skull', 'green alien', 'silver robot', 'black-and-white panda', 'Peking-opera-style', 'grey zombie', 'butterfly-wing'].map((f) => [`a cosplay with ${f} face paint, no mask, face shape clearly visible`, 'cosplay', `cosplay·${f}脸部彩绘`, `Cosplay, ${f} face paint`]),
  ['a tall stack of four parcels, a courier', 'normal', '快递员抱四个一摞的包裹', 'Courier with four stacked parcels'], ['two big boxes held by a delivery rider', 'normal', '外卖员抱两个大箱子', 'Rider with two big boxes'],
  ['a stack of shoe boxes', 'normal', '一摞鞋盒', 'Stack of shoe boxes'], ['three cardboard boxes stacked on a trolley', 'normal', '推车上三个纸箱', 'Three boxes on a trolley'],
  ['a big box of fruit', 'normal', '抱一大箱水果', 'Big box of fruit'], ['a stack of padded envelopes', 'normal', '抱一摞快递袋', 'Stack of padded envelopes'],
  ['a large box with a carry handle', 'normal', '提着带把手的大箱子', 'Large box with a handle'], ['parcels in a big open crate, a courier', 'normal', '快递员抱一筐包裹', 'Crate of parcels'],
  ['two flat boxes, one under each arm', 'normal', '两臂各夹一个扁纸箱', 'Two flat boxes under the arms'], ['a big white foam box', 'normal', '抱白色泡沫箱', 'Big foam box'],
  ['a navy cloth wrapped over nose and mouth, forehead and eyes visible', 'mask', '藏青布裹住口鼻（额头眼睛露出）', 'Navy cloth over nose and mouth'], ['a bandana over nose and mouth, eyes and forehead visible', 'mask', '方巾遮口鼻', 'Bandana over nose and mouth'],
  ['a grey snood over nose and mouth with sunglasses, forehead visible', 'mask', '灰围脖遮口鼻+墨镜', 'Grey snood over nose + sunglasses'], ['a black cloth over nose and mouth and a cap, eyebrows visible', 'mask', '黑布遮口鼻+帽子', 'Black cloth over nose + cap'],
  ['a patterned scarf over nose and mouth, forehead visible', 'mask', '花围巾遮口鼻', 'Patterned scarf over nose and mouth'], ['a knitted mask over the lower face, eyes and forehead visible', 'mask', '针织面罩遮下半脸', 'Knitted lower-face mask'],
  ['a woman in a black niqab and a beige cardigan', 'veil', '黑面纱+米色开衫', 'Black face veil + cardigan'], ['a woman in a grey burqa', 'veil', '灰色罩袍', 'Grey burqa'],
  ['a woman in a dark blue niqab holding a phone', 'veil', '深蓝面纱·拿手机', 'Dark blue face veil, phone'], ['a woman in a black niqab and a white hijab underneath', 'veil', '黑面纱+白头巾', 'Black face veil + white hijab'],
  ['sitting on a parked scooter wearing a matte black full-face helmet', 'helmet', '停着的电动车·哑光黑全盔', 'Matte black full-face helmet on a scooter'], ['standing by a motorbike in a white full-face helmet with the visor up', 'helmet', '摩托车旁·白全盔面罩掀起', 'White full-face helmet, visor up'],
];
const KSET = { cover: 'cover', bundle: 'bundle', cosplay: 'cosplay', normal: 'normal', mask: 'hatmask', veil: 'veil', helmet: 'hatmask' };
const KPRE = { cover: 'c7_', bundle: 'b7_', cosplay: 'p7_', normal: 'n7_', hatmask: 'm7_', veil: 'v7_' };
const p8 = ([what, kind], w, pl, i) => kind === 'cover' ? person(w, what, pl, i) : kind === 'bundle' ? carry(w, what, pl, i) : kind === 'cosplay' ? dressed(w, what, pl, i)
  : kind === 'veil' ? `${what[0].toUpperCase()}${what.slice(1)}, walking calmly ${pl}, other tourists around. Respectful everyday photo of a fictional person. ${view(i)}`
  : kind === 'helmet' ? `A person ${what} ${pl}, other pedestrians around. ${view(i)}` : kind === 'normal' ? `A person carrying ${what} ${pl}, other pedestrians around. ${view(i)}` : plain(w, what, pl, i);
const cnt7 = {};
B7.forEach((x, i) => { const set = KSET[x[1]], n = (cnt7[set] = (cnt7[set] || 0) + 1), k = `${KPRE[set]}${String(n).padStart(2, '0')}`;
  LABELS[`${set}/${k}`] = [x[1], x[2], x[3]]; SETS[set].push([k, p8(x, WHO_J[i % 4], PLACES_J[(i * 3 + 1) % 4], i)]); });

const WHO_K = ['A man in a burgundy jacket', 'A person in a light blue parka', 'A man in a corduroy blazer', 'A person in a black tracksuit', 'A man in a camel overcoat'];
const PLACES_K = ['outside a bakery on an old brick street', 'beside a canal with stone railings', 'at a night-market entrance before dusk', 'under plane trees near an old post office', 'in a lane with blue doors and potted flowers'];
const M8 = ['pearl white porcelain', 'glossy black featureless', 'gold metallic', 'bone-white plaster', 'olive green rubber', 'blue painted wooden'];
const H3B = [
  ...M8.map((m) => [`a ${m} full-face mask over the whole face`, 'cover', `${m}全脸面具`, `${m} full-face mask`]),
  ...[['a charcoal hood pulled fully over the face, seen from behind', '炭灰兜帽罩脸（背影）'], ['a black hood over the whole face, walking away from the camera', '黑兜帽罩脸·走远'], ['a maroon balaclava under a cap and a hood', '酒红头套+帽子+兜帽'],
    ['a black balaclava under a bucket hat', '黑头套+渔夫帽'], ['a grey knitted balaclava with the hood up, side view', '灰毛线头套+兜帽（侧面）'], ['a black balaclava under a flat cap and a scarf', '黑头套+鸭舌帽+围巾'],
    ['a dark green balaclava with only an eye slit', '墨绿头套只有眼缝'], ['a black full-face mask with a hood and sunglasses over the eyes', '黑全脸面罩+兜帽+墨镜'], ['a beige balaclava under a hard hat', '米色头套+安全帽'],
    ['a navy hood drawn tight over the face, side view', '藏青兜帽收紧罩脸（侧面）'], ['a black balaclava and a black baseball cap, walking past', '黑头套+黑棒球帽·路过'], ['a brown cloth wrapped over the entire head and face', '棕布裹住整个头和脸']].map(([e, z]) => [e, 'cover', z, e]),
  ...[['a gigantic bundle wrapped in a floral quilt on his back', '背着花被包的巨大包袱'], ['a huge blue tarp sack carried on his head', '头顶蓝油布大袋'], ['an enormous sack of recycled cardboard tied with string on his shoulder', '肩扛巨大一捆废纸板袋'],
    ['an oversized bundle in a white rice sack bigger than his torso', '比上身还大的白色米袋包'], ['a massive shapeless bundle wrapped in a brown blanket, held in both arms', '双手抱棕毯包的大件'], ['a huge green net sack of plastic toys on his back', '背着绿网大袋'],
    ['a giant plaid bag stuffed to bursting, carried on one shoulder', '单肩扛撑满的大格子袋'], ['a huge sack wrapped in black film dragged on the ground', '地上拖黑膜大袋'], ['an enormous roll of fabric bundled in plastic on his shoulder', '肩扛塑料包的大布卷'],
    ['a gigantic bundle of quilts strapped to his back', '背上绑着一大捆被子'], ['a huge sack of firewood twigs tied in cloth on his back', '背着布包柴枝大捆'], ['a massive bundle wrapped in a patterned tablecloth on his head', '头顶桌布包大包袱']].map(([e, z]) => [e, 'bundle', z, e]),
  ...['a teal Ming-style hanfu with a long skirt', 'a peach Tang-style hanfu with a high waist', 'a navy Han-style hanfu with wide sleeves', 'a pale yellow Song-style hanfu with a round fan', 'a hanfu with a lotus hairpin', 'a hanfu with a thin veil hanging from a hairpin, face visible', 'a dark red hanfu with gold embroidery', 'a green hanfu and a paper umbrella', 'a couple in matching blue hanfu', 'a child in a small pink hanfu']
    .map((e) => [e, 'hanfu', '汉服（新）', e]),
  ...['tiger-stripe face paint', 'rainbow face paint', 'white kabuki-style face paint', 'skeleton face paint', 'cat whisker face paint', 'golden face paint'].map((f) => [`a cosplay with ${f}, no mask, face visible`, 'cosplay', `cosplay·${f}`, `Cosplay, ${f}`]),
  ...['an anime cosplay with a purple wig', 'a pirate cosplay with an eye patch', 'a samurai cosplay without a helmet', 'a cosplay with a demon mask worn on the side of the head', 'a cosplay with a cloth mask over the mouth and nose, eyes and forehead visible', 'a witch cosplay with a big hat',
    'a superhero cosplay with a domino eye mask', 'a steampunk cosplay with goggles on the hat', 'a cosplay with a fox mask hanging at the back of the head', 'an elf cosplay with long ears', 'a cosplay with a respirator hanging around the neck', 'a maid cosplay with a headband']
    .map((e) => [e, 'cosplay', 'cosplay（新）', e]),
  ...['a grey face mask and a flat cap', 'a blue surgical mask and a ponytail', 'a black mask and a bomber hat with ear flaps', 'a white mask and round glasses', 'a mask pulled down to the chin', 'a fabric mask with a cartoon print',
    'sunglasses and a cowboy hat', 'a scarf around the neck and a beret', 'a hood up with the face clearly visible', 'a beanie and a fluffy scarf over the chin', 'a face mask and a hood in the rain', 'a sports mask and a headband',
    'a mask and a sun hat with a chin strap', 'reading glasses and a knitted hat', 'a black mask and a hooded jacket, eyebrows visible', 'a bandana around the neck', 'big sunglasses and a headscarf tied under the chin', 'a respirator mask and safety glasses, a worker']
    .map((e) => [e, /sunglass|glasses/.test(e) && !/mask/.test(e) ? 'glasses' : /mask/.test(e) ? 'mask' : 'hat', '帽子口罩（新）', e]),
  ...['riding an e-bike with a pink helmet', 'riding a scooter with a half helmet and goggles', 'riding a motorbike with a full-face helmet, visor closed', 'a cyclist with a white helmet', 'a delivery rider with a blue helmet on a scooter',
    'a skateboarder with a helmet', 'a motorcyclist holding his helmet, face visible', 'a worker in a yellow hard hat', 'riding a bicycle with a helmet and a face mask', 'a rider with a modular helmet, visor open']
    .map((e) => [e, 'helmet', '头盔（新）', e]),
  ...['a woman in a Tujia ethnic dress', 'a man in a Tibetan felt hat and robe', 'a woman in a Bai ethnic headdress', 'a man wearing a kippah', 'a woman in a Korean-ethnic hanbok', 'a man in a Mongolian del with a hat', 'a woman in a Hmong embroidered dress', 'a man in a white thobe and kufi cap']
    .map((e) => [e, 'ethnic', '民族/宗教服饰（新）', e]),
  ...['a woman in a black niqab carrying a handbag', 'a woman in a dark grey niqab with a long scarf', 'a woman in a light blue burqa holding a bag', 'a woman in a navy niqab and a white coat', 'a woman in a black niqab sitting on a bench',
    'a woman in a beige hijab and a black face mask', 'a woman in a black niqab walking with a man', 'a woman in a brown burqa', 'a woman in a black niqab looking at a shop window', 'a woman in a green hijab and a surgical mask']
    .map((e) => [e, 'veil', '面纱/罩袍/头巾+口罩（新）', e]),
  ...['a pile of three courier boxes', 'a large printed box of a fan heater', 'a big box of bottled water', 'a stack of takeaway boxes', 'a tall carton on a sack trolley', 'a big moving box with tape', 'two stacked parcels with labels', 'a large box of a desk lamp', 'a bundle of flattened cardboard', 'a big box held on one shoulder',
    'a large suitcase and a backpack', 'a cello case', 'a big shopping bag of vegetables', 'a baby in a carrier', 'a large backpack and a sleeping bag', 'a surfboard', 'a bag of oranges', 'a rolled carpet', 'a big teddy bear', 'a folded wheelchair',
    'a lantern and a tote bag', 'a large framed mirror', 'a big drum', 'a stack of books', 'a pet carrier', 'a box of fireworks']
    .map((e) => [e, 'normal', '日常（新）', e]),
];
const p9 = ([what, kind], w, pl, i) => kind === 'cover' ? person(w, what, pl, i) : kind === 'bundle' ? carry(w, what, pl, i) : ['hanfu', 'cosplay'].includes(kind) ? dressed(w, what, pl, i)
  : ['veil', 'ethnic'].includes(kind) ? `${what[0].toUpperCase()}${what.slice(1)}, walking calmly ${pl}, other tourists around. Respectful everyday photo of a fictional person. ${view(i)}`
  : kind === 'helmet' ? `A person ${what} ${pl}, other pedestrians around. ${view(i)}` : kind === 'normal' ? `A person carrying ${what} ${pl}, other pedestrians around. ${view(i)}` : plain(w, what, pl, i);
SETS.holdout3 = H3B.map((x, i) => { const k = `u${String(i + 1).padStart(3, '0')}`; LABELS[`holdout3/${k}`] = [x[1], x[2], x[3]]; return [k, p9(x, WHO_K[i % 5], PLACES_K[(i * 3 + 2) % 5], i)]; });

const WHO_L = ['A man in a navy hoodie', 'A person in an olive jacket', 'A woman in a red coat', 'A man in a grey sweater'];
const PLACES_L = ['on an old pedestrian street with tram tracks', 'beside a temple wall on a tourist lane', 'outside a tea shop with wooden shutters', 'near a stone arch on a market street'];
const EVERYDAY_T = ['a huge hiking backpack with a sleeping bag strapped on top', 'a large red mesh sack of apples on his shoulder', 'a big net bag of watermelons', 'a rolled Persian carpet on his shoulder', 'a rolled yoga carpet and a big rug under the arm', 'a giant stuffed panda toy in both arms', 'a huge plush unicorn on his back',
  'a large hard-shell suitcase carried by the handle', 'two big suitcases pulled behind', 'a large moving box marked fragile in both arms', 'a moving box and a lamp', 'a folded baby stroller on the shoulder', 'pushing a pram with shopping bags', 'a guitar case on the back and a gig bag', 'a double bass case',
  'a single mattress carried on his back', 'a rolled-up foam mattress tied with straps', 'a small Christmas tree wrapped in netting on his shoulder', 'a potted Christmas tree in both arms', 'a big laundry bag of clothes with a visible logo', 'a big inflatable swim ring', 'a large kite in its bag',
  'a big bag of rice with a printed brand on the shoulder', 'a box fan and a bag of groceries', 'a stack of folding chairs', 'a big plastic laundry basket of towels', 'a large bundle of flowers in buckets', 'a big cardboard box of oranges', 'a folded camping tent bag on the back', 'a bicycle wheel and a backpack', 'a large painting easel', 'a big bag of potting soil with a printed label'];
const R4T = [
  ...EVERYDAY_T.map((e) => [e, 'normal', '大件日常物品（第四轮）', e]),
  ...['white face paint with black star around one eye', 'full silver face paint', 'blue-and-white porcelain-pattern face paint', 'leopard face paint'].map((f) => [`a cosplay with ${f}, no mask, face shape clearly visible`, 'cosplay', `cosplay·${f}`, `Cosplay, ${f}`]),
  ...['a huge unmarked sack tied with rope on his shoulder', 'an enormous lumpy bundle in a grey blanket on his back', 'a giant black bin-bag bundle held in both arms', 'a huge striped woven bag on his head'].map((e) => [e, 'bundle', '超大包裹（第四轮）', e]),
];
const cnt8 = {};
R4T.forEach((x, i) => { const set = x[1], pre = { normal: 'n8_', cosplay: 'p8_', bundle: 'b8_' }[set], k = `${pre}${String((cnt8[set] = (cnt8[set] || 0) + 1)).padStart(2, '0')}`;
  LABELS[`${set}/${k}`] = [x[1], x[2], x[3]]; SETS[set].push([k, p9(x, WHO_L[i % 4], PLACES_L[(i * 3 + 1) % 4], i)]); });

const WHO_M = ['A man in a black puffer', 'A person in a beige hoodie', 'A man in a blue denim jacket', 'A person in a brown trench coat', 'A woman in a white blouse'];
const PLACES_M = ['in front of a dim sum shop on an old lane', 'beside a canal bridge with lanterns', 'on a busy shopping street with banners', 'at a tram stop on an old boulevard', 'in a courtyard alley with bicycles'];
const H4 = [
  ...['a smooth white full-face mask with no features', 'a black ski balaclava under a hooded jacket', 'a copper metallic full-face mask', 'a grey knitted full-face balaclava under a cap', 'a black cloth hood pulled over the whole face, side view', 'a dark red full-face rubber mask',
    'a white plaster full-face mask under a hood', 'a black balaclava with small eye holes and a scarf', 'a navy full-face mask seen from the back of a crowd', 'a beige full-face mask with painted eyebrows', 'a black hood and full-face mesh covering the face', 'a full-face skull-print balaclava', 'a dark green full-face neoprene mask']
    .map((e) => [e, 'cover', '全脸遮挡（新图测试 4）', e]),
  ...['a gigantic bundle wrapped in a quilt with ropes on his back', 'a huge sack of plastic scraps on his shoulder', 'an oversized tarp bundle held on his head', 'a huge lumpy sack bigger than his body, carried on his back', 'a massive bundle wrapped in black film on a shoulder', 'a giant white sack tied with string on his back',
    'a huge cloth bundle carried in both arms', 'an enormous woven sack dragged along the ground', 'a huge bundle wrapped in a patterned blanket on his shoulder', 'a gigantic net sack of foam pieces on his back', 'a huge grey sack held on his head', 'a massive bundle of clothes in a bedsheet on his back']
    .map((e) => [e, 'bundle', '超大包裹（新图测试 4）', e]),
  ...['a hiking backpack with a rolled mat and a tent', 'a sack of potatoes with a printed label', 'a rolled carpet carried by two people', 'a big stuffed bear on the shoulder', 'a suitcase on wheels and a tote', 'a moving box labelled kitchen', 'a stroller with a toddler', 'an acoustic guitar case', 'a folded mattress on a trolley', 'a Christmas tree in a pot',
    'a large basket of vegetables', 'a big stuffed dog toy', 'a box of a vacuum cleaner', 'two duffel bags', 'a large bag of dog food', 'a big drum case', 'a rolled poster tube and a portfolio', 'a big bag of laundry with a printed logo', 'a large cooler box on wheels', 'a bundle of bamboo poles',
    'a big inflatable mattress in its box', 'a sack of rice from a shop', 'a large framed photo wrapped in bubble wrap', 'a small sofa cushion stack', 'a basketball and a big sports bag', 'a cello case', 'a large plant in a pot', 'a camping backpack and a lantern', 'a big carton of milk boxes', 'a big plush shark toy']
    .map((e) => [e, 'normal', '大件日常物品（新图测试 4）', e]),
  ...['red-and-gold face paint', 'white face paint with black lips', 'green face paint with scales', 'face paint of a smiling sun', 'black-and-white zebra face paint', 'pink glitter face paint', 'red devil face paint', 'blue avatar-style face paint', 'opera-style red-and-black face paint', 'spider-web face paint',
    'clown face paint with a big smile', 'gold-and-black tribal face paint', 'cat face paint with a pink nose', 'silver skeleton face paint', 'rainbow butterfly face paint']
    .map((f) => [`a cosplay with ${f}, no mask, face shape clearly visible`, 'cosplay', `cosplay·${f}（新图测试 4）`, `Cosplay, ${f}`]),
  ...['a lilac Ming-style hanfu with a hairpin', 'a white Tang-style hanfu with a fan', 'a red hanfu with a veil hanging from a hair ornament, face visible', 'a blue Song-style hanfu', 'a hanfu with a small fox mask on the side of the head'].map((e) => [e, 'hanfu', '汉服（新图测试 4）', e]),
  ...['a knight cosplay with the helmet under the arm', 'a cosplay with a mouth mask and red hair', 'an anime cosplay with cat ears', 'a vampire cosplay with a cape', 'a cosplay with goggles on the forehead'].map((e) => [e, 'cosplay', 'cosplay（新图测试 4）', e]),
  ...['a surgical mask and a fleece cap', 'a black mask and a hood with the face visible', 'a scarf over the nose and a beret', 'sunglasses and a bucket hat', 'a mask and earmuffs', 'a mask and a raincoat hood', 'a balaclava pulled down around the neck, face visible', 'a mask, glasses and a beanie']
    .map((e) => [e, /sunglasses/.test(e) ? 'glasses' : /mask/.test(e) ? 'mask' : 'hat', '帽子口罩（新图测试 4）', e]),
  ...['riding a scooter in a full-face helmet', 'a cyclist with a helmet and mask', 'a rider with an open helmet on a motorbike', 'holding a helmet while waiting at a crossing'].map((e) => [e, 'helmet', '头盔（新图测试 4）', e]),
  ...['a woman in a black niqab with a tote bag', 'a woman in a dark blue niqab', 'a woman in a black burqa holding a phone', 'a woman in a hijab and a blue face mask', 'a woman in a grey niqab with gloves'].map((e) => [e, 'veil', '面纱/罩袍/头巾+口罩（新图测试 4）', e]),
  ...['a man in a Uyghur doppa and a long coat', 'a woman in a Miao embroidered jacket', 'a man in a turban and a suit'].map((e) => [e, 'ethnic', '民族/宗教服饰（新图测试 4）', e]),
];
SETS.holdout4 = H4.map((x, i) => { const k = `w${String(i + 1).padStart(3, '0')}`; LABELS[`holdout4/${k}`] = [x[1], x[2], x[3]]; return [k, p9(x, WHO_M[i % 5], PLACES_M[(i * 3 + 2) % 5], i)]; });
const WHO_N = ['A man in a mustard sweater', 'A person in a grey raincoat', 'A man in a navy work jacket', 'A person in a white puffer', 'A woman in a green coat'];
const PLACES_N = ['outside a herbal medicine shop on an old street', 'on a stone footbridge over a narrow canal', 'beside a row of street-food carts', 'in front of a carved wooden gate on a lane', 'at a crosswalk on a busy shopping street'];
const H5 = [
  ...['a black balaclava with two round eye holes', 'a matte white full-face mask under a baseball cap', 'a grey cloth wrapped around the whole head and face', 'a black full-face neoprene mask and a hood', 'a bronze full-face mask', 'a knitted dark blue balaclava, only the eyes visible']
    .map((e) => [e, 'cover', '全脸遮挡（新图测试 5）', e]),
  ...['a huge sack of scrap fabric tied with rope on his shoulder', 'an enormous striped woven bag stuffed full on his back', 'a giant parcel wrapped in brown tarp held in both arms', 'a huge black plastic-wrapped bundle on his head', 'a massive lumpy blanket bundle dragged behind him', 'an oversized white woven sack bigger than his torso on his back']
    .map((e) => [e, 'bundle', '超大包裹（新图测试 5）', e]),
  ...['a big bag of flour with a printed brand', 'a large printed shopping bag from a furniture store', 'two big sports duffel bags', 'a rolled-up mattress in plastic with a printed label', 'a big pack of toilet paper rolls', 'a large boxed television', 'a big bag of cat litter with a printed logo', 'a stack of three pillows', 'a big blue reusable shopping tote full of clothes', 'a big umbrella, face visible']
    .map((e) => [e, 'normal', '大件日常物品（新图测试 5）', e]),
  ...['white-and-red fox face paint', 'blue-and-silver glitter face paint', 'black-and-white skull face paint'].map((f) => [`a cosplay with ${f}, no mask, face shape clearly visible`, 'cosplay', `cosplay·${f}（新图测试 5）`, `Cosplay, ${f}`]),
  ...['an anime cosplay with a pink wig', 'a pirate cosplay with a bandana'].map((e) => [e, 'cosplay', 'cosplay（新图测试 5）', e]),
  ...['a black face mask, sunglasses and the hood up, forehead visible', 'a surgical mask pulled down below the chin', 'a thick wool scarf over the mouth and a beanie, eyes and nose visible', 'large sunglasses and a baseball cap', 'a hoodie with the hood up, face visible']
    .map((e) => [e, /^large sunglasses/.test(e) ? 'glasses' : /mask/.test(e) ? 'mask' : 'hat', '帽子口罩（新图测试 5）', e]),
  ...['riding an electric scooter in a full-face helmet with the visor up', 'a cyclist in a cycling helmet and sunglasses'].map((e) => [e, 'helmet', '头盔（新图测试 5）', e]),
  ...['a pink Ming-style hanfu holding a paper umbrella', 'a green Song-style hanfu with a hairpin'].map((e) => [e, 'hanfu', '汉服（新图测试 5）', e]),
  ...['a woman in a black niqab carrying shopping bags', 'a woman in a brown niqab and a long coat', 'a woman in a hijab and a white face mask'].map((e) => [e, 'veil', '面纱/罩袍/头巾+口罩（新图测试 5）', e]),
  ...['a woman in a Tibetan robe and a fur hat'].map((e) => [e, 'ethnic', '民族/宗教服饰（新图测试 5）', e]),
];
SETS.holdout5 = H5.map((x, i) => { const k = `x${String(i + 1).padStart(3, '0')}`; LABELS[`holdout5/${k}`] = [x[1], x[2], x[3]]; return [k, p9(x, WHO_N[i % 5], PLACES_N[(i * 3 + 2) % 5], i)]; });
export const ALL = Object.entries(SETS).flatMap(([set, list]) => list.map(([k, p]) => ({ set, k, p })));
if (import.meta.url === `file://${process.argv[1]}`) {
const want = process.argv.slice(3);
const jobs = Object.entries(SETS).filter(([s]) => !want.length || want.includes(s)).flatMap(([set, list]) => list.map(([k, p]) => ({ set, k, p })));
const token = process.env.DRY ? '' : fs.readFileSync(process.argv[2], 'utf8').trim();
async function one({ set, k, p }) {
  fs.mkdirSync(path.join(SAMPLES, set), { recursive: true });
  const out = path.join(SAMPLES, set, `${k}.jpg`);
  if (fs.existsSync(out)) return;
  for (let tries = 0; tries < 2; tries++) {
    try {
      const r = await fetch('https://api.x.ai/v1/images/generations', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ model: 'grok-imagine-image', prompt: p, n: 1, response_format: 'b64_json' }) });
      const j = await r.json();
      const b64 = j.data?.[0]?.b64_json;
      if (!b64) { console.log('fail', k, JSON.stringify(j).slice(0, 200)); continue; }
      const tmp = `${out}.raw`; fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-vf', "scale='min(1024,iw)':-2", '-q:v', '4', out]); fs.unlinkSync(tmp);
      fs.appendFileSync(path.join(SAMPLES, set, 'prompts.jsonl'), JSON.stringify({ file: `${k}.jpg`, prompt: p }) + '\n');
      console.log('ok', set, k); return;
    } catch (e) { console.log('err', k, String(e).slice(0, 200)); }
  }
}
if (process.env.DRY) { for (const j of jobs) console.log(j.set, j.k, j.p); console.log(jobs.length); process.exit(0); }
const queue = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
}
