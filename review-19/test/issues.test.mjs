import { test } from "node:test";
import assert from "node:assert/strict";
import { issueTags, weeklyThemes, maskText } from "../lib/issues.mjs";

test("问题标签：坨/凉/慢/洒/备注/贵 各归其类", () => {
  assert.deepEqual(issueTags("面条全坨成一坨了，酱也是凉的"), ["taste", "delivery"]);
  assert.deepEqual(issueTags("真是太棒了呢，等了一个半小时，收到一碗凉透的面"), ["slow", "delivery"]);
  assert.deepEqual(issueTags("包装破了，酱洒在袋子里"), ["packaging"]);
  assert.deepEqual(issueTags("备注了不要香菜还是放了，而且面量明显比上次少"), ["portion", "service"]);
  assert.deepEqual(issueTags("价格涨了四块"), ["price"]);
  assert.ok(issueTags("吃完拉肚子").includes("safety"));
});

test("问题标签：否定说法和菜名不误判", () => {
  assert.deepEqual(issueTags("炸酱咸香不齁，一点不腥"), []);
  assert.deepEqual(issueTags("配凉拌黄瓜刚好，酸梅汤很解腻"), []);
});

test("顾客信息在页面上打码：手机号留头尾、地址和姓名打星", () => {
  const masked = maskText("我是住在锦江花园3栋2单元的王女士，电话139 1234 5678");
  assert.ok(!/锦江花园|1234/.test(masked));
  assert.ok(masked.includes("139****5678"));
  assert.ok(masked.includes("王**"));
  assert.equal(maskText("送到隔壁小区了"), "送到隔壁小区了");
});

const NOW = Date.parse("2026-12-19T04:00:00Z");
const at = (daysAgo) => new Date(NOW - daysAgo * 86400000).toISOString();
const review = (id, label, text, daysAgo = 1) => ({ id, stars: label === "好评" ? 5 : 2, label, text, textMasked: text, textEn: "", arrivedAt: at(daysAgo) });

test("本周主题：按次数排，食品安全永远第一，只数不满意的评价", () => {
  const th = weeklyThemes([
    review("1", "差评", "面坨了"), review("2", "中评", "到手有点坨"), review("3", "差评", "面都坨成一团"),
    review("4", "中评", "炸酱偏咸"), review("5", "差评", "吃出一根头发"),
    review("6", "好评", "没想到外卖的面能不坨"), review("7", "差评", "面坨了", 9),
  ], NOW);
  assert.equal(th.complaints[0].key, "safety");
  assert.equal(th.complaints[1].key, "soggy");
  assert.equal(th.complaints[1].count, 3);
  assert.ok(th.complaints[1].action_zh.includes("分装"));
  assert.ok(th.complaints[1].examples.length <= 2);
  assert.equal(th.total, 6);
});

test("本周主题：没人抱怨时为空", () => {
  assert.deepEqual(weeklyThemes([review("1", "好评", "鱼籽给得足")], NOW).complaints, []);
});
