export const PREP_ITEMS = [
  { id: 'noodle', name: { zh: '面', en: 'Noodles' }, unit: { zh: '份', en: 'portions' }, rawPerUnit: 0.3, rawUnit: { zh: '斤', en: 'jin' }, main: true },
  { id: 'roeSauce', name: { zh: '鱼籽酱', en: 'Fish-roe sauce' }, unit: { zh: '份', en: 'portions' }, main: true },
  { id: 'egg', name: { zh: '卤蛋', en: 'Braised eggs' }, unit: { zh: '个', en: 'eggs' }, main: true },
  { id: 'lotusSandwich', name: { zh: '藕夹', en: 'Lotus sandwiches' }, unit: { zh: '份', en: 'portions' }, main: true },
  { id: 'eggWine', name: { zh: '蛋酒', en: 'Egg rice-wine' }, unit: { zh: '碗', en: 'bowls' }, main: true, hot: true },
  { id: 'beef', name: { zh: '卤牛肉', en: 'Braised beef' }, unit: { zh: '份', en: 'portions' } },
  { id: 'plainSauce', name: { zh: '素酱', en: 'Vegetable sauce' }, unit: { zh: '份', en: 'portions' } },
  { id: 'luLotus', name: { zh: '卤藕片', en: 'Braised lotus' }, unit: { zh: '份', en: 'portions' } },
  { id: 'shaomai', name: { zh: '烧麦', en: 'Shaomai' }, unit: { zh: '个', en: 'pieces' } },
  { id: 'cucumber', name: { zh: '拍黄瓜', en: 'Smashed cucumber' }, unit: { zh: '份', en: 'portions' } },
  { id: 'seaweedSoup', name: { zh: '紫菜蛋花汤', en: 'Seaweed egg soup' }, unit: { zh: '碗', en: 'bowls' }, hot: true },
  { id: 'soyMilk', name: { zh: '豆浆', en: 'Soy milk' }, unit: { zh: '杯', en: 'cups' }, hot: true },
  { id: 'mungBean', name: { zh: '绿豆汤', en: 'Mung bean soup' }, unit: { zh: '杯', en: 'cups' }, cold: true },
];

export const RECIPES = {
  'set-solo': { noodle: 1, roeSauce: 1, egg: 1, seaweedSoup: 1 },
  'set-duo': { noodle: 2, roeSauce: 2, lotusSandwich: 1, eggWine: 2 },
  'yuzi-zhajiang': { noodle: 1, roeSauce: 1 },
  'double-yuzi': { noodle: 1, roeSauce: 2 },
  'beef-yuzi': { noodle: 1, roeSauce: 1, beef: 1 },
  'reganmian-yuzi': { noodle: 1, roeSauce: 0.5 },
  'plain-zhajiang': { noodle: 1, plainSauce: 1 },
  'add-yuzi': { roeSauce: 1 },
  'add-noodle': { noodle: 0.5 },
  'lu-egg': { egg: 1 },
  'lotus-sandwich': { lotusSandwich: 1 },
  'lu-lotus': { luLotus: 1 },
  shaomai: { shaomai: 2 },
  cucumber: { cucumber: 1 },
  'egg-wine': { eggWine: 1 },
  'seaweed-soup': { seaweedSoup: 1 },
  'mung-bean': { mungBean: 1 },
  'soy-milk': { soyMilk: 1 },
};

export function portionsFor(saleLines) {
  const totals = {};
  for (const line of saleLines) {
    if (line.kind !== 'sale') continue;
    for (const [prep, per] of Object.entries(RECIPES[line.itemId] ?? {})) totals[prep] = (totals[prep] ?? 0) + per * line.qty;
  }
  return totals;
}
