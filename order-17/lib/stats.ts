import ExcelJS from "exceljs";
import type { Order } from "./types.ts";
import { yuan } from "./pricing.ts";

export type Filters = { from?: string; to?: string; mode?: "dine" | "take"; status?: Order["status"]; includeTest?: boolean };

export const scanToKitchen = (o: Order) => (o.scannedAt && o.kitchenAt && o.scanSource !== "link" ? o.kitchenAt - o.scannedAt : null);
export const placeToKitchen = (o: Order) => (o.kitchenAt ? o.kitchenAt - o.placedAt : null);
const pct = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };

export function filterOrders(all: Order[], f: Filters) {
  return all.filter((o) => (f.includeTest || (!o.test && !o.demo)) && (!f.from || o.day >= f.from) && (!f.to || o.day <= f.to) && (!f.mode || o.mode === f.mode) && (!f.status || o.status === f.status));
}

export function timing(list: Order[]) {
  const s2k = list.map(scanToKitchen).filter((x): x is number => x !== null);
  const p2k = list.map(placeToKitchen).filter((x): x is number => x !== null);
  return {
    n: s2k.length, within60: s2k.filter((x) => x <= 60_000).length,
    median: pct(s2k, 50), p90: pct(s2k, 90), max: s2k.length ? Math.max(...s2k) : null,
    pushMedian: pct(p2k, 50), pushMax: p2k.length ? Math.max(...p2k) : null,
    waiting: list.filter((o) => !o.kitchenAt && o.status !== "cancelled").length,
  };
}

export function dashboard(all: Order[], f: Filters) {
  const list = filterOrders(all, f);
  const live = list.filter((o) => o.status !== "cancelled");
  const revenue = live.reduce((s, o) => s + o.total, 0);
  const items = new Map<string, { itemId: string; name: Order["lines"][0]["name"]; qty: number; revenue: number }>();
  for (const o of live) for (const l of o.lines) {
    const r = items.get(l.itemId) ?? { itemId: l.itemId, name: l.name, qty: 0, revenue: 0 };
    r.qty += l.qty; r.revenue += l.lineTotal; items.set(l.itemId, r);
  }
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, n: 0 }));
  for (const o of live) hours[new Date(o.placedAt + 8 * 3600_000).getUTCHours()].n++;
  return {
    orders: live.length, cancelled: list.length - live.length, revenue, avg: live.length ? Math.round(revenue / live.length) : 0,
    dine: live.filter((o) => o.mode === "dine").length, take: live.filter((o) => o.mode === "take").length,
    viaChat: live.filter((o) => o.source !== "tap").length, bigMode: live.filter((o) => o.bigMode).length,
    timing: timing(list),
    items: [...items.values()].sort((a, b) => b.qty - a.qty),
    hours,
    rows: list.slice(-300).reverse().map(publicOrder),
  };
}

export const publicOrder = (o: Order) => {
  const { secret, ...rest } = o;
  return { ...rest, scanToKitchenMs: scanToKitchen(o), placeToKitchenMs: placeToKitchen(o), scanToPlaceMs: o.scannedAt ? o.placedAt - o.scannedAt : null };
};

const cst = (ms: number | null) => (ms ? new Date(ms + 8 * 3600_000).toISOString().replace("T", " ").slice(0, 19) : "");

export async function exportXlsx(all: Order[], f: Filters, lang: "zh" | "en") {
  const zh = lang === "zh";
  const d = dashboard(all, f);
  const list = filterOrders(all, f);
  const wb = new ExcelJS.Workbook();
  const head = (ws: ExcelJS.Worksheet) => {
    const r = ws.getRow(1); r.font = { bold: true }; r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3EDE4" } };
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
  };
  const band = (ws: ExcelJS.Worksheet) => ws.eachRow((row, i) => { if (i > 1 && i % 2 === 0) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFBF8F3" } }; });

  const s = wb.addWorksheet(zh ? "汇总" : "Summary");
  s.columns = [{ header: zh ? "指标" : "Metric", key: "k", width: 30 }, { header: zh ? "数值" : "Value", key: "v", width: 16 }, { header: zh ? "怎么算的" : "How it is worked out", key: "h", width: 60 }];
  const t = d.timing;
  s.addRows([
    { k: zh ? "订单数" : "Orders", v: d.orders, h: zh ? "筛选范围内未取消的订单" : "Orders in range, excluding cancelled" },
    { k: zh ? "营业额（元）" : "Revenue (yuan)", v: d.revenue / 100, h: zh ? "每单金额相加；每单金额 = 菜单单价 × 数量 相加" : "Sum of order totals; each total = menu unit price × quantity, summed" },
    { k: zh ? "客单价（元）" : "Average order (yuan)", v: d.avg / 100, h: zh ? "营业额 ÷ 订单数" : "Revenue ÷ orders" },
    { k: zh ? "堂食 / 打包" : "Dine-in / takeaway", v: `${d.dine} / ${d.take}`, h: "" },
    { k: zh ? "扫码到后厨收单 中位数（秒）" : "Scan to kitchen, median (s)", v: t.median === null ? "" : t.median / 1000, h: zh ? "后厨屏收到时间 − 顾客扫码打开点单页时间（服务器时钟）" : "Kitchen screen receipt time − time the customer opened the page from the QR code (server clock)" },
    { k: zh ? "扫码到后厨收单 ≤60 秒的比例" : "Scan to kitchen within 60 s", v: t.n ? `${t.within60}/${t.n}` : "", h: "" },
  ]);
  s.addRow([]);
  s.addRow([zh ? "菜品" : "Dish", zh ? "份数" : "Qty", zh ? "金额（元）" : "Revenue (yuan)"]).font = { bold: true };
  for (const it of d.items) s.addRow([it.name[lang], it.qty, it.revenue / 100]);
  head(s); s.getColumn(2).numFmt = "0.##";

  const o = wb.addWorksheet(zh ? "订单明细" : "Orders");
  o.columns = [
    { header: zh ? "取餐号" : "No.", key: "no", width: 9 }, { header: zh ? "日期时间" : "Placed at", key: "at", width: 20 },
    { header: zh ? "方式" : "Mode", key: "mode", width: 9 }, { header: zh ? "桌号" : "Table", key: "table", width: 7 },
    { header: zh ? "菜品" : "Items", key: "items", width: 48 }, { header: zh ? "金额（元）" : "Total (yuan)", key: "total", width: 12 },
    { header: zh ? "扫码→后厨（秒）" : "Scan→kitchen (s)", key: "s2k", width: 16 }, { header: zh ? "状态" : "Status", key: "status", width: 10 },
    { header: zh ? "来源" : "Source", key: "src", width: 9 }, { header: zh ? "菜单版本" : "Menu version", key: "mv", width: 12 },
  ];
  const st = { new: zh ? "新单" : "New", cooking: zh ? "制作中" : "Cooking", ready: zh ? "已出餐" : "Ready", done: zh ? "已取餐" : "Picked up", cancelled: zh ? "已取消" : "Cancelled" };
  for (const x of list) o.addRow({
    no: x.no, at: cst(x.placedAt), mode: x.mode === "dine" ? (zh ? "堂食" : "Dine-in") : (zh ? "打包" : "Takeaway"), table: x.table ?? "",
    items: x.lines.map((l) => `${l.name[lang]}(${l.spec[lang]})×${l.qty} @${yuan(l.unitPrice)}`).join("; "), total: x.total / 100,
    s2k: scanToKitchen(x) === null ? "" : Math.round(scanToKitchen(x)! / 100) / 10, status: st[x.status], src: x.source, mv: x.menuVersion,
  });
  head(o); band(o); o.getColumn("total").numFmt = "0.00";
  return Buffer.from(await wb.xlsx.writeBuffer());
}
