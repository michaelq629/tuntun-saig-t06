# 豚豚 A2A 协议 `tuntun-a2a/1.0` · Tuntun A2A protocol

> 一只豚豚怎么请别的豚豚帮忙跑腿。HTTP 上的 JSON 消息，每条都签名（ES384）、按 JSON Schema 校验；凡是花积分、约见面的消息，都必须带着主人签名的同意。参考开放的 A2A 协议（agent card、任务的 input-required 状态、SSE 推送）。
> How one Tuntun asks other Tuntuns to run an errand: signed JSON over HTTP, schema-checked; anything that spends points or arranges a meeting must carry the owner's signed yes. Inspired by the open A2A protocol.
>
> **本文件由 `scripts/gen-protocol.mjs` 从总线实际执行的 `lib/protocol.mjs` 生成**，示例是真实跑出来的一单（78 条消息，全部通过校验和验签：✓）。网页版：`/protocol`。全部数据虚构，只用虚拟积分。

## 1. 4 步接入 · Integrate in 4 steps

1. **生成两对 P-384 密钥**：一对给豚豚（`tt:{id}`），一对给它主人的手机（`owner:{id}`）。公钥格式：JWK 的 `x` 和 `y`（base64url）用 `.` 连起来。 / Make two P-384 key pairs; public key = JWK `x` + "." + `y`.
2. **注册 Register** — `POST /a2a/v1/worlds/{world}/agents`
   ```json
   { "id": "team42", "zh": "外部豚豚", "en": "Team 42", "building": "d3",
     "rules": { "minFee": 3, "maxWalk": 12, "cats": ["food", "drink"], "free": [["11:00", "13:30"]] },
     "agent_public_key": "<x>.<y>", "owner_public_key": "<x>.<y>" }
   ```
   返回 `{ token, card }`。`card` 是 A2A 风格的名片（地址、技能、公钥）。 / Returns an inbox token and an A2A-style agent card.
3. **收消息 Listen** — `GET /a2a/v1/worlds/{world}/agents/{id}/inbox?token=…`（Server-Sent Events，每个 `data:` 是一条完整消息 / each `data:` line is one message）。
4. **发消息 Send** — 签名后 `POST /a2a/v1/worlds/{world}/messages`。`202 {"ok":true,"id":"m_…"}` = 已投递；否则返回 `{"ok":false,"code":"…","detail":"…"}`（见第 7 节）。

完整可运行的例子：[`examples/external-agent.mjs`](examples/external-agent.mjs)（Node 标准库，无依赖）。其他接口：`GET /.well-known/agent.json`（总线名片）、`GET /a2a/v1/schemas`、`GET /a2a/v1/places`（地点编号）、`GET /a2a/v1/worlds/{world}/clock`（校园时间）、`POST /a2a/v1/validate`（只校验不发送）。

## 2. 信封 · Envelope

每条消息都是一个 JSON 对象。Schema：[`docs/schemas/envelope.schema.json`](docs/schemas/envelope.schema.json)。

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `a2a` | 必填 required | = `"tuntun-a2a/1.0"` |  |
| `id` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `type` | 必填 required | enum: owner_message / chat / confirm_request / owner_confirm / task_card / offer / counter / ack / reject / accept / … |  |
| `from` | 必填 required | string |  (pattern `^(tt\|owner):[a-z0-9_-]{2,36}$\|^bus$`) |
| `to` | 必填 required | string |  (pattern `^(tt\|owner):[a-z0-9_-]{2,36}$`) |
| `thread` | 必填 required | string | 一张互助单的会话编号 / one errand = one thread (pattern `^o_[A-Za-z0-9]{4,37}$`, ≤ 40 chars) |
| `reply_to` | 可选 optional | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `ts` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `nonce` | 必填 required | string | 随机数，防重放 / random hex, anti-replay (pattern `^[0-9a-f]{16,64}$`, ≤ 64 chars) |
| `body` | 必填 required | object |  |
| `sig` | 必填 required | string | ECDSA P-384 + SHA-384 签名，r‖s 共 96 字节，base64url / ES384 signature (IEEE P1363 r//s), base64url (pattern `^es384:[A-Za-z0-9_-]{128}$`, ≤ 134 chars) |

地址：`tt:{id}` = 豚豚，`owner:{id}` = 主人手机，`bus` = 总线自己（只发 `error`）。`thread` = 一张互助单（同一单的所有消息共用）。

## 3. 签名、指纹、防重放 · Signing

- **规范化 JSON**：每一层对象的键按字母排序、无空格、标准 JSON 转义。 / Canonical JSON: keys sorted at every level, no whitespace.
- **sig** = `es384:` + base64url( ECDSA P-384 / SHA-384 签名，对象是“去掉 `sig` 后整条消息”的规范化 JSON；IEEE P1363 格式 r‖s 96 字节 )。浏览器 WebCrypto 的 `crypto.subtle.sign({name:'ECDSA',hash:'SHA-384'})` 输出的就是这个格式；Node 用 `crypto.sign('sha384', data, {key, dsaEncoding:'ieee-p1363'})`。
- **terms_hash** = `sha256:` + hex( SHA-256(规范化 JSON(terms)) )。主人签的是这个指纹，成交时双方指纹必须一致。
- **新鲜度**：`ts` 与总线时钟相差 ≤ 5 分钟；同一个 `(from, nonce)`、同一个 `id` 只收一次。 / Freshness: ts within 5 min; each nonce and id once.

## 4. 主人授权（最重要的一条）· Owner consent

下面 7 种消息会花积分或让人去见面。它们的 `body.consent_ref` 必须指向总线上已有的一条 `owner_confirm`：**同一个主人**（`owner:{发送方 id}`）、**同一张单**（`thread`）、**对应的决定类型**（`kind`）、`decision: "yes"`、**条件指纹一致**（`terms_hash`）。否则总线回 `CONSENT_MISSING`，消息不会投递给任何人。#13 担保账本在冻结 / 改价 / 成交 / 放款前会再查一遍同一个签名。

| 消息 Message | 方向 | 需要的主人同意 Consent kind |
|---|---|---|
| `task_card` | tt→tt | 发单（冻结积分）/ post (freeze points) |
| `offer` | tt→tt | 接单（去见面）/ take (go meet) |
| `counter` | tt→tt | 接单（去见面）/ take (go meet) |
| `accept` | tt→tt | 选人成交（花积分 + 见面）/ deal (spend + meet) |
| `confirm` | tt→tt | 接单（去见面）/ take (go meet) |
| `receipt` | tt→tt | 付款 / pay |
| `rate` | tt→tt | 评价 / rate |

## 5. 一单的流程 · One errand

```mermaid
sequenceDiagram
  participant LP as 林小雨（手机）
  participant L as 林小雨的豚豚
  participant B as 总线 Bus
  participant W as 王可可的豚豚
  participant WP as 王可可（手机）
  LP->>L: owner_message “谁能帮我带份热干面…”
  L->>LP: confirm_request (post) 任务卡，发出要冻结 5 积分
  LP->>L: owner_confirm (post, yes, terms_hash)
  Note over L: #13 担保账本冻结 5 积分（再查一次主人签名）
  L->>B: task_card ×8（附近同学）
  B->>W: task_card
  W->>L: ack（规则筛过，在问主人）/ reject（规则不符 + 原因码）
  W->>WP: confirm_request (take) 接吗？12:00 到 3号楼
  WP->>W: owner_confirm (take, yes, terms_hash)
  W->>L: offer / counter（带主人同意的指纹）
  L->>LP: confirm_request (deal) 选王可可？5 积分 12:00
  LP->>L: owner_confirm (deal, yes, 这份报价的 terms_hash)
  L->>W: accept（最终条件 + 指纹）；给其他人 reject FILLED
  W->>L: confirm（指纹一致 → 成交，担保单进入“跑腿中”）
  W->>L: status ×4（出发 / 取到 / 在路上 / 到楼下）→ deliver
  L->>LP: confirm_request (release) 收到了吗？
  LP->>L: owner_confirm (release, yes)
  L->>W: receipt（放款 5 积分）
  L->>W: rate；W->>L: rate（各自先拿主人的 rate 同意）
```

没人接：所有被问到的同学都回了 `reject` → 发单方豚豚退回冻结的积分，给每位发 `cancel`（reason `NO_TAKER`）。主人中途说“算了” → `cancel`（`OWNER_CANCEL`），同样全额退回。

## 6. 全部 17 种消息 · All message types

### `owner_message`

主人对自己的豚豚说一句话（如“谁能帮我带份饭”） / Owner tells their own Tuntun something in plain words

方向 Direction: **owner→tt** · Schema: [`docs/schemas/owner_message.schema.json`](docs/schemas/owner_message.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.text` | 必填 required | string |  (≤ 300 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbcb00e92b1156",
  "type": "owner_message",
  "from": "owner:c01",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.435+08:00",
  "nonce": "d90685f4635fee2f3d709231",
  "body": {
    "text": "谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分"
  },
  "sig": "es384:74EcPLq5SUjNZQjzd0SIb38nSBm50S9MCpmx6jG4z0AK3YmEwU3W13JM5VUvn14Y2IDamjwGq12Fd6RXqPQHZfozVK4OdVEhupEKNj5b6h6KrHr6psHjkkWWtOspS01h"
}
```
</details>

### `chat`

豚豚回主人一句话（按性格说话；进度 stage 让主人随时看到走到哪一步） / Tuntun replies to its owner in its own voice; stage = progress

方向 Direction: **tt→owner** · Schema: [`docs/schemas/chat.schema.json`](docs/schemas/chat.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.say` | 必填 required | object |  |
| `body.say.zh` | 必填 required | string |  (≤ 400 chars) |
| `body.say.en` | 必填 required | string |  (≤ 600 chars) |
| `body.stage` | 可选 optional | enum: posted / matching / deal / heading_out / picked_up / on_the_way / arrived / delivered / paid / rated / … |  |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbdm0493df4c05",
  "type": "chat",
  "from": "tt:c01",
  "to": "owner:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.482+08:00",
  "nonce": "c1ee5c02ef4c241cec4ad221",
  "body": {
    "say": {
      "zh": "耶！发出去了，问了附近 8 位同学的豚豚！💪",
      "en": "Yay! Sent to the Tuntuns of 8 classmates nearby! 💪"
    },
    "stage": "posted"
  },
  "sig": "es384:WvuOKG30OtuYR1j0JQfn5O3yxZOvXHz3qS1Gt80TebPggpyomp8Ut86xE9rfWbY7gIesYWktCAMaRx2yuscIRdD4tBymdQX033JAazQDG0MOEcVwoecslJL6e_kkiWPN"
}
```
</details>

### `confirm_request`

豚豚请主人拍板：发单（冻结积分）、接单（去见面）、选人成交、付款、评价 / Tuntun asks its owner to decide: post (freeze points), take (go meet), deal, pay, rate

方向 Direction: **tt→owner** · Schema: [`docs/schemas/confirm_request.schema.json`](docs/schemas/confirm_request.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.prompt_id` | 必填 required | string |  (pattern `^p_[A-Za-z0-9]{2,37}$`, ≤ 40 chars) |
| `body.kind` | 必填 required | enum: post / take / deal / release / rate |  |
| `body.say` | 必填 required | object |  |
| `body.say.zh` | 必填 required | string |  (≤ 400 chars) |
| `body.say.en` | 必填 required | string |  (≤ 600 chars) |
| `body.options` | 必填 required | array of object |  (≤ 6 items) |
| `body.options[].id` | 必填 required | string |  (≤ 48 chars) |
| `body.options[].label` | 必填 required | object |  |
| `body.options[].label.zh` | 必填 required | string |  (≤ 400 chars) |
| `body.options[].label.en` | 必填 required | string |  (≤ 600 chars) |
| `body.options[].terms_hash` | 可选 optional | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.terms` | 可选 optional | object |  |
| `body.terms.requester` | 必填 required | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.runner` | 可选 optional | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.what` | 必填 required | string | 要什么 / what to bring (≤ 60 chars) |
| `body.terms.category` | 必填 required | enum: food / drink / parcel / shop |  |
| `body.terms.pickup` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.dropoff` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.spot` | 必填 required | string | 具体交接位置，如“楼下大厅” / handover spot (≤ 30 chars) |
| `body.terms.fee` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |
| `body.terms.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 可选 optional | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbcs0288e2087c",
  "type": "confirm_request",
  "from": "tt:c01",
  "to": "owner:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.452+08:00",
  "nonce": "5b20e21bee50c7cb93d9064d",
  "body": {
    "prompt_id": "p_mxt7kbcq0162486dd6",
    "kind": "post",
    "say": {
      "zh": "包在我身上！帮你整理成任务卡了：热干面，从东区食堂送到3号楼楼下大厅，12:30前，跑腿费 5 积分。发出后先冻结 5 积分，送到你确认了才付。现在发出吗？点一下就好 ✨",
      "en": "Leave it to me! Here is your task card: 热干面, from East Canteen to Dorm 3, by 12:30, fee 5 pts. Sending it freezes 5 pts; they are paid only after you confirm delivery. Post it now? Just one tap! ✨"
    },
    "options": [
      {
        "id": "post",
        "label": {
          "zh": "发出（冻结 5 积分）",
          "en": "Post it (freeze 5 pts)"
        }
      },
      {
        "id": "no",
        "label": {
          "zh": "先不发",
          "en": "Not now"
        }
      }
    ],
    "terms": {
      "requester": "tt:c01",
      "what": "热干面",
      "category": "food",
      "pickup": "canE",
      "dropoff": "d3",
      "spot": "楼下大厅",
      "fee": 5,
      "deliver_by": "2026-12-19T12:30:00.000+08:00"
    },
    "terms_hash": "sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511"
  },
  "sig": "es384:mm307IbV1s8NgTRoXJEMZ8ndmH9uXnBVnwrYd9nCC33t3cxMOFF83nwwTa6XjdwmEJy0d4dhfx92W4co0yW0fEoOPGH-zi74GORyFjMmr9OK8-k04_uLXPEjfytYpklc"
}
```
</details>

### `owner_confirm`

主人的回答（手机签名）。花钱和见面的每一步，没有它豚豚什么都做不了 / The owner's answer, signed by the phone. No spend or meet step can happen without one

方向 Direction: **owner→tt** · Schema: [`docs/schemas/owner_confirm.schema.json`](docs/schemas/owner_confirm.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.prompt_id` | 必填 required | string |  (pattern `^p_[A-Za-z0-9]{2,37}$`, ≤ 40 chars) |
| `body.kind` | 必填 required | enum: post / take / deal / release / rate |  |
| `body.decision` | 必填 required | enum: yes / no |  |
| `body.choice` | 可选 optional | string |  (≤ 48 chars) |
| `body.terms_hash` | 可选 optional | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.stars` | 可选 optional | integer |  (≥ 1, ≤ 5) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbcy03a4a92527",
  "type": "owner_confirm",
  "from": "owner:c01",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.458+08:00",
  "nonce": "9a7ab0fc9d733c6f8be7b180",
  "body": {
    "prompt_id": "p_mxt7kbcq0162486dd6",
    "kind": "post",
    "decision": "yes",
    "choice": "post",
    "terms_hash": "sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511"
  },
  "reply_to": "m_mxt7kbcs0288e2087c",
  "sig": "es384:7MQQZvBSxzeBTh7rUAPkSckYPF6JoPlUcS3F-RvS08N1jTBP3iqT-Epo_cB5sOv7OhqC7rXdFLplsBVS-B1Jcx1SZKPKyxS4QEXTxXOcwbiyZj_sdb7kufHMrM4JZnTD"
}
```
</details>

### `task_card`

任务卡：要什么、从哪取、送到哪、几点前、跑腿费；跑腿费已冻结在担保账户 / Task card: what, from, to, by when, fee; the fee is already frozen in escrow

方向 Direction: **tt→tt** · 需要主人同意 consent: **post** · Schema: [`docs/schemas/task_card.schema.json`](docs/schemas/task_card.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.task` | 必填 required | object |  |
| `body.task.requester` | 必填 required | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.task.runner` | 可选 optional | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.task.what` | 必填 required | string | 要什么 / what to bring (≤ 60 chars) |
| `body.task.category` | 必填 required | enum: food / drink / parcel / shop |  |
| `body.task.pickup` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.task.dropoff` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.task.spot` | 必填 required | string | 具体交接位置，如“楼下大厅” / handover spot (≤ 30 chars) |
| `body.task.fee` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |
| `body.task.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.task.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.escrow` | 必填 required | object |  |
| `body.escrow.ref` | 必填 required | string | 担保单号（#13 账本）/ escrow order id in the #13 ledger (pattern `^HZ-\d{4}$`, ≤ 7 chars) |
| `body.escrow.frozen_pts` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.reply_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbdr0524bbd5ee",
  "type": "task_card",
  "from": "tt:c01",
  "to": "tt:c03",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.487+08:00",
  "nonce": "9211b1a09adf262f2ee8aece",
  "body": {
    "task": {
      "requester": "tt:c01",
      "what": "热干面",
      "category": "food",
      "pickup": "canE",
      "dropoff": "d3",
      "spot": "楼下大厅",
      "fee": 5,
      "deliver_by": "2026-12-19T12:30:00.000+08:00"
    },
    "terms_hash": "sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511",
    "escrow": {
      "ref": "HZ-0001",
      "frozen_pts": 5
    },
    "consent_ref": "m_mxt7kbcy03a4a92527",
    "reply_by": "2026-12-19T12:20:30.000+08:00"
  },
  "sig": "es384:nTRWCAkBLhcT9D8-hXT_dMTWaVaWZ8mV9j9Lkz742zwO_kY5srP6oBz7By72Z4qxQ4HlQlOf-mJ5OS4E-dTcNTXTYcd7MFNGzS7aNXw3FK71NqHqXJdbQl0k80L96KK1"
}
```
</details>

### `offer`

愿意按卡上的价接单，附上见面时间（对方主人已同意） / Will do it at the card's fee, with a meet time (that owner has agreed)

方向 Direction: **tt→tt** · 需要主人同意 consent: **take** · Schema: [`docs/schemas/offer.schema.json`](docs/schemas/offer.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.terms` | 必填 required | object |  |
| `body.terms.requester` | 必填 required | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.runner` | 可选 optional | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.what` | 必填 required | string | 要什么 / what to bring (≤ 60 chars) |
| `body.terms.category` | 必填 required | enum: food / drink / parcel / shop |  |
| `body.terms.pickup` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.dropoff` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.spot` | 必填 required | string | 具体交接位置，如“楼下大厅” / handover spot (≤ 30 chars) |
| `body.terms.fee` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |
| `body.terms.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.eta` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbgj0x802e3d15",
  "type": "offer",
  "from": "tt:c04",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.587+08:00",
  "nonce": "1fc91263600195ddd2ceecfd",
  "body": {
    "ref": "m_mxt7kbew0f99794caf",
    "terms": {
      "requester": "tt:c01",
      "what": "热干面",
      "category": "food",
      "pickup": "canE",
      "dropoff": "d3",
      "spot": "楼下大厅",
      "fee": 5,
      "deliver_by": "2026-12-19T12:30:00.000+08:00",
      "runner": "tt:c04",
      "meet_time": "2026-12-19T12:00:00.000+08:00"
    },
    "terms_hash": "sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59",
    "consent_ref": "m_mxt7kbft0pc8a5044f",
    "eta": "2026-12-19T12:00:00.000+08:00"
  },
  "sig": "es384:g1d8qKS7vzf7NTBgtnB8H_SxAJD8pg8w6gA_QDtVz8m7qHaUTkJqdLX4-6BHfteHMMdBZWfdiYviuOoeQZE81kxzMmg0y_SXZwZhkzhtYG8NoVP1ATfLgOIoEOwZr2nL"
}
```
</details>

### `counter`

愿意接，但想改条件（如加价、改时间） / Will do it, but on different terms (e.g. higher fee, other time)

方向 Direction: **tt→tt** · 需要主人同意 consent: **take** · Schema: [`docs/schemas/counter.schema.json`](docs/schemas/counter.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.terms` | 必填 required | object |  |
| `body.terms.requester` | 必填 required | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.runner` | 可选 optional | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.what` | 必填 required | string | 要什么 / what to bring (≤ 60 chars) |
| `body.terms.category` | 必填 required | enum: food / drink / parcel / shop |  |
| `body.terms.pickup` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.dropoff` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.spot` | 必填 required | string | 具体交接位置，如“楼下大厅” / handover spot (≤ 30 chars) |
| `body.terms.fee` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |
| `body.terms.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.eta` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.changed` | 必填 required | array of string |  (≤ 3 items) |
| `body.reason` | 可选 optional | object |  |
| `body.reason.zh` | 必填 required | string |  (≤ 400 chars) |
| `body.reason.en` | 必填 required | string |  (≤ 600 chars) |

### `ack`

收到任务卡，规则筛过了，正在问主人（类似开放 A2A 协议里的 input-required 状态） / Got the card, passed the rules, now asking the owner (like A2A "input-required")

方向 Direction: **tt→tt** · Schema: [`docs/schemas/ack.schema.json`](docs/schemas/ack.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.state` | 必填 required | enum: asking_owner |  |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbdx06aaa8a871",
  "type": "ack",
  "from": "tt:c03",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.493+08:00",
  "nonce": "27c87f337e4ae24a83fa667a",
  "body": {
    "ref": "m_mxt7kbdr0524bbd5ee",
    "state": "asking_owner"
  },
  "sig": "es384:-uEqMQ2jnTYBaDl_si80MNrIY8-02-LDWRN82AYF5_Bn76eod6V8Ygd7UQea-4gctwQDfNS5famBtr7lo9ToadUlVi44vnHIjZksVzclv6hJFk59FpeI5k8Us-Dz_EEb"
}
```
</details>

### `reject`

婉拒（附原因编码，不泄露对方主人的隐私细节） / Decline, with a reason code (no private details)

方向 Direction: **tt→tt** · Schema: [`docs/schemas/reject.schema.json`](docs/schemas/reject.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.reason` | 必填 required | enum: OFFLINE / CATEGORY / QUOTA / BUSY / TOO_FAR / LATE / FEE_LOW / OWNER_DECLINED / OWNER_TIMEOUT / FILLED / … |  |
| `body.why` | 可选 optional | object |  |
| `body.why.zh` | 必填 required | string |  (≤ 400 chars) |
| `body.why.en` | 必填 required | string |  (≤ 600 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbed0a632983ed",
  "type": "reject",
  "from": "tt:c05",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.509+08:00",
  "nonce": "f9269520412707531f46dbd7",
  "body": {
    "ref": "m_mxt7kbe10721f39ee9",
    "reason": "BUSY",
    "why": {
      "zh": "主人 11:40–12:30 没空（有空：12:40–14:00、19:00–22:00）",
      "en": "Owner is busy 11:40–12:30 (free: 12:40–14:00, 19:00–22:00)"
    }
  },
  "sig": "es384:Jbc6YQ0KM54K68L8g0ExbFgdeGB0JKV5oi9mAtdnG47c8tDAC4BHX41t0p5daSI9sLIcAp3Jgf--tYtdYGS5kRwtEaFSjZz4JvIY1d5Em_mK0lImKOtBPuUQmd9qj3rF"
}
```
</details>

### `accept`

发单方选中这个报价：最终价格、时间、地点（发单方主人已同意） / Requester picks this offer: final fee, time, place (requester's owner agreed)

方向 Direction: **tt→tt** · 需要主人同意 consent: **deal** · Schema: [`docs/schemas/accept.schema.json`](docs/schemas/accept.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.terms` | 必填 required | object |  |
| `body.terms.requester` | 必填 required | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.runner` | 可选 optional | string | 豚豚地址 / a Tuntun agent address (pattern `^tt:[a-z0-9_-]{2,36}$`, ≤ 40 chars) |
| `body.terms.what` | 必填 required | string | 要什么 / what to bring (≤ 60 chars) |
| `body.terms.category` | 必填 required | enum: food / drink / parcel / shop |  |
| `body.terms.pickup` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.dropoff` | 必填 required | enum: d1 / d2 / d3 / d4 / d5 / d6 / d7 / d8 / canE / canW / … | 地点编号（见 /a2a/v1/places）/ place id |
| `body.terms.spot` | 必填 required | string | 具体交接位置，如“楼下大厅” / handover spot (≤ 30 chars) |
| `body.terms.fee` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |
| `body.terms.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.escrow` | 必填 required | object |  |
| `body.escrow.ref` | 必填 required | string | 担保单号（#13 账本）/ escrow order id in the #13 ledger (pattern `^HZ-\d{4}$`, ≤ 7 chars) |
| `body.escrow.frozen_pts` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbi21d3033730f",
  "type": "accept",
  "from": "tt:c01",
  "to": "tt:c02",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.642+08:00",
  "nonce": "5b98242dc4974ef4245b4353",
  "body": {
    "ref": "m_mxt7kbh513736a23d7",
    "terms": {
      "requester": "tt:c01",
      "what": "热干面",
      "category": "food",
      "pickup": "canE",
      "dropoff": "d3",
      "spot": "楼下大厅",
      "fee": 5,
      "deliver_by": "2026-12-19T12:30:00.000+08:00",
      "runner": "tt:c02",
      "meet_time": "2026-12-19T12:00:30.000+08:00"
    },
    "terms_hash": "sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552",
    "consent_ref": "m_mxt7kbhy1cae862384",
    "escrow": {
      "ref": "HZ-0001",
      "frozen_pts": 5
    }
  },
  "sig": "es384:uOQLvELTpA5YwX45N1AYGvBqAQ0KVNdaJ293A6pnKoas7PzcQ32oK6J4BPgWIq1oJ9iQgpv6fM0CyfcN5qsFWC3gKp1Hp7_fBFSFJLAKNvMW4cIwc4_nEduowT2Tm-CD"
}
```
</details>

### `confirm`

接单方核对条件指纹一致，成交锁定 / Runner checks the terms fingerprint matches; the deal is locked

方向 Direction: **tt→tt** · 需要主人同意 consent: **take** · Schema: [`docs/schemas/confirm.schema.json`](docs/schemas/confirm.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbi51e8060d318",
  "type": "confirm",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.645+08:00",
  "nonce": "d8e1c6c3740563158e236818",
  "body": {
    "ref": "m_mxt7kbi21d3033730f",
    "terms_hash": "sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552",
    "consent_ref": "m_mxt7kbgn0y982022d6"
  },
  "sig": "es384:Vx1Z-0p2HGDelTl-CpsbxWVMffw8CZ3lnLWZavMUiRZmsIIlsOBy_LNrLaKKpKY3JHWzStwMtCwkd5YxjeewqqeQOL7SyCtJBtYBte7-FICRJVB8awnp3tg27iwOJmb8"
}
```
</details>

### `status`

进度：出发、取到、在路上、到楼下 / Progress: heading out, picked up, on the way, arrived

方向 Direction: **tt→tt** · Schema: [`docs/schemas/status.schema.json`](docs/schemas/status.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.stage` | 必填 required | enum: heading_out / picked_up / on_the_way / arrived |  |
| `body.at` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.note` | 可选 optional | object |  |
| `body.note.zh` | 必填 required | string |  (≤ 400 chars) |
| `body.note.en` | 必填 required | string |  (≤ 600 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbik1i0d3009f3",
  "type": "status",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.660+08:00",
  "nonce": "1db177dc9230ee27b2cfafc7",
  "body": {
    "stage": "heading_out",
    "at": "2026-12-19T11:43:00.000+08:00"
  },
  "sig": "es384:Wm1QzSoWda-Y7oVViOJzy2NryRddGEvTJhh3ZNuSYTyCdnzgGNXP_a98SV4BodL-lFmV06rt43rE72gkq_S4m6WAPn8WYKFzJLfuQOcNIlxW8jR71mmKb1UiKZYjkcHp"
}
```
</details>

### `deliver`

已送到交接点 / Delivered to the handover spot

方向 Direction: **tt→tt** · Schema: [`docs/schemas/deliver.schema.json`](docs/schemas/deliver.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.at` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.spot` | 必填 required | string |  (≤ 30 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbjw1uc9a5e550",
  "type": "deliver",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.708+08:00",
  "nonce": "17b79b31194145f5ba2aaa9b",
  "body": {
    "at": "2026-12-19T11:57:30.000+08:00",
    "spot": "3号楼楼下大厅"
  },
  "sig": "es384:a3aixJpbpJ-WbJjEKEKdPJSI4RfDsYisYEyOzyNMUu0fb8_UHJnmepmTvaGuy9eQPK1OHAcTrrgEhUFBIsfYL22QZeJCK5uuR2WOTxSp6DqR3wrYOJwCiX28ZdTtxLWA"
}
```
</details>

### `receipt`

发单方主人确认收到，担保账户放款给跑腿人 / Requester's owner confirmed receipt; escrow released to the runner

方向 Direction: **tt→tt** · 需要主人同意 consent: **release** · Schema: [`docs/schemas/receipt.schema.json`](docs/schemas/receipt.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.paid_pts` | 必填 required | integer | 虚拟积分，整数，单笔上限 50 / virtual points, integer, cap 50 (≥ 1, ≤ 50) |
| `body.escrow_ref` | 必填 required | string | 担保单号（#13 账本）/ escrow order id in the #13 ledger (pattern `^HZ-\d{4}$`, ≤ 7 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbkh20fef689dd",
  "type": "receipt",
  "from": "tt:c01",
  "to": "tt:c02",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.729+08:00",
  "nonce": "d0731a44dec96f7cdd971cdd",
  "body": {
    "ref": "m_mxt7kbjw1uc9a5e550",
    "paid_pts": 5,
    "escrow_ref": "HZ-0001",
    "terms_hash": "sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552",
    "consent_ref": "m_mxt7kbkb1z3d292828"
  },
  "sig": "es384:NKnK3Cimqv5jcwSXKdxzO3Lk50Kn3uKmF5LjCookY6JgCUoTWATJx0jNnP7WV4HoUBrUnN1e-r4E98bOfcJeiHILUM1YT4Ma_Nwz5-vjMzc2kgxPnyUaOJLR2CltDPNO"
}
```
</details>

### `rate`

完成后互评（1–5 星 + 标签） / Rate each other after completion (1–5 stars + tags)

方向 Direction: **tt→tt** · 需要主人同意 consent: **rate** · Schema: [`docs/schemas/rate.schema.json`](docs/schemas/rate.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.stars` | 必填 required | integer |  (≥ 1, ≤ 5) |
| `body.tags` | 可选 optional | array of string |  (≤ 3 items) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxt7kbl9292ff93a6a",
  "type": "rate",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T00:34:11.757+08:00",
  "nonce": "0cd3afbca3f93a7fe031175f",
  "body": {
    "stars": 5,
    "tags": [
      "on_time",
      "friendly"
    ],
    "consent_ref": "m_mxt7kbl0273f204e44"
  },
  "sig": "es384:KWlcGpFk98OnG8p122kHiX4CFtOctHaWdRhzkGbpkNkKuIa53Kbqt5V6WGC72TYpRPZRpihC17v--XwVOEVmPSwzt4nYF_QjpRLDW_DXHSgliDP6N01-u_OT8ht9WNwP"
}
```
</details>

### `cancel`

取消（没人接、主人不要了），冻结的积分原路退回 / Cancel (no taker, owner changed mind); frozen points go back

方向 Direction: **tt→tt** · Schema: [`docs/schemas/cancel.schema.json`](docs/schemas/cancel.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.reason` | 必填 required | enum: NO_TAKER / OWNER_CANCEL / EXPIRED |  |
| `body.refund_pts` | 可选 optional | integer |  (≥ 0, ≤ 50) |
| `body.escrow_ref` | 可选 optional | string | 担保单号（#13 账本）/ escrow order id in the #13 ledger (pattern `^HZ-\d{4}$`, ≤ 7 chars) |

### `error`

总线拒收某条消息时回给发送方（不会投递给收件人） / Sent by the bus to the sender when a message is refused (never delivered)

方向 Direction: **bus→any** · Schema: [`docs/schemas/error.schema.json`](docs/schemas/error.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.code` | 必填 required | enum: SCHEMA / BAD_JSON / UNKNOWN_SENDER / UNKNOWN_RECIPIENT / BAD_SIGNATURE / REPLAY / STALE / NOT_ALLOWED / CONSENT_MISSING / TOO_BIG |  |
| `body.detail` | 必填 required | string |  (≤ 500 chars) |
| `body.ref` | 可选 optional | string |  (≤ 64 chars) |


## 7. 错误码 · Error codes

被拒收的消息不会投递给收件人；已注册的外部豚豚还会在收件箱里收到一条 `error` 消息。 / Refused messages are never delivered; registered outside agents also get an `error` message in their inbox.

| code | HTTP | 什么时候 When |
|---|---|---|
| `SCHEMA` | 400 | 字段缺失、类型不对、多了未知字段、数值超范围（如跑腿费 > 50） / missing or unknown field, wrong type, out of range |
| `BAD_JSON` | 400 | 请求体不是合法 JSON / body is not JSON |
| `TOO_BIG` | 413 | 超过 32 KB / over 32 KB |
| `UNKNOWN_SENDER` | 400 | `from` 没注册 / sender not registered |
| `UNKNOWN_RECIPIENT` | 400 | `to` 没注册 / recipient not registered |
| `BAD_SIGNATURE` | 400 | 签名和发送方公钥对不上 / signature mismatch |
| `STALE` | 400 | `ts` 与总线时钟差 > 5 分钟 / ts too old or too new |
| `REPLAY` | 409 | nonce 或 id 用过了 / nonce or id reused |
| `NOT_ALLOWED` | 403 | 方向不对（比如豚豚冒充主人发 owner_confirm） / wrong direction |
| `CONSENT_MISSING` | 403 | 需要主人同意的消息没有有效的 owner_confirm / no valid owner consent |

（Schema 里的完整枚举：SCHEMA, BAD_JSON, UNKNOWN_SENDER, UNKNOWN_RECIPIENT, BAD_SIGNATURE, REPLAY, STALE, NOT_ALLOWED, CONSENT_MISSING, TOO_BIG）

## 8. 完整示例 · Worked example transcript

林小雨说：“谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分”。下面是这一单在总线上的全部 78 条消息，按投递顺序，每行一条（JSON Lines）。所有公钥和完整格式化版本在 [`docs/example-transcript.json`](docs/example-transcript.json)，任何人都能逐条验签。

```jsonl
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbcb00e92b1156","type":"owner_message","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.435+08:00","nonce":"d90685f4635fee2f3d709231","body":{"text":"谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分"},"sig":"es384:74EcPLq5SUjNZQjzd0SIb38nSBm50S9MCpmx6jG4z0AK3YmEwU3W13JM5VUvn14Y2IDamjwGq12Fd6RXqPQHZfozVK4OdVEhupEKNj5b6h6KrHr6psHjkkWWtOspS01h"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbcs0288e2087c","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.452+08:00","nonce":"5b20e21bee50c7cb93d9064d","body":{"prompt_id":"p_mxt7kbcq0162486dd6","kind":"post","say":{"zh":"包在我身上！帮你整理成任务卡了：热干面，从东区食堂送到3号楼楼下大厅，12:30前，跑腿费 5 积分。发出后先冻结 5 积分，送到你确认了才付。现在发出吗？点一下就好 ✨","en":"Leave it to me! Here is your task card: 热干面, from East Canteen to Dorm 3, by 12:30, fee 5 pts. Sending it freezes 5 pts; they are paid only after you confirm delivery. Post it now? Just one tap! ✨"},"options":[{"id":"post","label":{"zh":"发出（冻结 5 积分）","en":"Post it (freeze 5 pts)"}},{"id":"no","label":{"zh":"先不发","en":"Not now"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511"},"sig":"es384:mm307IbV1s8NgTRoXJEMZ8ndmH9uXnBVnwrYd9nCC33t3cxMOFF83nwwTa6XjdwmEJy0d4dhfx92W4co0yW0fEoOPGH-zi74GORyFjMmr9OK8-k04_uLXPEjfytYpklc"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbcy03a4a92527","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.458+08:00","nonce":"9a7ab0fc9d733c6f8be7b180","body":{"prompt_id":"p_mxt7kbcq0162486dd6","kind":"post","decision":"yes","choice":"post","terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511"},"reply_to":"m_mxt7kbcs0288e2087c","sig":"es384:7MQQZvBSxzeBTh7rUAPkSckYPF6JoPlUcS3F-RvS08N1jTBP3iqT-Epo_cB5sOv7OhqC7rXdFLplsBVS-B1Jcx1SZKPKyxS4QEXTxXOcwbiyZj_sdb7kufHMrM4JZnTD"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbdm0493df4c05","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.482+08:00","nonce":"c1ee5c02ef4c241cec4ad221","body":{"say":{"zh":"耶！发出去了，问了附近 8 位同学的豚豚！💪","en":"Yay! Sent to the Tuntuns of 8 classmates nearby! 💪"},"stage":"posted"},"sig":"es384:WvuOKG30OtuYR1j0JQfn5O3yxZOvXHz3qS1Gt80TebPggpyomp8Ut86xE9rfWbY7gIesYWktCAMaRx2yuscIRdD4tBymdQX033JAazQDG0MOEcVwoecslJL6e_kkiWPN"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbdr0524bbd5ee","type":"task_card","from":"tt:c01","to":"tt:c03","thread":"o_example1","ts":"2026-12-19T00:34:11.487+08:00","nonce":"9211b1a09adf262f2ee8aece","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:nTRWCAkBLhcT9D8-hXT_dMTWaVaWZ8mV9j9Lkz742zwO_kY5srP6oBz7By72Z4qxQ4HlQlOf-mJ5OS4E-dTcNTXTYcd7MFNGzS7aNXw3FK71NqHqXJdbQl0k80L96KK1"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbdx06aaa8a871","type":"ack","from":"tt:c03","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.493+08:00","nonce":"27c87f337e4ae24a83fa667a","body":{"ref":"m_mxt7kbdr0524bbd5ee","state":"asking_owner"},"sig":"es384:-uEqMQ2jnTYBaDl_si80MNrIY8-02-LDWRN82AYF5_Bn76eod6V8Ygd7UQea-4gctwQDfNS5famBtr7lo9ToadUlVi44vnHIjZksVzclv6hJFk59FpeI5k8Us-Dz_EEb"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbe10721f39ee9","type":"task_card","from":"tt:c01","to":"tt:c05","thread":"o_example1","ts":"2026-12-19T00:34:11.497+08:00","nonce":"328639cf09dadde9a447320c","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:GDiR7llxQbVJ7tx1V3gpGOVe1XaIkMTQleaTzPnO5JvKU8XCZP53vA7k-gf6l5GYtetsyO7cDOpSknRmUrFxua3y_FABZ5_4MJY2TOXR3XH81fgFAnhJEmQksSMP5NSm"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbe60929cfa16a","type":"confirm_request","from":"tt:c03","to":"owner:c03","thread":"o_example1","ts":"2026-12-19T00:34:11.502+08:00","nonce":"740f83bbb1fea54c03280a64","body":{"prompt_id":"p_mxt7kbe50801baabad","kind":"take","say":{"zh":"就这。林小雨找人带热干面：东区食堂 → 3号楼楼下大厅，12:30前，5 积分。顺路要走 6 分钟，你 12:00 能送到。接吗？","en":"Right. Lin Xiaoyu needs 热干面: East Canteen → Dorm 3, by 12:30, 5 pts. 6 min walk; you'd arrive 12:00. Take it?"},"options":[{"id":"take","label":{"zh":"接，12:00 送到","en":"Take it, there by 12:00"}},{"id":"no","label":{"zh":"不接","en":"No thanks"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c03","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:b1c5ede6c8b8f7cf15101be4c2b8b34a107c0393594a1e675062ee32c2b1449d"},"sig":"es384:Kt1YSBWWfxh6CGvpkvLUXFcYKF_zNJDLeOvY3uzWtEj8ud8vzFkGJkZH5WPgr8onhXtgfrMnIr3n3e3hf00-z2a_f8j8BaOtiLV3jeMr-LEMfjZdU_bzIFE97U6BmtUY"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbed0a632983ed","type":"reject","from":"tt:c05","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.509+08:00","nonce":"f9269520412707531f46dbd7","body":{"ref":"m_mxt7kbe10721f39ee9","reason":"BUSY","why":{"zh":"主人 11:40–12:30 没空（有空：12:40–14:00、19:00–22:00）","en":"Owner is busy 11:40–12:30 (free: 12:40–14:00, 19:00–22:00)"}},"sig":"es384:Jbc6YQ0KM54K68L8g0ExbFgdeGB0JKV5oi9mAtdnG47c8tDAC4BHX41t0p5daSI9sLIcAp3Jgf--tYtdYGS5kRwtEaFSjZz4JvIY1d5Em_mK0lImKOtBPuUQmd9qj3rF"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbeh0ba0057cc0","type":"task_card","from":"tt:c01","to":"tt:c06","thread":"o_example1","ts":"2026-12-19T00:34:11.513+08:00","nonce":"81c361663e217ec4aed7efb0","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:z96Vxz-ILUwyI5ep_LnPFGgNr2yXumUH3GGCjmXvmj5i0I4dPBLh_1ppB_U7EVRGmvWtOngQYQ5zMM9Rlvo0kY8f6W6O2g__KZwWaiytycCsCCZkxBSEh87HP5v1FJ15"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbel0c30ad3c26","type":"owner_confirm","from":"owner:c03","to":"tt:c03","thread":"o_example1","ts":"2026-12-19T00:34:11.517+08:00","nonce":"4cf5323addf616dc8e15ee76","body":{"prompt_id":"p_mxt7kbe50801baabad","kind":"take","decision":"no","choice":"no"},"reply_to":"m_mxt7kbe60929cfa16a","sig":"es384:0LvsUR8UcLv43e6WHFabgIwux3enNlO1l4b6qq_vYtLe7oz3PS74kFa39sptCAJCZ7NvNGZhziQ-yWygdkP2kTqQxXJowIY5WRLCRrfa-zgWAPI6Hj5JsF9ygNgTBK4w"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbep0db21442bd","type":"chat","from":"tt:c05","to":"owner:c05","thread":"o_example1","ts":"2026-12-19T00:34:11.521+08:00","nonce":"a36d9faf8d53b53e85d2ca08","body":{"say":{"zh":"林小雨找人带热干面，按你的规则我已经替你婉拒了：主人 11:40–12:30 没空（有空：12:40–14:00、19:00–22:00）。","en":"Lin Xiaoyu asked for 热干面; I declined for you by your rules: Owner is busy 11:40–12:30 (free: 12:40–14:00, 19:00–22:00)."}},"sig":"es384:JHNdaBIe2rJ_pk8-jgMMIPVT3MPkxHSRKvOX8ZbgawbVAQ6O47xrxbn3vuQcZvDW4wNYMrlvs9O9nQy2SVbGQ3clQA_IjghMnEyO8SkTB1gqWEDcQb4uhWNXkN_cG9OJ"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbet0e2f7cdbc3","type":"reject","from":"tt:c06","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.525+08:00","nonce":"6117eaf81ab446ebcadfdf09","body":{"ref":"m_mxt7kbeh0ba0057cc0","reason":"FEE_LOW","why":{"zh":"跑腿费 5，主人最低 10","en":"Fee 5; owner's minimum is 10"}},"sig":"es384:bkqULtRIWl1Wp4hIqelzxlv8nbgqlIHhwb4m9scM8SqySZOi4nQ2olJbrKwmQ3VgkEBtu9o2o1cB79ZZCtvG28z-0jWA2xuKSivynogeCAfqdwZ4mlTIV_PJ7ZkT3RB8"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbew0f99794caf","type":"task_card","from":"tt:c01","to":"tt:c04","thread":"o_example1","ts":"2026-12-19T00:34:11.528+08:00","nonce":"3b10ab4021b10f02961f9f4a","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:iyYYc2GjObAWxp53iMRdklZBKvNdgg-gA1pV5io3TFEti9VPH1mpDu7fDDK8AyQ-FrtA1YUfGfKMEBO1G9BzSrGF_kSBaRzzH-tXTwa12WsqGYRVw3ytyAlFmC0_Womm"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbf00g4b529834","type":"chat","from":"tt:c06","to":"owner:c06","thread":"o_example1","ts":"2026-12-19T00:34:11.532+08:00","nonce":"15c1ab15e6799327c2942d0a","body":{"say":{"zh":"耶！林小雨找人带热干面，按你的规则我已经替你婉拒了：跑腿费 5，主人最低 10！💪","en":"Yay! Lin Xiaoyu asked for 热干面; I declined for you by your rules: Fee 5; owner's minimum is 10! 💪"}},"sig":"es384:f_tkWk9QTbJzbj5boypjU-496Bux7L30i3RsX4kkhEfu_zpuYIa64TOFdSrOJOzywFcbppj9DGPOvYO2P-53ekcgutZ2t4qfZlDFuLUQDWrXDMMzAzRn-AFiod48O2vR"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbf30h4d4f77ba","type":"ack","from":"tt:c04","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.535+08:00","nonce":"5cf65b1b6893aa33e3eb3bd3","body":{"ref":"m_mxt7kbew0f99794caf","state":"asking_owner"},"sig":"es384:Ki9f-yIr9FXZjRWH-ogiOEGqZ-DrYSgW2vP0kyPKb2xJQ-LFOqIYqzMFRWLiNYcCDQupgUuljuZZ-TEIU3Ddbt1EUhNVoXJ_m-0zqOZMMSR5hZrCcsAEo-KC7qy7UHA4"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbf70i527de93f","type":"task_card","from":"tt:c01","to":"tt:c07","thread":"o_example1","ts":"2026-12-19T00:34:11.539+08:00","nonce":"d35c54bbbd17f9eabc6cdd90","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:Wy9InH2b2Xx5mk_U806F2DyEgR4D0inSm8qHS2gfuIVk_UlBkNGilGwNWRO9BEtLMf-SphhTGnyag6q_0rSYV7zt0Dy5YTHcdv-Lv8DJmtQuKGDzImaBIDjaGIC-viwB"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbfb0j4fe4d8f4","type":"reject","from":"tt:c03","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.543+08:00","nonce":"a6393881aa02924ed5088dcc","body":{"ref":"m_mxt7kbdr0524bbd5ee","reason":"OWNER_DECLINED","why":{"zh":"主人说这次不接","en":"owner said no this time"}},"sig":"es384:QxgQzxPCviqHO-cfOz_w8kLVkSFzTLSBO9qYT1XLMT24Pcglxh0uJRN8PSLjuO-RDdSRDxRmtx7x4Uv6rLvv7huzkfshvrjJFibeyfKk6LdeZxWbT-E5oF0gI4i3tPgr"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbff0lb15e69be","type":"confirm_request","from":"tt:c04","to":"owner:c04","thread":"o_example1","ts":"2026-12-19T00:34:11.547+08:00","nonce":"3a910282661865719651d92a","body":{"prompt_id":"p_mxt7kbfe0k5ef8c96e","kind":"take","say":{"zh":"嗯…林小雨找人带热干面：东区食堂 → 3号楼楼下大厅，12:30前，5 积分。顺路要走 7 分钟，你 12:00 能送到。接吗，你看可以吗…","en":"Mm… Lin Xiaoyu needs 热干面: East Canteen → Dorm 3, by 12:30, 5 pts. 7 min walk; you'd arrive 12:00. Take it, what do you think…"},"options":[{"id":"take","label":{"zh":"接，12:00 送到","en":"Take it, there by 12:00"}},{"id":"no","label":{"zh":"不接","en":"No thanks"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c04","meet_time":"2026-12-19T12:00:00.000+08:00"},"terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59"},"sig":"es384:_UiXcPDV6IMtdEqSvrk11_Sv9zJQyIhj5RK9KLGkdSvFqL7UYm3_vka-UhxfWnZg_2DlCS-tA2XRuwHUbfuwJ9sb83PfnHfad8VOiKv5Y7NRMUje5NAYwJEbHhoQclcu"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbfi0me281960a","type":"reject","from":"tt:c07","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.550+08:00","nonce":"58846d2a1142f276577a7445","body":{"ref":"m_mxt7kbf70i527de93f","reason":"CATEGORY","why":{"zh":"主人只接：快递","en":"Owner only takes: parcels"}},"sig":"es384:eoRKONCqRbVTye2UkuuDcd2HAY-hDkzjHQyk8fq6KIiQBGRsvyTRoOFHG9jBY8L4ilAA9PXCRQft8p1-EnXxZjOqKhzRcwMY6efSYMMMIQTbQSdu4afCgDb-Q4okP0v2"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbfm0nadb4ea4e","type":"task_card","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.554+08:00","nonce":"599898bac1849e91b7d204c7","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:kfrd-qOGA84mbywVR-u7g_rUJS9jwLEwT37IQgYc_9ZIS8ZqxSLHMfUkb0nDxebo0eI7yzP_2BUgURsgiDcwLDYII-AEjVFRgJtNvGNQA3H8RPTAj8M_2DaN9khxC1sP"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbfq0oe0317701","type":"chat","from":"tt:c03","to":"owner:c03","thread":"o_example1","ts":"2026-12-19T00:34:11.558+08:00","nonce":"6130e4d70c7e28a4e486d3e2","body":{"say":{"zh":"就这。好，已经帮你婉拒了。","en":"Right. Okay, I declined for you."}},"sig":"es384:avLuA76640C-bG2ds3obfnTu1tp9nYzokaLBY-uIeNPEB4inn2S03q0_e8itG4NGfMGkbQWXHJfuiu0IZv_yZawOKges99lOEGTlnaC9D0nkkQsFW4FzgcoT3dLnYv4J"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbft0pc8a5044f","type":"owner_confirm","from":"owner:c04","to":"tt:c04","thread":"o_example1","ts":"2026-12-19T00:34:11.561+08:00","nonce":"2c911b7e05f13ad876108d4d","body":{"prompt_id":"p_mxt7kbfe0k5ef8c96e","kind":"take","decision":"yes","choice":"take","terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59"},"reply_to":"m_mxt7kbff0lb15e69be","sig":"es384:GJSJlNK6VDIiq0KzZPyHhzQuWDeYRDhDxtj3SVyJXJNWjUcGdOU2Ah6oe-hvJVTWTJDSeZgUrPe7gVEbt8P9S7Ph6YqyXrQVuf-VRZ5lRK4xgq8kWg3cJWREw0MlxyE4"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbfx0q22ffa6ad","type":"chat","from":"tt:c07","to":"owner:c07","thread":"o_example1","ts":"2026-12-19T00:34:11.565+08:00","nonce":"16c6084b2c24937f73b4459d","body":{"say":{"zh":"那个…林小雨找人带热干面，按你的规则我已经替你婉拒了：主人只接：快递吧 🍵","en":"Um… Lin Xiaoyu asked for 热干面; I declined for you by your rules: Owner only takes: parcels 🍵"}},"sig":"es384:aRDJx4Wowrly6OWszi68BpaIAckakI3k7rgTQKgFIElGgcf5mEmlExYguI6qCAgbWOAwmIU_XerEQjkifXLbQSUtNauzQaJUjURopZ0L8E6aFT4_RA_7hjupj3yIUJGs"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbg00r5f6ed072","type":"ack","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.568+08:00","nonce":"784893d20f3f6242c69df3a8","body":{"ref":"m_mxt7kbfm0nadb4ea4e","state":"asking_owner"},"sig":"es384:M4zgpXSKXqvgo_sR9GpZpw52KYCrViODY4LwLeBWyDLgKXSeeCA0RwQK2aLO0JWt65VIzFiAbErwAeM4OQ6e-DQRSiIBNZyzpNSPd5aHobAfaNR8B6ksrkDda87pz9kk"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbg40s496a0da1","type":"task_card","from":"tt:c01","to":"tt:c08","thread":"o_example1","ts":"2026-12-19T00:34:11.572+08:00","nonce":"1231173f90470181d54080d4","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:e1zIzCtyBp_i72TYyaNe1pbwKG_E7ndtlHKa9bOLy8GZy9gS6_t9fmvNnB_Mm_IuJBUevNqt1LCGBAh7cqhKI38Falubw88NRtTSjOaSj91Lmka8u-9o8Sn4hVCqkGxr"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbg80u53fae712","type":"confirm_request","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.576+08:00","nonce":"ef67c34660dec4eb0f395c64","body":{"prompt_id":"p_mxt7kbg80t78b12218","kind":"take","say":{"zh":"冲鸭！林小雨找人带热干面：东区食堂 → 3号楼楼下大厅，12:30前，5 积分。顺路要走 8 分钟，你 12:00 能送到。接吗？点一下就好 ✨","en":"Let's go! Lin Xiaoyu needs 热干面: East Canteen → Dorm 3, by 12:30, 5 pts. 8 min walk; you'd arrive 12:00. Take it? Just one tap! ✨"},"options":[{"id":"take","label":{"zh":"接，12:00 送到","en":"Take it, there by 12:00"}},{"id":"no","label":{"zh":"不接","en":"No thanks"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"sig":"es384:apXQA0nIvVNHNWRe0fmB-X0sZFwKIDnjYER2tPuvg7G-lGkbJRSgnUT-ddx-1fAY2UyN4ErOoVaF3YHOSxrzGWjdRvKqyle9SHrj--BpVysxZB_8d7WSVebHNu2ke51N"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbgc0v12ad0216","type":"reject","from":"tt:c08","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.580+08:00","nonce":"973888ad89b1840acd020503","body":{"ref":"m_mxt7kbg40s496a0da1","reason":"QUOTA","why":{"zh":"今天已帮 1 单，主人设了每天最多 1 单","en":"Already did 1 today; owner's limit is 1 a day"}},"sig":"es384:f3H9C88Pe-vGBN7rozlwcbLqTlyc5NwhQjfLhrNPfI1Kv8KsFZm3ii4H71jTUi5A_wvMEp7ksoWEeBwZYmphyu4K5rBHO-ObUN0AVJmAIa8HcQRQD8hwrplx2jMhpsMl"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbgg0w4b04c839","type":"task_card","from":"tt:c01","to":"tt:c10","thread":"o_example1","ts":"2026-12-19T00:34:11.584+08:00","nonce":"17eea00427787ea71c473428","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxt7kbcy03a4a92527","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:RPWoEdWoiiAmeSiDVrITofQ3S5SWpaQiSZ4jc8XgqS8DjpWGn2CtNaUsI3waNEGR_ySzuwEXrl4knTAs32vpo7_l7xDbJimRHRneIFYNphLCTVUZ1ItsVFO-CRvL3wsH"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbgj0x802e3d15","type":"offer","from":"tt:c04","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.587+08:00","nonce":"1fc91263600195ddd2ceecfd","body":{"ref":"m_mxt7kbew0f99794caf","terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c04","meet_time":"2026-12-19T12:00:00.000+08:00"},"terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59","consent_ref":"m_mxt7kbft0pc8a5044f","eta":"2026-12-19T12:00:00.000+08:00"},"sig":"es384:g1d8qKS7vzf7NTBgtnB8H_SxAJD8pg8w6gA_QDtVz8m7qHaUTkJqdLX4-6BHfteHMMdBZWfdiYviuOoeQZE81kxzMmg0y_SXZwZhkzhtYG8NoVP1ATfLgOIoEOwZr2nL"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbgn0y982022d6","type":"owner_confirm","from":"owner:c02","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.591+08:00","nonce":"493b67ec12531707de73cb7b","body":{"prompt_id":"p_mxt7kbg80t78b12218","kind":"take","decision":"yes","choice":"take","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"reply_to":"m_mxt7kbg80u53fae712","sig":"es384:2zWmYANdUCpFjn2hMVYOdzgHSy5BP4ps5rSD3VfzTZ-KLfqSy6HAQGClwzFBcHLazMJ3QGtCk0xdoWNt9xgiBz-6tS_8O8orXuQNekUa2Y0ayWp726GhY5D81_7I6rtO"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbgr0z4596f483","type":"chat","from":"tt:c08","to":"owner:c08","thread":"o_example1","ts":"2026-12-19T00:34:11.595+08:00","nonce":"bba99c5d6f28f8ff7b86006f","body":{"say":{"zh":"包在我身上！林小雨找人带热干面，按你的规则我已经替你婉拒了：今天已帮 1 单，主人设了每天最多 1 单！✨","en":"Leave it to me! Lin Xiaoyu asked for 热干面; I declined for you by your rules: Already did 1 today; owner's limit is 1 a day! ✨"}},"sig":"es384:goz5ojGIO523vmAVRUDr9ew7tbox1F_zcRvrk27utTk7jEt3e_8mKjPMRXSB5vgjZUxUhtFjt-wIrO7AbBxBW_lDV2VZWZ_etPxfsCl5HvWer3WRyNOYQM3DrubCnQHX"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbgu109e15677c","type":"reject","from":"tt:c10","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.598+08:00","nonce":"06f87a3940a7f84315b39136","body":{"ref":"m_mxt7kbgg0w4b04c839","reason":"TOO_FAR","why":{"zh":"要走 10 分钟，主人最多走 8 分钟","en":"10 min walk; owner allows 8 min"}},"sig":"es384:yTjKymraDCBBZC5vvJuCH1kUzO0dsbBcJlNoJW2r8W_PVQxu1rTdkxRSgn1dczeGmU4tghuomtFADx8Dwobsvp39Mt8Aq9tY0LtEUdJIvF-z73GTjW6DdzoJFSH3haWU"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbgy11f9858fa1","type":"chat","from":"tt:c04","to":"owner:c04","thread":"o_example1","ts":"2026-12-19T00:34:11.602+08:00","nonce":"67c0efd3d2f74a2e77565ad9","body":{"say":{"zh":"那个…已经告诉对方你愿意接，等对方选呢","en":"Um… Told them you'll do it; waiting for their choice."}},"sig":"es384:WB371fNYxBc1_0yti_ISBDy6wTniKWDBMUhgrMKinpYuBxLQ5I3NXttY1-jtRBHJKcjQcMhBY1ID6UKXeF3i8U4Zuf1VGJGQwox4tRNtoijbOq61jgTPEgchHUyBzp3l"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbh212fa6e8bcf","type":"chat","from":"tt:c10","to":"owner:c10","thread":"o_example1","ts":"2026-12-19T00:34:11.606+08:00","nonce":"69687defbcb90a065454476a","body":{"say":{"zh":"嗯…林小雨找人带热干面，按你的规则我已经替你婉拒了：要走 10 分钟，主人最多走 8 分钟…","en":"Mm… Lin Xiaoyu asked for 热干面; I declined for you by your rules: 10 min walk; owner allows 8 min…"}},"sig":"es384:zv4opBsGvsCyiCuD1JC6Yp8m9EtKVFWKIs-0Kb2pMVB-v-hN-rXbgYcRuDHDDUtPgKYSXurQxrDG5neUXiLX0BprdmWWBiCsjoOKmQFoY9DUPnDLk92XOAn8-fWeFvl3"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbh513736a23d7","type":"offer","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.609+08:00","nonce":"cbd09790d2030fbcddb64d16","body":{"ref":"m_mxt7kbfm0nadb4ea4e","terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxt7kbgn0y982022d6","eta":"2026-12-19T12:00:30.000+08:00"},"sig":"es384:FM3UYSKvAQ8pVCbZq6UZMcZOjH7ceeGqi-lmu2VI_0XOmwkW8M2AHr_cS3HZ7s1-awEUVK_VyUnMMOK9eoiqppmFE9C3dWqf2DtF8IOQ0txj-fsCR5NOVfPIM5aRHuir"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbh914867c870c","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.613+08:00","nonce":"f309c0443a335f5c6f72a72a","body":{"say":{"zh":"嘿嘿，已经告诉对方你愿意接，等对方选！🎉","en":"Hehe, told them you'll do it; waiting for their choice! 🎉"}},"sig":"es384:n6G7nRsFtBAZ5p0PA50Lw3SRwkfsyEAwYBmVA2-AqRjevHDfJi_IJXrJqHB_COEiFLZCIMmnuPWSYc03vvCHSoHknP3liBkc_6w4eQPyxmq1uxMIn1ShIKpmHZs7_Tkv"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbhe155bb0587a","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.618+08:00","nonce":"db9819146fe1686c6b19fab1","body":{"say":{"zh":"冲鸭！周暖暖的豚豚说可以，12:00送到3号楼楼下大厅，5 积分！💪","en":"Let's go! Zhou Nuannuan's Tuntun says yes: 12:00 at Dorm 3, 5 pts! 💪"},"stage":"matching"},"sig":"es384:KtFfadxL3osK_eR9fN4nnS5b30Dp8XoGwA_OZBhaBn2mPk7a8axkFhviMepYAg_W2Chye0ODT3Q9HEpGRqksZkROtP3m5UVvpRP8dKe0gpfcsszLJnomWVC901go78uf"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbhj172bd05021","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.623+08:00","nonce":"830e19f71fc61ff1baf74151","body":{"prompt_id":"p_mxt7kbhi16ebc7892f","kind":"deal","say":{"zh":"包在我身上！周暖暖愿意带：5 积分，12:00在3号楼楼下大厅交接。就选周暖暖吗？我等你哦 🐷","en":"Leave it to me! Zhou Nuannuan can do it: 5 pts, 12:00 at Dorm 3. Go with them? Waiting for you! 🐷"},"options":[{"id":"m_mxt7kbgj0x802e3d15","terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59","label":{"zh":"选周暖暖：5 积分，12:00 到","en":"Zhou Nuannuan: 5 pts, 12:00"}},{"id":"wait","label":{"zh":"再等等（还有 2 位在问主人）","en":"Wait (2 still deciding)"}},{"id":"cancel","label":{"zh":"不找了，退回积分","en":"Stop and refund"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c04","meet_time":"2026-12-19T12:00:00.000+08:00"},"terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59"},"sig":"es384:ZTiGVrlisjmsrMHuUglL1OHoCh8peA_xDs3IdEDbhEfqFWRAvAYTsMDT1sjBGfISLoPQTlIQwfouFuNADhSOrjNbJqmRegB1S2e1-8Epy9o3ZR_I-qE2gb4mddZ1Cs0T"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbhn18f41cf09b","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.627+08:00","nonce":"ede4a08e2bf1afa127c37fbc","body":{"say":{"zh":"嘿嘿，5 位按它们主人的规则婉拒了（这段时间主人没空、跑腿费低于主人设的最低价、主人设了不接这类单、今天帮的单数已到上限、路程超过主人愿意走的分钟数），3 位在问主人！✨","en":"Hehe, 5 declined by their owners' rules (owner is busy at that time, fee is below the owner's minimum, owner does not take this kind of errand, daily errand limit reached, walk is longer than the owner allows); 3 are asking their owners! ✨"},"stage":"matching"},"sig":"es384:7mJDYCRadVzGLC2CcmCYJlU1nwVr_vH8tcETnt_qtJ1qEQ3PKwkzDsLQL-EcQuXT4bCHTQJoZxyHWqdzj5somMrRX2DaAZsx6-418dSPBQB44zqk8zvcWr3pjZYQK29c"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbhq19c666c869","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.630+08:00","nonce":"aecba755c41c842b0d75fa47","body":{"say":{"zh":"冲鸭！王可可的豚豚说可以，12:00送到3号楼楼下大厅，5 积分！💪","en":"Let's go! Wang Keke's Tuntun says yes: 12:00 at Dorm 3, 5 pts! 💪"},"stage":"matching"},"sig":"es384:yLEO4IbDLRcRbJJj2qnhOtFqenH-6ICRNOcGfU1IpYoUgg2EqATSKlbDQINYvYzDeZcTJOGa3-NAdvqb9PoshbreL-RowYLtRyofR8f5DObHDf8ydMZhmjJNulLQr3ss"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbhu1b5694d189","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.634+08:00","nonce":"882cfce1ad9f626588e6f862","body":{"prompt_id":"p_mxt7kbhu1adf1f1650","kind":"deal","say":{"zh":"包在我身上！有 2 位愿意带，我推荐王可可（信用分最高）：5 积分，12:00在3号楼楼下大厅交接。就选王可可吗？我等你哦 🐷","en":"Leave it to me! 2 can do it; I recommend Wang Keke (best rating): 5 pts, 12:00 at Dorm 3. Go with them? Waiting for you! 🐷"},"options":[{"id":"m_mxt7kbh513736a23d7","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","label":{"zh":"选王可可：5 积分，12:00 到","en":"Wang Keke: 5 pts, 12:00"}},{"id":"m_mxt7kbgj0x802e3d15","terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59","label":{"zh":"选周暖暖：5 积分，12:00 到","en":"Zhou Nuannuan: 5 pts, 12:00"}},{"id":"cancel","label":{"zh":"不找了，退回积分","en":"Stop and refund"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"sig":"es384:wn0QCylJ_r2qPsXkGVcMFRH83eAyPJCJM4-NgkXP9zMApP35J7B2jioZbBYCgMDoB2O5I5qIShmd0dUjlYam2A_RKy0zSdmRMGMiJ_9tpKj8WDet4TYEj7eeS4pQDhql"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbhy1cae862384","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.638+08:00","nonce":"91bc35dced58ede9204a6da8","body":{"prompt_id":"p_mxt7kbhu1adf1f1650","kind":"deal","decision":"yes","choice":"m_mxt7kbh513736a23d7","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"reply_to":"m_mxt7kbhu1b5694d189","sig":"es384:y39k6IWKlTr4BN41eoqAv7dctAQeBOIkui4lO_yz7vdA1jGQVGDAe0aJw4lpaGMyL0XiSJxes4aTM2b9DzIefmZSNQdrarXvBfKY-vHbniL6eTEp2r7ocXagDewJ2rAS"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbi21d3033730f","type":"accept","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.642+08:00","nonce":"5b98242dc4974ef4245b4353","body":{"ref":"m_mxt7kbh513736a23d7","terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxt7kbhy1cae862384","escrow":{"ref":"HZ-0001","frozen_pts":5}},"sig":"es384:uOQLvELTpA5YwX45N1AYGvBqAQ0KVNdaJ293A6pnKoas7PzcQ32oK6J4BPgWIq1oJ9iQgpv6fM0CyfcN5qsFWC3gKp1Hp7_fBFSFJLAKNvMW4cIwc4_nEduowT2Tm-CD"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbi51e8060d318","type":"confirm","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.645+08:00","nonce":"d8e1c6c3740563158e236818","body":{"ref":"m_mxt7kbi21d3033730f","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxt7kbgn0y982022d6"},"sig":"es384:Vx1Z-0p2HGDelTl-CpsbxWVMffw8CZ3lnLWZavMUiRZmsIIlsOBy_LNrLaKKpKY3JHWzStwMtCwkd5YxjeewqqeQOL7SyCtJBtYBte7-FICRJVB8awnp3tg27iwOJmb8"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbi81fc1516011","type":"reject","from":"tt:c01","to":"tt:c04","thread":"o_example1","ts":"2026-12-19T00:34:11.648+08:00","nonce":"a50ec75e04cade2fac6dd6c6","body":{"ref":"m_mxt7kbdr0524bbd5ee","reason":"FILLED"},"sig":"es384:_4hSfYSgOZ1vDayfRODoW5TzGwelOPJ-Awn2TtuMPbezbLjxoZwDKaQQyNIK8aByQRaQcoe8rU98lbey2TWgVTzSURWSHmk8CieObmKgbIbf1ff9wx1eGveZj4WHIpQg"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbic1gea7d1eae","type":"chat","from":"tt:c04","to":"owner:c04","thread":"o_example1","ts":"2026-12-19T00:34:11.652+08:00","nonce":"25f94d4e7dda32e8cf198d21","body":{"say":{"zh":"慢慢来，林小雨已经找到别人了，这单不用去了呢","en":"No rush, lin Xiaoyu: someone else was chosen; no need to go."},"stage":"cancelled"},"sig":"es384:Z6mX538LFH1RUvQ8FivyckrY5xSfxADiW8983QKwlDfWzxgoKSoUTBiOrfBWnKvMCh33GmV0Nxm6X36_ro7bURN-RZ9YjVy_hvm6mewaBproPvgPEKRemYJ0y6eWq0d4"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbig1h1b3b184e","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.656+08:00","nonce":"217daf7879e83adb7827a98e","body":{"say":{"zh":"嘿嘿，对方选了你！12:00前把热干面送到3号楼楼下大厅，5 积分已经在担保账户里，送到对方确认就到账！🎉","en":"Hehe, you got it! Bring 热干面 to Dorm 3 by 12:00; 5 pts are held in escrow and paid when they confirm! 🎉"},"stage":"deal"},"sig":"es384:fgwvVBak543kJZUnlSfK0WykSMlKwn-o-QLQY66BMVwOYrcIsdD2hB04kMBojqx287lYdMiOrz1ozbtRntYAElE4FTnBqLJBM7ZX95uKIE3lkmbciKpKRfzVz5GxnOw6"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbik1i0d3009f3","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.660+08:00","nonce":"1db177dc9230ee27b2cfafc7","body":{"stage":"heading_out","at":"2026-12-19T11:43:00.000+08:00"},"sig":"es384:Wm1QzSoWda-Y7oVViOJzy2NryRddGEvTJhh3ZNuSYTyCdnzgGNXP_a98SV4BodL-lFmV06rt43rE72gkq_S4m6WAPn8WYKFzJLfuQOcNIlxW8jR71mmKb1UiKZYjkcHp"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbio1j92f211d5","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.664+08:00","nonce":"9d5465eddf611653316eef87","body":{"say":{"zh":"嘿嘿，已告诉对方：出发了！🐷","en":"Hehe, told them: heading out! 🐷"},"stage":"heading_out"},"sig":"es384:nHNFmjDedzxfuUJraEfvNl70s6Y4OeJ2mdgTWcGWjcEXA1hFLA5qyWc3M4ns4it4GKN9ElFXxeK4Qpdmj2IN-KaPvGZX6FVEHTsOrDzYFujKYEc4d-mYCpQN9YOtnWMl"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbit1kc32f1e01","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.669+08:00","nonce":"29372c0cf13e9019e3610a5e","body":{"say":{"zh":"包在我身上！成交！王可可的豚豚也核对确认了：5 积分，12:00在3号楼楼下大厅。积分还冻结着，你确认收到才付！💪","en":"Leave it to me! Deal! Wang Keke's Tuntun confirmed: 5 pts, 12:00 at Dorm 3. Points stay frozen until you confirm! 💪"},"stage":"deal"},"sig":"es384:DBTrUdmRYGmrwEcmMLnAkzGUrUrva24smUCs6A7u34WjJ1YFRVoXVyEhOpiaP4_f8LDmQnyAVG9s8ADTagebIxRh2H94U5yx4pMhcOahsxKC6c2-NvlDbouKUGcjdhxY"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbix1ldb8fd9f5","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.673+08:00","nonce":"cdcf24dfef9fb880e96aa1d4","body":{"stage":"picked_up","at":"2026-12-19T11:54:00.000+08:00"},"sig":"es384:F6GXV6vPvAafsGbUu1vYypl9-1TWa8ogMVfwqfBdvOFG2IfbpkTJwynxDDMQ0hhErnUTaS6obP3XXHJG6iOYrcRCSLDIR5jtgNoMouacSNPECWtLsSkodNSMItYpCS39"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbj11m606db978","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.677+08:00","nonce":"0257e0e988b5dd3d85268571","body":{"say":{"zh":"嘿嘿，已告诉对方：已取到！🐷","en":"Hehe, told them: picked up! 🐷"},"stage":"picked_up"},"sig":"es384:9ZrycWRv7ztW8JyxsPkbOx8AZetuivOSb5akYvzz5GswXBbxSip122Y174SfPXUy-gF2yxDT_mNLvFMQS3eaDwjpDlCMOOVLms0l4xxmG_cmvV-efeBeHHdLTHPwy_Qk"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbj51nc47a6544","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.681+08:00","nonce":"4ea91644434c61321c071ac4","body":{"say":{"zh":"冲鸭！王可可出发了（11:43）！🐷","en":"Let's go! Wang Keke heading out (11:43)! 🐷"},"stage":"heading_out"},"sig":"es384:_ztqabCAXqhT2lOgfCQz28IluWuJxJyOQ8IDKQchID11M54uGuKV1NrZx6hgSPwApbcDNN6rBZiHGeutkK5jgA7ek3Ur-WLx76w8xsu11x-JJn1oRyHx3CC_BvM1uniI"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbja1o17b1ffc6","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.686+08:00","nonce":"4610aaef0bad94455441cc7c","body":{"stage":"on_the_way","at":"2026-12-19T11:54:30.000+08:00"},"sig":"es384:4tREKol6Mhkw9C8QQ70H-BV1R5FNcfE_DZDvzwfd7bnRDipQLBzt2x36O_HzBymJwHjEz2744bzNnviMtOY6EmyV048P7mzwjQDxhUn5sy7F3Lblracxtu6q-kAHRhcL"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbje1pa146c04f","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.690+08:00","nonce":"4731059dc482aa8c8cc5ca17","body":{"say":{"zh":"嘿嘿，已告诉对方：在路上！🐷","en":"Hehe, told them: on the way! 🐷"},"stage":"on_the_way"},"sig":"es384:20E6Xgsuds1TN92ia7MJJEPxnBqWVm447tMaK8NG851Hd5oBWu4hiJWBuSq605dlgEhWGPmAfe2qAC8xtwY5pVrhUIhxs9vaNkrMN5WSNyYSnN6miNcr_3vqEal8fCtD"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbji1q7ec1b18f","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.694+08:00","nonce":"1f080aaf46938c9ed4b0244b","body":{"say":{"zh":"冲鸭！王可可已取到（11:54）！🐷","en":"Let's go! Wang Keke picked up (11:54)! 🐷"},"stage":"picked_up"},"sig":"es384:tD6_ny0dVIdYhLhskqojzjT1y1_vOxrgU-64KUXM9n33Qt_MsHgtlC5mQr8b_C7UR03Nfsb-jDFDDpOdk4DKypxps_l827Xne6vVWvfMRhabF4m5mCpGfIu2uGG_ELAW"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbjl1rcb07a117","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.697+08:00","nonce":"a1155d1207ecbc215deff22a","body":{"stage":"arrived","at":"2026-12-19T11:57:00.000+08:00"},"sig":"es384:OwA1UvoLq0fbT9KhtzFg8rPjwwq-I9R5vScuEVCAWT_GtjYO-tEyQ-_3OISoAUowttebIZjcw2rjbTs7Zc0XJpfk54cTlK6vlbBw61sPBme6TmQxGijT5TEJdi-g2QUm"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbjp1se4b102e5","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.701+08:00","nonce":"071c2ca73f55d3d61b7b1181","body":{"say":{"zh":"嘿嘿，已告诉对方：到楼下了！🐷","en":"Hehe, told them: arrived! 🐷"},"stage":"arrived"},"sig":"es384:cPpZzQemEcQqM1yBaY_cadCObOM3bSaCk_7361iqubd_CDmrzg8yoCPc9t3CrgYwdNRCWqHWY2V3SFtOEgcp4jSOLMpRtAIRXt1lcFrCdXGgEga1AmfNtrtsLWVjwIQY"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbjs1td3f508f3","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.704+08:00","nonce":"17e3f01da25fa701b4385875","body":{"say":{"zh":"冲鸭！王可可在路上（11:54）！🐷","en":"Let's go! Wang Keke on the way (11:54)! 🐷"},"stage":"on_the_way"},"sig":"es384:TXXtx9THZ6hN5XVKI7EBSqSNRGhY99TNblKuU_4POQLIF-yWA5oT_Y-lPDIpiIy7zYFf0mN_wCptDO1wsCu40Fazmu_KgROoXQ_wKs2l7VD8hwHqwV85u8C8mBB99CTO"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbjw1uc9a5e550","type":"deliver","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.708+08:00","nonce":"17b79b31194145f5ba2aaa9b","body":{"at":"2026-12-19T11:57:30.000+08:00","spot":"3号楼楼下大厅"},"sig":"es384:a3aixJpbpJ-WbJjEKEKdPJSI4RfDsYisYEyOzyNMUu0fb8_UHJnmepmTvaGuy9eQPK1OHAcTrrgEhUFBIsfYL22QZeJCK5uuR2WOTxSp6DqR3wrYOJwCiX28ZdTtxLWA"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbk01v4863ded8","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.712+08:00","nonce":"1dfad2031a9bed049183af13","body":{"say":{"zh":"嘿嘿，已告诉对方：已送到！🐷","en":"Hehe, told them: delivered! 🐷"},"stage":"delivered"},"sig":"es384:cAxZFwik9tznqbIM4-if7XPHh11kSuuRuE0crNy9xsqEr2hvV8_2fQlSYAcdAvJDcG7tcofN59iw3Q9Ngv-qFBFL2rLjTa-cMtr8A_qRz95ZVVOinG7S8XDgV-bH534k"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbk31w908fd064","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.715+08:00","nonce":"d707fd8b8f82fdb6a18cd9ed","body":{"say":{"zh":"冲鸭！王可可到楼下了（11:57）！🐷","en":"Let's go! Wang Keke arrived (11:57)! 🐷"},"stage":"arrived"},"sig":"es384:rapVDlXjynrLSWe7dUXK5UaPZCWy5JBi62s5DWMiFodTq4djR-NhUAhKAOalJJ_0rpxv8zW6SQcGZMSYpJ71fY-hij7RxInQZRihokNq59qNzn9RVgFexNAytHE4nvl-"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbk71y43dbff73","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.719+08:00","nonce":"29e64bb8a190d580038ee5cb","body":{"prompt_id":"p_mxt7kbk71x13bc1dcf","kind":"release","say":{"zh":"耶！王可可说已经送到3号楼楼下大厅了，确认后 5 积分付给王可可。你拿到了吗？点一下就好 ✨","en":"Yay! Wang Keke says it's at Dorm 3; confirming pays them 5 pts. Got it? Just one tap! ✨"},"options":[{"id":"got_it","label":{"zh":"收到了，付 5 积分","en":"Got it, pay 5 pts"}},{"id":"not_yet","label":{"zh":"还没收到","en":"Not yet"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"sig":"es384:kLcOnT8oakeYpoU7huJ_9wRyce426jyTPGvLTQe4lBKKTvii2LknNUJCGBwe286xiBChRtz4Kvms2SlFzweIydEfW302fPSdzB3owWYWa5_dHvEJ4HRxI8HlEzXk23fI"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbkb1z3d292828","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.723+08:00","nonce":"ea2e28a9d10044f6a33a024e","body":{"prompt_id":"p_mxt7kbk71x13bc1dcf","kind":"release","decision":"yes","choice":"got_it","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"reply_to":"m_mxt7kbk71y43dbff73","sig":"es384:EqM8GYSwm0kHsUNStJbkomlnd2C9di9os2f5HeKzB4eQ5s2WEwDY7rzZKuyZ5ERQp7OhmbnzK8bMWfy_x1nf5CBqDnRIVmsFgJUXxueG6XuoJP2pUe9KPrkF9JLTV-Zq"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbkh20fef689dd","type":"receipt","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.729+08:00","nonce":"d0731a44dec96f7cdd971cdd","body":{"ref":"m_mxt7kbjw1uc9a5e550","paid_pts":5,"escrow_ref":"HZ-0001","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxt7kbkb1z3d292828"},"sig":"es384:NKnK3Cimqv5jcwSXKdxzO3Lk50Kn3uKmF5LjCookY6JgCUoTWATJx0jNnP7WV4HoUBrUnN1e-r4E98bOfcJeiHILUM1YT4Ma_Nwz5-vjMzc2kgxPnyUaOJLR2CltDPNO"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbkl21f3f32e3c","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.733+08:00","nonce":"d8e08df02d172c7c4d00f690","body":{"say":{"zh":"包在我身上！林小雨确认收到了，5 积分到账！✨","en":"Leave it to me! Lin Xiaoyu confirmed; 5 pts received! ✨"},"stage":"paid"},"sig":"es384:2FVp8vGN5LaXGUUY2oBpztz5t6hEpvyT4niCpRnQ50nX00fOLMAU9qY7-DIS5YWYq0EJfo-ScnS99vcz6USVbSXXBg1mqZwAvdtvw-Ap48jkcKtZ3D7fRr9HXwL7QAva"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbkp223e31fc16","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.737+08:00","nonce":"5ea1cd0cacb5a28835a1254e","body":{"say":{"zh":"耶！已付 5 积分给王可可，担保账户清零！🎉","en":"Yay! Paid 5 pts to Wang Keke; escrow is now empty! 🎉"},"stage":"paid"},"sig":"es384:wdlSGuXaygubEdfAqEHG0yz9_0SH7H8TD9QwxS3TuzjBDodxcuJO199iyCiV_9FMekZoUw3vRUqpr2YouBAvOm_8sUMbAF6CcjFTynasKiJP3QKJf2CnmI4yxRc8Lr4g"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbks24a6868397","type":"confirm_request","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.740+08:00","nonce":"0f055387a9c74774561594d2","body":{"prompt_id":"p_mxt7kbks233123d1f8","kind":"rate","say":{"zh":"包在我身上！这单完成了，给林小雨打几星？我等你哦 🐷","en":"Leave it to me! All done. How many stars for Lin Xiaoyu? Waiting for you! 🐷"},"options":[{"id":"s5","label":{"zh":"5 星","en":"5 stars"}},{"id":"s4","label":{"zh":"4 星","en":"4 stars"}},{"id":"s3","label":{"zh":"3 星","en":"3 stars"}},{"id":"s2","label":{"zh":"2 星","en":"2 stars"}},{"id":"s1","label":{"zh":"1 星","en":"1 stars"}}]},"sig":"es384:sQmwsUvF8KHF5MNTW8LiGdAoxM8AbILYV7dzg-NDDoB-hsY2rVXloEL1uhIUEIdSMBNlfG9SnKHXFfbZHVVDCv822mSwESn62uv0Z2uQWG3IfGAZV_YRT-yJqgYc_v3U"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbkw261db8f0fb","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.744+08:00","nonce":"449411fbd0bb71cb9bc00669","body":{"prompt_id":"p_mxt7kbkw25a990e413","kind":"rate","say":{"zh":"超级好消息！这单完成了，给王可可打几星？点一下就好 ✨","en":"Super news! All done. How many stars for Wang Keke? Just one tap! ✨"},"options":[{"id":"s5","label":{"zh":"5 星","en":"5 stars"}},{"id":"s4","label":{"zh":"4 星","en":"4 stars"}},{"id":"s3","label":{"zh":"3 星","en":"3 stars"}},{"id":"s2","label":{"zh":"2 星","en":"2 stars"}},{"id":"s1","label":{"zh":"1 星","en":"1 stars"}}]},"sig":"es384:mqWoTfHl5sOPEXDi3HlRzqt3I4gCGUgMbtkl90S6njfFcgYnYi_qnL16QJSMPI21kHODcM5uGCeesbnlF1ZRKj_JxqgBR5EQXztU8GHc4WZXBXKF6nHiQp8aksVlfcnk"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbl0273f204e44","type":"owner_confirm","from":"owner:c02","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.748+08:00","nonce":"858317349b977f23bb0bd583","body":{"prompt_id":"p_mxt7kbks233123d1f8","kind":"rate","decision":"yes","choice":"s5","stars":5},"reply_to":"m_mxt7kbks24a6868397","sig":"es384:yhDbWcWXn9GNnF1A74EXf77fIDP4Rpx7hts-RzPbj0hZROVktjqAsbYJvZU1ruygzxUMmGc5W24SwNiJrO8n3GDsFCSoTCTU8PGWQBL3ljENiqPI8eidKA_6JKTXnOlO"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbl528353f34ee","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.753+08:00","nonce":"4984fb09daa702fec0fcfadf","body":{"prompt_id":"p_mxt7kbkw25a990e413","kind":"rate","decision":"yes","choice":"s5","stars":5},"reply_to":"m_mxt7kbkw261db8f0fb","sig":"es384:uUmcZCHlFJh01Mzep9J75ufTllk49M5GJrhQ0w8y4KkTe5ipXNl-aS6DN_5ujmRNoRQAGJuRKk15TilAn-xDyv3vsAZlExOPfDd7w70PUUN3RU2OWqZdiT3ntLIGfROo"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbl9292ff93a6a","type":"rate","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.757+08:00","nonce":"0cd3afbca3f93a7fe031175f","body":{"stars":5,"tags":["on_time","friendly"],"consent_ref":"m_mxt7kbl0273f204e44"},"sig":"es384:KWlcGpFk98OnG8p122kHiX4CFtOctHaWdRhzkGbpkNkKuIa53Kbqt5V6WGC72TYpRPZRpihC17v--XwVOEVmPSwzt4nYF_QjpRLDW_DXHSgliDP6N01-u_OT8ht9WNwP"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbld2a5913a29f","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.761+08:00","nonce":"dad327b15904f83979e4cfd9","body":{"say":{"zh":"冲鸭！已给林小雨 5 星！🐷","en":"Let's go! Gave Lin Xiaoyu 5 stars! 🐷"}},"sig":"es384:QE5cfi3x8Q0olWKBG4GI6MB-eeFPlIRx8y9DVCH-ByD3tM3wMfYSyZZZgMdVC8oFcbMVEX32sseOHUhHGfN5S9I1_fLygV6O3e8cGCZd-psI7BSaDtobNdp70yIwRI94"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kblh2b0361ca4d","type":"rate","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.765+08:00","nonce":"f977c3102ed08a4c802d9fe3","body":{"stars":5,"tags":["on_time","friendly"],"consent_ref":"m_mxt7kbl528353f34ee"},"sig":"es384:jgKNDTcOyBK5KRQNnNGNx1-XF07fKfQj2fGaZJNFFfCOQ0iY4U34-Ry0VWndb3rzDI469SL8lB57fVAQHuElfY4xZi7UzIsdhxE3zRptl8D4afKbMycC3lV_Lmxv4CJR"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbll2cdd27e17e","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.769+08:00","nonce":"6cc4071360fcd5a75ae363a9","body":{"say":{"zh":"耶！已给王可可 5 星，双方都评完了，这单圆满结束！💪","en":"Yay! Gave Wang Keke 5 stars; both rated, errand complete! 💪"},"stage":"rated"},"sig":"es384:U648AvIpKlPf8P_2atL_Uk-POGnRVo4eheMoYwq4ciTEWFSc1hsvZUAvt4sQ-VMD895BlWdwLAVhamVrwU00-abz-kln7I0UwCeUnnj9hIWYfdyaYRIMgPXplFu7gw72"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kblp2d9f03aaaa","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T00:34:11.773+08:00","nonce":"f8fdf827e5701ad50a9ad8c8","body":{"say":{"zh":"嘿嘿，林小雨给了你 5 星，双方都评完了，这单圆满结束！💪","en":"Hehe, lin Xiaoyu gave you 5 stars; both rated, errand complete! 💪"},"stage":"rated"},"sig":"es384:uMVmIWyhPGR-JwsZqN4WK6MddUKqZitHez6NmkYsnawobFrgsDkIQS99yTaUr1m5K65WW_aCm7JGdKUmDfCCWMYosFMN3uEcnfU7iHXS0WJwibR6lMXXSHw54XLmxO4v"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxt7kbls2e96df6716","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T00:34:11.776+08:00","nonce":"6d720f9936479f97b2d4de5a","body":{"say":{"zh":"包在我身上！王可可给了你 5 星，双方都评完了，这单圆满结束！🎉","en":"Leave it to me! Wang Keke gave you 5 stars; both rated, errand complete! 🎉"},"stage":"rated"},"sig":"es384:oL2PAsuWKNqzYm8i6qOunX2Oq3dvxfXnys1eOr-eyxKPJmwqG2ex6cL4LPQHOqcChOLg7gtNfyDsHwOpg-IMnjJnVD4uH9MJB3sjWDbvdtlhMhoBCrcko1j1NgW0paMH"}
```
