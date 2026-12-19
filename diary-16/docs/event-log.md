# 豚豚事件记录格式 `tuntun-eventlog/1`（给 #11 等订单复用）

> Tuntun event-log format. Produced by `lib/negotiate.mjs`, consumed by `lib/voice.mjs`（台词）、`lib/diary.mjs`（日记）、`lib/facts.mjs`（核对）。全部数据虚构；钱是“豚豚钱包”里的演示余额（人民币 ¥，不扣真钱）。

## 怎么用 How to reuse

```js
import { negotiate, cast, validateLog } from './diary-16/lib/negotiate.mjs';
import { SCENARIOS, customScenario } from './diary-16/lib/world.mjs';
import { voiceLog } from './diary-16/lib/voice.mjs';      // 按性格配台词（AI + 检查 + 模板兜底）
import { makeDiary } from './diary-16/lib/diary.mjs';     // 写日记并逐条核对
import { PERSONAS, personaPrompt } from './diary-16/lib/personas.mjs';
import { checkLine } from './diary-16/lib/style-check.mjs';

const sc = SCENARIOS.lunch;                 // 或 customScenario({ food, place, deadline, maxFee, mePersona, helperPersona })
let log = negotiate(sc, []);                // 停在第一个需要主人回答的地方：log.pending = { eventId, kind, data }
log = negotiate(sc, ['yes', 'yes', 'yes']); // 主人按出现顺序回答 → 同样输入永远得到同样的记录（确定性）
validateLog(log);                           // [] = 自洽
const lines = await voiceLog(log, sc);      // { e3: { zh, en, persona, src, check }, ... }
const { diary, check } = await makeDiary(log, sc);
```

`negotiate(scenario, answers, { auto })`：`answers` 是我方主人按顺序的回答（`'yes' | 'no'`）；缺回答时停下并返回 `pending`。`auto: true` 时按场景剧本自动补（只用于生成样例）。

## 顶层 Top level

| 字段 | 类型 | 说明 |
|---|---|---|
| `version` | string | 固定 `tuntun-eventlog/1` |
| `scenario` | string | 场景 id（`lunch` / `latenight` / `breakfast` / `custom`） |
| `date` | string | `YYYY-MM-DD`（虚构） |
| `events` | Event[] | 按时间顺序，见下 |
| `pending` | object \| null | 在等我方主人回答：`{ eventId, kind: 'spend'|'meet'|'receive', data }` |
| `outcome` | string | `pending` / `done` / `failed` / `disputed` |
| `deal` | object \| null | 成交条件（同 `deal` 事件的 data） |
| `answersUsed` | string[] | 实际用到的主人回答 |

## 事件 Event

```json
{ "id": "e8", "seq": 8, "at": "11:37", "actor": "me", "type": "counter", "data": { "to": "h0", "fee": 5, "time": "12:15", "place": "dorm3", "round": 2 } }
```

`actor`：`me`（我的豚豚）、`h0`/`h1`…（对方豚豚）、`owner:me` / `owner:h0`（主人）、`sys`（担保账本）。地点、饭菜用 `lib/world.mjs` 里的 key（`dorm3`、`reganmian`…），钱一律是整数**元（¥）**，从“豚豚钱包”付，是演示余额，不接真实支付。

| type | actor | data | 含义 |
|---|---|---|---|
| `say` | owner:me | `text{zh,en}` | 主人说的那句话 |
| `task` | me | `food, foodPrice, from, place, deadline, maxFee` | 记下要办的事 |
| `ask` | me | `to, food, from, place, time, fee` | 向对方豚豚开价（上限的 60%，向上取整） |
| `filter` | hX | `ok, reasons[]` | 对方豚豚先看**它主人事先设好的空闲时间和能去的地点**（不打扰主人）；`reasons: [{code:'busy', freeFrom, freeTo} | {code:'place'} | {code:'off'}]` |
| `decline` | hX / me | `to, reasons[]` | 婉拒：`busy` / `floor{minFee}` / `no_deal{maxFee}` |
| `ask_owner` | me / hX | `who, kind, …` | 问主人：`accept_job`（对方）、`spend{fee,foodPrice,total}`、`meet{time,place}`、`receive{total}` |
| `owner_reply` | owner:me / owner:hX | `who, ref, kind, decision: 'yes'|'no', simulated?` | 主人的回答；对方主人的回答是按预设模拟的（`simulated: true`） |
| `counter` | me / hX | `to, fee, time, place, round, why?, mode?` | 还价；`why: 'owner_no'`（主人嫌贵回去再砍 ¥1）、`'no_meet'`（主人不想见面 → `mode:'drop'` 放在约定地点） |
| `accept` | me / hX | `to, fee, time, place, mode?` | 答应 |
| `end_try` | me | `to` | 放弃这位，找下一位 |
| `deal` | me | `helper, person, persona, fee, foodPrice, total, time, place, mode, food, rounds` | 成交；`total = fee + foodPrice` |
| `freeze` | sys | `amount, from` | 从豚豚钱包先冻结这笔钱（还没给对方；可对接 #13 的担保账本） |
| `deliver` | hX | `place, mode, time` | 送到 |
| `release` | sys | `amount, to, fee, foodPrice` | 主人确认收到后付给对方 |
| `dispute` | sys | `amount` | 主人说没收到：钱继续冻结，转人工 |
| `end` | sys | `outcome` | 结束 |

## 保证 Guarantees（`validateLog` 检查，单元测试覆盖）

- `seq`、`id` 连续；`at` 不倒流。
- 每个 `owner_reply.ref` 都指向一个 `ask_owner`。
- 成交前一定有我方主人对 `spend` 的 `yes`；见面前一定问过 `meet`（不想见面就改成 `drop`）。
- `deal.total = fee + foodPrice = freeze.amount = release.amount`。
- 金额一律是 ¥；日记或台词里出现“积分”、美元 $ 这类别的单位，会被 `lib/facts.mjs` 判为记错；“¥5 / 5元 / 5块 / 五块钱”都认得。

## 事实核对 Fact checking

`lib/facts.mjs` 的 `eventFacts(e)` 定义每个事件“带着”哪些事实（金额、时间、地点、饭菜、人名、主人决定）；`keyFacts(log)` 是日记必须写到的那些；`checkDiary(diary, log)` 返回 `{ keyTotal, covered, missing[], wrong[], invented[] }`。日记每段用 `refs: ['e7','e8']` 说明它讲的是哪几个事件，核对器据此判断“数字放错了步骤”（记错）还是“记录里根本没有”（编造）。

日记最上面的“结果那一行”（`diary.headline`，由 `lib/diary.mjs` 的 `diaryHeadline(log)` 用代码从记录生成，不经过 AI）也一起核对：它引用整条记录，里面的饭菜、帮忙的同学、送到时间、地点、一共多少钱、跑腿费、比上限省了多少，都必须对得上。汇总性质的句子（标题、结果那一行、结尾）不能替正文“补写”关键事实：正文漏了某一步，就算结果那一行写了同一个数，也照样算漏写。
