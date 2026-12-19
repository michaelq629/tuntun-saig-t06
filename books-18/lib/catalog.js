import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MENU_FILE = fileURLToPath(new URL('../seed/menu.json', import.meta.url));
export const MENU = JSON.parse(readFileSync(MENU_FILE, 'utf8'));

const SALE_UNITS = {
  'set-solo': '份', 'set-duo': '份', 'add-yuzi': '份', 'add-noodle': '份', 'lu-egg': '个', 'lotus-sandwich': '份',
  'lu-lotus': '份', shaomai: '份', cucumber: '份', 'egg-wine': '碗', 'seaweed-soup': '碗', 'mung-bean': '杯', 'soy-milk': '杯',
};

const SALE_ALIASES = {
  'set-solo': ['一人套餐', '单人套餐', '一人餐', '单人餐'],
  'set-duo': ['双人套餐', '两人套餐', '二人套餐', '双人餐', '两人餐'],
  'yuzi-zhajiang': ['鱼籽炸酱面', '鱼子炸酱面', '鱼仔炸酱面', '鱼籽炸面', '炸酱面', '招牌面', '招牌'],
  'double-yuzi': ['双份鱼籽炸酱面', '双份鱼子炸酱面', '双份鱼籽', '双份鱼子', '双份炸酱面', '双份'],
  'beef-yuzi': ['牛肉鱼籽炸酱面', '牛肉鱼子炸酱面', '牛肉炸酱面', '牛肉面'],
  'reganmian-yuzi': ['鱼籽热干面', '鱼子热干面', '热干面', '热干'],
  'plain-zhajiang': ['素炸酱面', '素炸面', '素面', '素的炸酱面'],
  'add-yuzi': ['加一份鱼籽酱', '加鱼籽酱', '加鱼子酱', '加鱼籽', '加鱼子', '加酱'],
  'add-noodle': ['加面', '加一份面'],
  'lu-egg': ['卤蛋', '滷蛋', '卤鸡蛋'],
  'lotus-sandwich': ['炸藕夹', '藕夹', '炸藕盒', '藕盒', '炸偶夹', '偶夹'],
  'lu-lotus': ['卤藕片', '卤藕', '藕片', '卤偶片'],
  shaomai: ['糯米烧麦', '糯米烧卖', '烧麦', '烧卖'],
  cucumber: ['拍黄瓜', '凉拌黄瓜', '黄瓜'],
  'egg-wine': ['蛋酒', '米酒蛋', '鸡蛋米酒'],
  'seaweed-soup': ['紫菜蛋花汤', '紫菜汤', '蛋花汤'],
  'mung-bean': ['绿豆汤', '绿豆沙'],
  'soy-milk': ['豆浆', '豆奶'],
};

export const SALE_ITEMS = MENU.items.map((item) => ({
  id: item.id,
  cat: item.cat,
  name: item.name,
  specs: item.specs.map((spec) => ({ id: spec.id, name: spec.name, price: spec.price })),
  unit: SALE_UNITS[item.id] ?? '碗',
  aliases: SALE_ALIASES[item.id] ?? [item.name.zh],
}));

export const INGREDIENTS = [
  { id: 'noodle', name: { zh: '碱水面', en: 'Alkaline noodles' }, aliases: ['碱水面', '碱面', '生面', '面条', '鲜面', '面'], units: ['斤'], refPrice: 300 },
  { id: 'roe', name: { zh: '鱼籽', en: 'Fish roe' }, aliases: ['鱼籽', '鱼子', '鱼仔'], units: ['斤'], refPrice: 2800 },
  { id: 'pork', name: { zh: '猪肉末', en: 'Minced pork' }, aliases: ['猪肉末', '肉末', '猪肉', '肉馅', '前腿肉'], units: ['斤'], refPrice: 1600 },
  { id: 'beef', name: { zh: '牛肉', en: 'Beef' }, aliases: ['牛腱子', '牛腱', '牛肉'], units: ['斤'], refPrice: 4000 },
  { id: 'egg', name: { zh: '鸡蛋', en: 'Eggs' }, aliases: ['鸡蛋', '土鸡蛋', '蛋'], units: ['斤', '个', '箱', '板'], refPrice: 550, refUnit: '斤' },
  { id: 'lotus', name: { zh: '莲藕', en: 'Lotus root' }, aliases: ['莲藕', '藕'], units: ['斤'], refPrice: 450 },
  { id: 'cucumber', name: { zh: '黄瓜', en: 'Cucumbers' }, aliases: ['黄瓜'], units: ['斤'], refPrice: 350 },
  { id: 'rice', name: { zh: '糯米', en: 'Glutinous rice' }, aliases: ['糯米', '江米'], units: ['斤', '袋'], refPrice: 400, refUnit: '斤' },
  { id: 'mung', name: { zh: '绿豆', en: 'Mung beans' }, aliases: ['绿豆'], units: ['斤', '袋'], refPrice: 650, refUnit: '斤' },
  { id: 'soy', name: { zh: '黄豆', en: 'Soybeans' }, aliases: ['黄豆', '大豆'], units: ['斤', '袋'], refPrice: 400, refUnit: '斤' },
  { id: 'seaweed', name: { zh: '紫菜', en: 'Laver seaweed' }, aliases: ['紫菜'], units: ['斤', '包', '袋'], refPrice: 3000, refUnit: '斤' },
  { id: 'sesame', name: { zh: '芝麻酱', en: 'Sesame paste' }, aliases: ['芝麻酱', '麻酱'], units: ['斤', '瓶', '桶'], refPrice: 1500, refUnit: '斤' },
  { id: 'mushroom', name: { zh: '香菇', en: 'Shiitake' }, aliases: ['香菇', '蘑菇'], units: ['斤'], refPrice: 1200 },
  { id: 'tofu', name: { zh: '豆干', en: 'Dried tofu' }, aliases: ['豆干', '豆腐干'], units: ['斤'], refPrice: 800 },
  { id: 'ricewine', name: { zh: '米酒', en: 'Rice wine' }, aliases: ['米酒', '酒酿', '甜酒'], units: ['斤', '瓶', '桶'], refPrice: 600, refUnit: '斤' },
  { id: 'scallion', name: { zh: '香葱', en: 'Scallions' }, aliases: ['香葱', '葱花', '小葱', '葱'], units: ['斤', '把'], refPrice: 500, refUnit: '斤' },
  { id: 'oil', name: { zh: '菜籽油', en: 'Rapeseed oil' }, aliases: ['菜籽油', '食用油', '菜油', '油'], units: ['斤', '桶', '瓶'], refPrice: 900, refUnit: '斤' },
  { id: 'box', name: { zh: '打包盒', en: 'Takeaway boxes' }, aliases: ['打包盒', '餐盒', '外卖盒', '饭盒', '盒子'], units: ['个', '箱', '包', '条'], refPrice: 40, refUnit: '个' },
  { id: 'gas', name: { zh: '燃气', en: 'Gas cylinder' }, aliases: ['煤气罐', '液化气', '燃气', '煤气', '气罐'], units: ['罐', '瓶'], refPrice: 13000, refUnit: '罐' },
  { id: 'flour', name: { zh: '面粉', en: 'Flour' }, aliases: ['面粉', '白面粉', '中筋面粉', '高筋面粉'], units: ['斤', '袋'], refPrice: 250, refUnit: '斤' },
];

export const DEFAULT_PURCHASE_UNIT = Object.fromEntries(INGREDIENTS.map((i) => [i.id, i.units[0]]));

export const saleItemById = (id) => SALE_ITEMS.find((item) => item.id === id) ?? null;
export const ingredientById = (id) => INGREDIENTS.find((item) => item.id === id) ?? null;

function aliasIndex(items) {
  return items
    .flatMap((item) => [item.name.zh, ...item.aliases].map((alias) => ({ alias, item })))
    .sort((a, b) => b.alias.length - a.alias.length);
}
const SALE_INDEX = aliasIndex(SALE_ITEMS);
const INGREDIENT_INDEX = aliasIndex(INGREDIENTS);

function findAll(text, index) {
  const hits = [];
  const taken = new Array(text.length).fill(false);
  for (const { alias, item } of index) {
    let from = 0;
    while (true) {
      const at = text.indexOf(alias, from);
      if (at < 0) break;
      const span = taken.slice(at, at + alias.length);
      if (!span.some(Boolean)) {
        for (let i = at; i < at + alias.length; i++) taken[i] = true;
        hits.push({ item, alias, index: at });
      }
      from = at + 1;
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

export const findSaleItems = (text) => findAll(text, SALE_INDEX);
export const findIngredients = (text) => findAll(text, INGREDIENT_INDEX);

export function resolveName(kind, name) {
  const text = String(name ?? '').trim();
  if (!text) return null;
  const index = kind === 'sale' ? SALE_INDEX : INGREDIENT_INDEX;
  const exact = index.find((entry) => entry.alias === text);
  if (exact) return exact.item;
  const contained = findAll(text, index);
  return contained.length === 1 ? contained[0].item : contained[0]?.item ?? null;
}

const SPEC_WORDS = { 小碗: 's', 小份: 's', 小的: 's', 大碗: 'l', 大份: 'l', 大的: 'l' };
export function findSpec(text) {
  for (const [word, spec] of Object.entries(SPEC_WORDS)) if (text.includes(word)) return spec;
  return null;
}

export function specOf(item, specId) {
  if (!item) return null;
  if (item.specs.length === 1) return item.specs[0];
  return item.specs.find((spec) => spec.id === specId) ?? null;
}

export const DEFAULT_SPEC = 's';
