# 豚豚 A2A 协议 `tuntun-a2a/1.0` · Tuntun A2A protocol

> 一只豚豚怎么请别的豚豚帮忙跑腿。HTTP 上的 JSON 消息，每条都签名（ES384）、按 JSON Schema 校验；凡是花钱、约见面的消息，都必须带着主人签名的同意。参考开放的 A2A 协议（agent card、任务的 input-required 状态、SSE 推送）。
> How one Tuntun asks other Tuntuns to run an errand: signed JSON over HTTP, schema-checked; anything that spends money or arranges a meeting must carry the owner's signed yes. Inspired by the open A2A protocol.
>
> **本文件由 `scripts/gen-protocol.mjs` 从总线实际执行的 `lib/protocol.mjs` 生成**，示例是真实跑出来的一单（78 条消息，全部通过校验和验签：✓）。网页版：`/protocol`。全部数据虚构；`fee`、`frozen_pts`、`paid_pts`、`refund_pts` 都是整元金额（¥），从豚豚钱包的演示余额付，不扣真钱。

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

下面 7 种消息会花钱或让人去见面。它们的 `body.consent_ref` 必须指向总线上已有的一条 `owner_confirm`：**同一个主人**（`owner:{发送方 id}`）、**同一张单**（`thread`）、**对应的决定类型**（`kind`）、`decision: "yes"`、**条件指纹一致**（`terms_hash`）。否则总线回 `CONSENT_MISSING`，消息不会投递给任何人。#13 担保账本在冻结 / 改价 / 成交 / 放款前会再查一遍同一个签名。

| 消息 Message | 方向 | 需要的主人同意 Consent kind |
|---|---|---|
| `task_card` | tt→tt | 发单（冻结跑腿费）/ post (hold the fee) |
| `offer` | tt→tt | 接单（去见面）/ take (go meet) |
| `counter` | tt→tt | 接单（去见面）/ take (go meet) |
| `accept` | tt→tt | 选人成交（付钱 + 见面）/ deal (pay + meet) |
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
  L->>LP: confirm_request (post) 任务卡，发出要冻结 ¥5
  LP->>L: owner_confirm (post, yes, terms_hash)
  Note over L: #13 担保账本冻结 ¥5（再查一次主人签名）
  L->>B: task_card ×8（附近同学）
  B->>W: task_card
  W->>L: ack（规则筛过，在问主人）/ reject（规则不符 + 原因码）
  W->>WP: confirm_request (take) 接吗？12:00 到 3号楼
  WP->>W: owner_confirm (take, yes, terms_hash)
  W->>L: offer / counter（带主人同意的指纹）
  L->>LP: confirm_request (deal) 选王可可？¥5 12:00
  LP->>L: owner_confirm (deal, yes, 这份报价的 terms_hash)
  L->>W: accept（最终条件 + 指纹）；给其他人 reject FILLED
  W->>L: confirm（指纹一致 → 成交，担保单进入“跑腿中”）
  W->>L: status ×4（出发 / 取到 / 在路上 / 到楼下）→ deliver
  L->>LP: confirm_request (release) 收到了吗？
  LP->>L: owner_confirm (release, yes)
  L->>W: receipt（放款 ¥5）
  L->>W: rate；W->>L: rate（各自先拿主人的 rate 同意）
```

没人接：所有被问到的同学都回了 `reject` → 发单方豚豚退回冻结的跑腿费，给每位发 `cancel`（reason `NO_TAKER`）。主人中途说“算了” → `cancel`（`OWNER_CANCEL`），同样全额退回。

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
  "id": "m_mxu1f0lg008f95f8f8",
  "type": "owner_message",
  "from": "owner:c01",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.708+08:00",
  "nonce": "7381629bdef451daefa9e48c",
  "body": {
    "text": "谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块"
  },
  "sig": "es384:RWeaqBHEEh7ZcDtyNc8df_AD-dM9J7f0YAHf1glQShkvRjWlIw_es7YVfCClW8aL40BWYKGmUJHNba-gTy9CECqu1-HFfroqic1E9D3cpoKZdogLQ4Rdk5GVloDjZAvI"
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
  "id": "m_mxu1f0mp04620c4738",
  "type": "chat",
  "from": "tt:c01",
  "to": "owner:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.753+08:00",
  "nonce": "201f47ace173c217848f9f1d",
  "body": {
    "say": {
      "zh": "耶！发出去了，问了附近 8 位同学的豚豚！💪",
      "en": "Yay! Sent to the Tuntuns of 8 classmates nearby! 💪"
    },
    "stage": "posted"
  },
  "sig": "es384:StQKTw2buvC3vK1xKtDIqQ7xxPyYQcqXZz0F6fhdxL23vZGoT-Fv84tAZdXk7HAGvjW2F5_3AvIt_K7_JkISFKsWPDBHDVYozSUStsPXplhcc-zXrmQlYEgEze93V34v"
}
```
</details>

### `confirm_request`

豚豚请主人拍板：发单（冻结跑腿费）、接单（去见面）、选人成交、付款、评价 / Tuntun asks its owner to decide: post (hold the fee), take (go meet), deal, pay, rate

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
| `body.terms.fee` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |
| `body.terms.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 可选 optional | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxu1f0lu0240cbce5d",
  "type": "confirm_request",
  "from": "tt:c01",
  "to": "owner:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.722+08:00",
  "nonce": "a0e7d96ac3578c228d49c7ae",
  "body": {
    "prompt_id": "p_mxu1f0ls010f06e69b",
    "kind": "post",
    "say": {
      "zh": "包在我身上！帮你整理成任务卡了：热干面，从东区食堂送到3号楼楼下大厅，12:30前，跑腿费 ¥5。发出后先冻结 ¥5，送到你确认了才付。现在发出吗？点一下就好 ✨",
      "en": "Leave it to me! Here is your task card: 热干面, from East Canteen to Dorm 3, by 12:30, fee ¥5. Sending it freezes ¥5; they are paid only after you confirm delivery. Post it now? Just one tap! ✨"
    },
    "options": [
      {
        "id": "post",
        "label": {
          "zh": "发出（冻结 ¥5）",
          "en": "Post it (freeze ¥5)"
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
  "sig": "es384:Aa-w27wOdv-d1quQxZAYNKc7-KMYfx-bMfUykM7WsvkpMRwS78JEJYaykSRATn40y8MOM1xCbghfAyyc6idGW4jKxmmuOTwT2cHUzsj8kAelJSYHSUT9cGMjDAlyy6qy"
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
  "id": "m_mxu1f0m003670b8da7",
  "type": "owner_confirm",
  "from": "owner:c01",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.728+08:00",
  "nonce": "8ec646105f3caedac0d78e41",
  "body": {
    "prompt_id": "p_mxu1f0ls010f06e69b",
    "kind": "post",
    "decision": "yes",
    "choice": "post",
    "terms_hash": "sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511"
  },
  "reply_to": "m_mxu1f0lu0240cbce5d",
  "sig": "es384:tv1c1y0QwO3B62XLpGWtG15_HGwXMft1mf6mMTLt5xkw_HM81MuvXgHvnuTwjjQzTR9vqvBF42dq5QFSpBAp4hGZZX92OFx0EArtkmzK2JyEFLL3iod98Srl0G7iXK5p"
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
| `body.task.fee` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |
| `body.task.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.task.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.escrow` | 必填 required | object |  |
| `body.escrow.ref` | 必填 required | string | 担保单号（#13 账本）/ escrow order id in the #13 ledger (pattern `^HZ-\d{4}$`, ≤ 7 chars) |
| `body.escrow.frozen_pts` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.reply_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxu1f0mt056b7c03ab",
  "type": "task_card",
  "from": "tt:c01",
  "to": "tt:c03",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.757+08:00",
  "nonce": "6a6797a48782505d2396e4b7",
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
    "consent_ref": "m_mxu1f0m003670b8da7",
    "reply_by": "2026-12-19T12:20:30.000+08:00"
  },
  "sig": "es384:8T_JMmucEKyrp-0DGILZc9Y95mJ9dV4bfGDnAcks9BkeG-f-YQx7s0G7M-Hg3G_vN3gO6B2hFuxqA0OZlI-Yy-ERvfpFO6RFxcyDtnh_fv4GnKS7gEFG2pG_vLpXC0Qx"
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
| `body.terms.fee` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |
| `body.terms.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.eta` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxu1f0op0x27faa178",
  "type": "offer",
  "from": "tt:c04",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.825+08:00",
  "nonce": "7f887059d3ed9e4b0a4cf064",
  "body": {
    "ref": "m_mxu1f0nh0f401748a0",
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
    "consent_ref": "m_mxu1f0o60p15f377f4",
    "eta": "2026-12-19T12:00:00.000+08:00"
  },
  "sig": "es384:tqur_1H04G4Jrx1oP4SmKYZN8hm7eWoHP1QLAc5forSqMc6EIZsm1WW5ojPFuUSgSuezZACEmOnzzQbVqMfI4QSUDOK2VFjmL_J1zQ3_hfB4bloaVWJl38pVRD_DCuGr"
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
| `body.terms.fee` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |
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
  "id": "m_mxu1f0mx06852cad61",
  "type": "ack",
  "from": "tt:c03",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.761+08:00",
  "nonce": "e0c87da505354963e5fd49ca",
  "body": {
    "ref": "m_mxu1f0mt056b7c03ab",
    "state": "asking_owner"
  },
  "sig": "es384:28U0ef0AAu9aLhvEqRha-_CwkuKOa_uBf5rOOhsi2td7EKDZIvyV9kquDm07tuQgO_hdDI5dQtfj6k4lGKU5FZYjx4c2KkU1_eI0Ti4XkMIXS4IWMAP8RPeoLJT3tb7U"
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
  "id": "m_mxu1f0n50a98e937a9",
  "type": "reject",
  "from": "tt:c05",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.769+08:00",
  "nonce": "03840520cd084500d4b468f2",
  "body": {
    "ref": "m_mxu1f0n0073f0f25a3",
    "reason": "BUSY",
    "why": {
      "zh": "主人 11:40–12:30 没空（有空：12:40–14:00、19:00–22:00）",
      "en": "Owner is busy 11:40–12:30 (free: 12:40–14:00, 19:00–22:00)"
    }
  },
  "sig": "es384:J_VRbme9RIO14I-SwTYQezvahEnD6h1lx-g65VH1aZBcw2dFc9P_Hb3pwgb0ublt9RAb36bdFtZv93Vk1f6_EaGXW9Y4JRtDveNxxXfk6rwBJsifWc2eXcVhvRbPL_mC"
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
| `body.terms.fee` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |
| `body.terms.deliver_by` | 必填 required | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms.meet_time` | 可选 optional | string | ISO 8601 时间，带时区 / ISO 8601 with offset (pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z\|[+-]\d{2}:\d{2})$`, ≤ 35 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.escrow` | 必填 required | object |  |
| `body.escrow.ref` | 必填 required | string | 担保单号（#13 账本）/ escrow order id in the #13 ledger (pattern `^HZ-\d{4}$`, ≤ 7 chars) |
| `body.escrow.frozen_pts` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxu1f0pn1dc6594046",
  "type": "accept",
  "from": "tt:c01",
  "to": "tt:c02",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.859+08:00",
  "nonce": "0345c5839fc31319526e674d",
  "body": {
    "ref": "m_mxu1f0p213f308b46e",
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
    "consent_ref": "m_mxu1f0pl1cf6bc9de9",
    "escrow": {
      "ref": "HZ-0001",
      "frozen_pts": 5
    }
  },
  "sig": "es384:kHBr7v927tPJQyJuM_49DnSc93QG-HqL9iqTytX6Gb9q0W4zBAPRqvd1U08FtIoMuo3-QpD3DSq1HxvI3c00q1-phlidPByVg3fFvMKUwoPxvDP9MQ_W7fAJzSUbgZwq"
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
  "id": "m_mxu1f0pp1eb48423b5",
  "type": "confirm",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.861+08:00",
  "nonce": "fe70c2ef3b3b379cf0d91cea",
  "body": {
    "ref": "m_mxu1f0pn1dc6594046",
    "terms_hash": "sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552",
    "consent_ref": "m_mxu1f0or0ycfdaece3"
  },
  "sig": "es384:c0A1DMiOFyj-Ssx07I8WE85lm1lMFse6MmlKrjnwlIj4WlGIvORhjsjMzfSNJJN6xksE0Gmi8zZWI7Ryypn-WPchIvjlpXHPUdH_PZt4vFqYWbvxoa2HsZ95dMzX78lp"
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
  "id": "m_mxu1f0py1ieaba003c",
  "type": "status",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.870+08:00",
  "nonce": "6a018296298d90c0d2444ecc",
  "body": {
    "stage": "heading_out",
    "at": "2026-12-19T11:43:00.000+08:00"
  },
  "sig": "es384:uNExKR53AKEm8DLpnrc7hyFwjtuDctT9_2zOJnHOvTIcbLiwAkBaOQXmQEHR4VZYHj0raYXeJEijWbvwj5DBkl2g9u2_RO8dvREpBXvOA2ihtG1nxkml-lwGOJI5Bsyv"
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
  "id": "m_mxu1f0qq1u21046e9c",
  "type": "deliver",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.898+08:00",
  "nonce": "7ac3dcbe59ef90c7912bb528",
  "body": {
    "at": "2026-12-19T11:57:30.000+08:00",
    "spot": "3号楼楼下大厅"
  },
  "sig": "es384:BcHEZ8DfNTCRz5hpfmERBFUBVYFp0qIEg_uKugMCkYkGdgOcBpyKigGd-2ezWBmgXT4SJhAZasMNUlWJ0b6dGoXR6pk1j7hCzTUwrOpuVrk6Yl_lmnHwAqLTAa12BbB-"
}
```
</details>

### `receipt`

发单方主人确认收到，担保账户放款给跑腿人 / Requester's owner confirmed receipt; escrow released to the runner

方向 Direction: **tt→tt** · 需要主人同意 consent: **release** · Schema: [`docs/schemas/receipt.schema.json`](docs/schemas/receipt.schema.json)

| 字段 Field | 必填 | 类型 Type | 说明 Notes |
|---|---|---|---|
| `body.ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |
| `body.paid_pts` | 必填 required | integer | 金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money (≥ 1, ≤ 50) |
| `body.escrow_ref` | 必填 required | string | 担保单号（#13 账本）/ escrow order id in the #13 ledger (pattern `^HZ-\d{4}$`, ≤ 7 chars) |
| `body.terms_hash` | 必填 required | string | 条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint (pattern `^sha256:[0-9a-f]{64}$`, ≤ 71 chars) |
| `body.consent_ref` | 必填 required | string | 消息编号，发送方生成，全局唯一 / unique message id (pattern `^m_[A-Za-z0-9]{6,37}$`, ≤ 40 chars) |

<details><summary>真实示例 / real example</summary>

```json
{
  "a2a": "tuntun-a2a/1.0",
  "id": "m_mxu1f0r1204672ea20",
  "type": "receipt",
  "from": "tt:c01",
  "to": "tt:c02",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.909+08:00",
  "nonce": "08032820a9a243f3db8ba110",
  "body": {
    "ref": "m_mxu1f0qq1u21046e9c",
    "paid_pts": 5,
    "escrow_ref": "HZ-0001",
    "terms_hash": "sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552",
    "consent_ref": "m_mxu1f0qz1z34d2c8e9"
  },
  "sig": "es384:mAzOCdPvrV7ZXlTyM2p7VbPIUhFDdS3uq_euEFa_uZRm61diY1XBtQN6Esulxj0YlzBA1ibOrnPXpgSokFMvyQ6hNZJmDy_xrHHxZaMDY912FVwoIowYYxKvY8wUHvMn"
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
  "id": "m_mxu1f0rm29ce2228d8",
  "type": "rate",
  "from": "tt:c02",
  "to": "tt:c01",
  "thread": "o_example1",
  "ts": "2026-12-19T14:29:52.930+08:00",
  "nonce": "3dfb0782d8b27ad9bc69a4f6",
  "body": {
    "stars": 5,
    "tags": [
      "on_time",
      "friendly"
    ],
    "consent_ref": "m_mxu1f0rg27dd542dda"
  },
  "sig": "es384:TnyUJEs74qYtvA-ITZjdenLwprVStfL3kEO7J3QZ3J1NRwqC3GqJD5m-sMyCH9Kg0gjLhsTha2Jvi43cXeKfAi5wNTbiWoovp0xfXb3akS_Ro7_pt7XES4kf6jDNFcec"
}
```
</details>

### `cancel`

取消（没人接、主人不要了），冻结的跑腿费原路退回 / Cancel (no taker, owner changed mind); the held fee goes back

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

林小雨说：“谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块”。下面是这一单在总线上的全部 78 条消息，按投递顺序，每行一条（JSON Lines）。所有公钥和完整格式化版本在 [`docs/example-transcript.json`](docs/example-transcript.json)，任何人都能逐条验签。

```jsonl
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0lg008f95f8f8","type":"owner_message","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.708+08:00","nonce":"7381629bdef451daefa9e48c","body":{"text":"谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块"},"sig":"es384:RWeaqBHEEh7ZcDtyNc8df_AD-dM9J7f0YAHf1glQShkvRjWlIw_es7YVfCClW8aL40BWYKGmUJHNba-gTy9CECqu1-HFfroqic1E9D3cpoKZdogLQ4Rdk5GVloDjZAvI"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0lu0240cbce5d","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.722+08:00","nonce":"a0e7d96ac3578c228d49c7ae","body":{"prompt_id":"p_mxu1f0ls010f06e69b","kind":"post","say":{"zh":"包在我身上！帮你整理成任务卡了：热干面，从东区食堂送到3号楼楼下大厅，12:30前，跑腿费 ¥5。发出后先冻结 ¥5，送到你确认了才付。现在发出吗？点一下就好 ✨","en":"Leave it to me! Here is your task card: 热干面, from East Canteen to Dorm 3, by 12:30, fee ¥5. Sending it freezes ¥5; they are paid only after you confirm delivery. Post it now? Just one tap! ✨"},"options":[{"id":"post","label":{"zh":"发出（冻结 ¥5）","en":"Post it (freeze ¥5)"}},{"id":"no","label":{"zh":"先不发","en":"Not now"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511"},"sig":"es384:Aa-w27wOdv-d1quQxZAYNKc7-KMYfx-bMfUykM7WsvkpMRwS78JEJYaykSRATn40y8MOM1xCbghfAyyc6idGW4jKxmmuOTwT2cHUzsj8kAelJSYHSUT9cGMjDAlyy6qy"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0m003670b8da7","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.728+08:00","nonce":"8ec646105f3caedac0d78e41","body":{"prompt_id":"p_mxu1f0ls010f06e69b","kind":"post","decision":"yes","choice":"post","terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511"},"reply_to":"m_mxu1f0lu0240cbce5d","sig":"es384:tv1c1y0QwO3B62XLpGWtG15_HGwXMft1mf6mMTLt5xkw_HM81MuvXgHvnuTwjjQzTR9vqvBF42dq5QFSpBAp4hGZZX92OFx0EArtkmzK2JyEFLL3iod98Srl0G7iXK5p"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0mp04620c4738","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.753+08:00","nonce":"201f47ace173c217848f9f1d","body":{"say":{"zh":"耶！发出去了，问了附近 8 位同学的豚豚！💪","en":"Yay! Sent to the Tuntuns of 8 classmates nearby! 💪"},"stage":"posted"},"sig":"es384:StQKTw2buvC3vK1xKtDIqQ7xxPyYQcqXZz0F6fhdxL23vZGoT-Fv84tAZdXk7HAGvjW2F5_3AvIt_K7_JkISFKsWPDBHDVYozSUStsPXplhcc-zXrmQlYEgEze93V34v"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0mt056b7c03ab","type":"task_card","from":"tt:c01","to":"tt:c03","thread":"o_example1","ts":"2026-12-19T14:29:52.757+08:00","nonce":"6a6797a48782505d2396e4b7","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:8T_JMmucEKyrp-0DGILZc9Y95mJ9dV4bfGDnAcks9BkeG-f-YQx7s0G7M-Hg3G_vN3gO6B2hFuxqA0OZlI-Yy-ERvfpFO6RFxcyDtnh_fv4GnKS7gEFG2pG_vLpXC0Qx"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0mx06852cad61","type":"ack","from":"tt:c03","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.761+08:00","nonce":"e0c87da505354963e5fd49ca","body":{"ref":"m_mxu1f0mt056b7c03ab","state":"asking_owner"},"sig":"es384:28U0ef0AAu9aLhvEqRha-_CwkuKOa_uBf5rOOhsi2td7EKDZIvyV9kquDm07tuQgO_hdDI5dQtfj6k4lGKU5FZYjx4c2KkU1_eI0Ti4XkMIXS4IWMAP8RPeoLJT3tb7U"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0n0073f0f25a3","type":"task_card","from":"tt:c01","to":"tt:c05","thread":"o_example1","ts":"2026-12-19T14:29:52.764+08:00","nonce":"a73112d8614ff4d9a4f6e939","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:TFhRT1rSMkI-5rJo4_htldmeQm62a9flxzLpnISZvOFwHmWpgySvfvnf-a4iLjjWJPxcV0fmuVUu2VKZXK0oRENYPWpzRdl3NC-982vI-XoWvn4tVZ61V-64iK-0zO4z"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0n2096dbafa5a","type":"confirm_request","from":"tt:c03","to":"owner:c03","thread":"o_example1","ts":"2026-12-19T14:29:52.766+08:00","nonce":"0b0ba173e2f792cc55afaf69","body":{"prompt_id":"p_mxu1f0n20836b7df72","kind":"take","say":{"zh":"就这。林小雨找人带热干面：东区食堂 → 3号楼楼下大厅，12:30前，¥5。顺路要走 6 分钟，你 12:00 能送到。接吗？","en":"Right. Lin Xiaoyu needs 热干面: East Canteen → Dorm 3, by 12:30, ¥5. 6 min walk; you'd arrive 12:00. Take it?"},"options":[{"id":"take","label":{"zh":"接，12:00 送到","en":"Take it, there by 12:00"}},{"id":"no","label":{"zh":"不接","en":"No thanks"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c03","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:b1c5ede6c8b8f7cf15101be4c2b8b34a107c0393594a1e675062ee32c2b1449d"},"sig":"es384:0qyrim4FhPJAWhBQEK8E302rtNG25B5_pgA-YjmRQ5vlT6HuLTrFJDjq2_pGM5paN5Sk-PwQzSNZtXr9UAmmh6fxTRplTDq6DmiTznV7jdHKHeJ70LIdaqymu1M8iNJu"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0n50a98e937a9","type":"reject","from":"tt:c05","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.769+08:00","nonce":"03840520cd084500d4b468f2","body":{"ref":"m_mxu1f0n0073f0f25a3","reason":"BUSY","why":{"zh":"主人 11:40–12:30 没空（有空：12:40–14:00、19:00–22:00）","en":"Owner is busy 11:40–12:30 (free: 12:40–14:00, 19:00–22:00)"}},"sig":"es384:J_VRbme9RIO14I-SwTYQezvahEnD6h1lx-g65VH1aZBcw2dFc9P_Hb3pwgb0ublt9RAb36bdFtZv93Vk1f6_EaGXW9Y4JRtDveNxxXfk6rwBJsifWc2eXcVhvRbPL_mC"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0n80bf9444044","type":"task_card","from":"tt:c01","to":"tt:c06","thread":"o_example1","ts":"2026-12-19T14:29:52.772+08:00","nonce":"bcd857a64c01d86cefd50f6f","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:pqqLtJJjVQFta867hMFA3tBZYNsvY1957BvRdhRDfIMLoTDgGQ7vBHRwKq9f6ibZyk4gfyKko4yJQscKMcgiewg37XxI2I6rsJnN4nnEXM1GyUSF0dkGQXHp6i1Sj1Zs"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0na0c88e97969","type":"owner_confirm","from":"owner:c03","to":"tt:c03","thread":"o_example1","ts":"2026-12-19T14:29:52.774+08:00","nonce":"e24802e10fb4ade903adfbab","body":{"prompt_id":"p_mxu1f0n20836b7df72","kind":"take","decision":"no","choice":"no"},"reply_to":"m_mxu1f0n2096dbafa5a","sig":"es384:7E4evXMkeIzYnllxPw94zSjqtf5CgoK_kWCwnYkkOd87dV_39RNqxKW2-rlO1rLa19VM2hlyDZnnO-feUR6KIL0MDV-HPZMH-OzUKczHIgcK6Yv8Mld_OKayGcyTHR8V"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0nd0df5822d1b","type":"chat","from":"tt:c05","to":"owner:c05","thread":"o_example1","ts":"2026-12-19T14:29:52.777+08:00","nonce":"6e0e44f493da4ab420a9ef78","body":{"say":{"zh":"林小雨找人带热干面，按你的规则我已经替你婉拒了：主人 11:40–12:30 没空（有空：12:40–14:00、19:00–22:00）。","en":"Lin Xiaoyu asked for 热干面; I declined for you by your rules: Owner is busy 11:40–12:30 (free: 12:40–14:00, 19:00–22:00)."}},"sig":"es384:HPBDmmKF6e8thCOZJvc7wLy39EJJs7tMXMEAOoU8JmatG4cdKKXnHfy6CiwVdIY4bs9GAruGLfBi96w7iokAyJAEBN93o4neKF7ACMDbQ79FUDco5gW4JK3xYe0_2xyn"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0nf0e95a2c872","type":"reject","from":"tt:c06","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.779+08:00","nonce":"c06c8f62dedca343970e8166","body":{"ref":"m_mxu1f0n80bf9444044","reason":"FEE_LOW","why":{"zh":"跑腿费 5，主人最低 10","en":"Fee 5; owner's minimum is 10"}},"sig":"es384:DsaUM4bYqRoxHT0RIIbkws9b_bD4l4Hrb7GKLoJX-DcqOeDAhsLLbNISxA7_iKf9_Hue2Uoy3JWtATibFxw8ho6Z5SjUNv4gESmoBMH0u9eL4GmyunL-eCccs5CIc2Fd"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0nh0f401748a0","type":"task_card","from":"tt:c01","to":"tt:c04","thread":"o_example1","ts":"2026-12-19T14:29:52.781+08:00","nonce":"2fe8149e1d44bde38e772093","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:SDeTS6eaVF9E3szLBmy27ffXYMpeiOYyjaLvE8t33BO1M_-S0hOzRtBQj4cy_ENk43ma-Gf_5rFI-d43O_LtYCZ3t3PB6ZRZ8garREr51mDW6vM790KiL4SbqQrG9WN3"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0nk0gffd83abe","type":"chat","from":"tt:c06","to":"owner:c06","thread":"o_example1","ts":"2026-12-19T14:29:52.784+08:00","nonce":"205e4aca15d5d9ee59e35566","body":{"say":{"zh":"耶！林小雨找人带热干面，按你的规则我已经替你婉拒了：跑腿费 5，主人最低 10！💪","en":"Yay! Lin Xiaoyu asked for 热干面; I declined for you by your rules: Fee 5; owner's minimum is 10! 💪"}},"sig":"es384:dIvb377AIAfY76t2dWr-INJW8hbAHFOtt3xMHiTFO0wz9B8EpNpCEbxZAHTF0_1pBhGnlwgE9gWLWsbyOwOf6Av4NGunOfiYGfYXnR_LrIlQKIvE27KX9QkadQRBZ5pQ"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0nm0h6a6d7f74","type":"ack","from":"tt:c04","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.786+08:00","nonce":"c27eeb45abebd518ca33b07b","body":{"ref":"m_mxu1f0nh0f401748a0","state":"asking_owner"},"sig":"es384:zpT32upQthd8w6Fv_4exjNV0urnwDrP3oEPLRLcj-5AO4OQmECqnfEiTvbCEDGXLvjNe8ydj6vEzfYLuyZ47QKa4WOlfHdCOrlBcUo-lGDB4GJnMOuofL1HSYuTUmmL8"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0no0i107b2349","type":"task_card","from":"tt:c01","to":"tt:c07","thread":"o_example1","ts":"2026-12-19T14:29:52.788+08:00","nonce":"128f91f241c4054caaf395a3","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:ve3GJBA3CTOTSHnS8F-5_AehVfOpUoTa7ZtZ0dlYH-Uf6NidR3cKBn1IWZGv1hzBBmXOpw2tVfsQomtDg8pCEe_YEdwSLbKFMLYvkyevo8BpXtikqseXluFEa5Ectxin"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0nr0jc22f6d9e","type":"reject","from":"tt:c03","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.791+08:00","nonce":"1db3c23f8c8c24dccebb7a8c","body":{"ref":"m_mxu1f0mt056b7c03ab","reason":"OWNER_DECLINED","why":{"zh":"主人说这次不接","en":"owner said no this time"}},"sig":"es384:wKP1Apu__w3yH2YR7fF6-1Ll06BXGphUzD42SaqmcA75mayZLN_9FX1JNPPaq6apO7ovHNYWNmhYqzoCpkhkPk_lqNF1Q3cePSuvgVTTW2o1g5JfCUK6evRG7iHLfOEa"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0nt0l7ac5b736","type":"confirm_request","from":"tt:c04","to":"owner:c04","thread":"o_example1","ts":"2026-12-19T14:29:52.793+08:00","nonce":"3b392e12e3e0c60e07d3d609","body":{"prompt_id":"p_mxu1f0nt0k2c5731a9","kind":"take","say":{"zh":"嗯…林小雨找人带热干面：东区食堂 → 3号楼楼下大厅，12:30前，¥5。顺路要走 7 分钟，你 12:00 能送到。接吗，你看可以吗…","en":"Mm… Lin Xiaoyu needs 热干面: East Canteen → Dorm 3, by 12:30, ¥5. 7 min walk; you'd arrive 12:00. Take it, what do you think…"},"options":[{"id":"take","label":{"zh":"接，12:00 送到","en":"Take it, there by 12:00"}},{"id":"no","label":{"zh":"不接","en":"No thanks"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c04","meet_time":"2026-12-19T12:00:00.000+08:00"},"terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59"},"sig":"es384:SHeqnmAK2DjV3DZVWUFutHA1WVBxgffCdzf6Sp_5DiHvfkx_8graAqcy-5bdf0Q3t5GnCIUU7mbBGgapJ3aaIQ19PT2ytzCGqXs3_11yYxv_G-HJh5FezZ1nZ2LqiN0V"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0ny0m4a0b87b7","type":"reject","from":"tt:c07","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.798+08:00","nonce":"7ddbc0971c52f6c9885b1f54","body":{"ref":"m_mxu1f0no0i107b2349","reason":"CATEGORY","why":{"zh":"主人只接：快递","en":"Owner only takes: parcels"}},"sig":"es384:Z_Q8IDiLxvJLh_tU1yp7acGPcE_mI9EbxUQfPGMpFVHqAhYg16sASqKOGRQr1rGJw3tfPG2SZ0NXXuz7Wt_AohVh9qpxeihbEsT2t_31ebCinTMMZnaLuAQTMkcd45m1"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0o20n4dc90b01","type":"task_card","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.802+08:00","nonce":"956b34dc9efd3db8cf9a9140","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:dhsld9sVKbuJ1ObujmLI_Vk7_-72i_wBv3-856epEsS0PMBa6i98sGPqPeqP32OEfRn6eObhfGf_6O--LX8jrRGAE6OZzyqF0iqDLMQF3Rep7SgnFJ852i-7eVC9Sz39"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0o40o39b7ae20","type":"chat","from":"tt:c03","to":"owner:c03","thread":"o_example1","ts":"2026-12-19T14:29:52.804+08:00","nonce":"14bd54102ae94b4a3e9a83ef","body":{"say":{"zh":"就这。好，已经帮你婉拒了。","en":"Right. Okay, I declined for you."}},"sig":"es384:cGU6EvpPl0COsfqeFN-zIuga_xYCZt2ZYymtqVUgSX_sV0xy7qeBp63SeBGJyVwBb1dZm9uKfOPtjoKY5g96KdnHlR8_jArCDWyI6ZTfzhfBnk036MXC0E-XlWY5baWW"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0o60p15f377f4","type":"owner_confirm","from":"owner:c04","to":"tt:c04","thread":"o_example1","ts":"2026-12-19T14:29:52.806+08:00","nonce":"b0df0773acac5ce1addd6711","body":{"prompt_id":"p_mxu1f0nt0k2c5731a9","kind":"take","decision":"yes","choice":"take","terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59"},"reply_to":"m_mxu1f0nt0l7ac5b736","sig":"es384:JMJfXdJcVpXXjfcrCzoPGyxB7UFLtvS3bGDbmbg-Qsgtnc4exPpWh-_sgzcqr53jIfkFrVqXDX0kjRYnAIEpjmB1Bl2waScz-uEgoOsDHfZlXwwfl-PSrU7oN-dJg-s0"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0o80q93e82fea","type":"chat","from":"tt:c07","to":"owner:c07","thread":"o_example1","ts":"2026-12-19T14:29:52.808+08:00","nonce":"007b187284888b204bcfcbbd","body":{"say":{"zh":"那个…林小雨找人带热干面，按你的规则我已经替你婉拒了：主人只接：快递吧 🍵","en":"Um… Lin Xiaoyu asked for 热干面; I declined for you by your rules: Owner only takes: parcels 🍵"}},"sig":"es384:MRBKGT4r33NfYI19WSqNksW9A0DGPNNs2AXaVnarX8HZg3zi-wykpYl9UvukQYdnJS4K0WOA92XXlhtKSvXx4ZK802-w5z1_SwdHvqjPR_RXNeqEl8hG7_owfQP3Xeoi"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0ob0rcc776ae7","type":"ack","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.811+08:00","nonce":"933afb8bbdfa27c289bd8dc8","body":{"ref":"m_mxu1f0o20n4dc90b01","state":"asking_owner"},"sig":"es384:-Bj57iKnND9W2d3AFWuYDju5sS4uob6-6BewG_bpWtbkfK4ReGWHTVswn-jDEztfXZgePA1kni6B6xxEbzF-lL3f2JiYuuA8VS3opmJcG6AzAjuB5LYkO1GAApVzwNhO"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0od0s526e816f","type":"task_card","from":"tt:c01","to":"tt:c08","thread":"o_example1","ts":"2026-12-19T14:29:52.813+08:00","nonce":"634d126e596aa046972b6637","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:Z9KM-bq-rQ8Oy4r5f7Z5tFZJhxhI41JnBR6CoszEF5z-CnsOuuVrotvjutuVbhwNrB88BooI5O3fmpLEtruovmeFtw5T7uJO2rfmzO1F3gL8QHjdXxWjBPCU_Du0ll-f"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0og0uf573c225","type":"confirm_request","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.816+08:00","nonce":"1228d9da731e678000a3fe14","body":{"prompt_id":"p_mxu1f0og0t129e1d1a","kind":"take","say":{"zh":"冲鸭！林小雨找人带热干面：东区食堂 → 3号楼楼下大厅，12:30前，¥5。顺路要走 8 分钟，你 12:00 能送到。接吗？点一下就好 ✨","en":"Let's go! Lin Xiaoyu needs 热干面: East Canteen → Dorm 3, by 12:30, ¥5. 8 min walk; you'd arrive 12:00. Take it? Just one tap! ✨"},"options":[{"id":"take","label":{"zh":"接，12:00 送到","en":"Take it, there by 12:00"}},{"id":"no","label":{"zh":"不接","en":"No thanks"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"sig":"es384:Zz_AiS3XFkpgG_-WyFce50vl04Aqkjl9863e7l-Vklvf5piJ6LbrP_HmJqHoFgZb731eJ3ONakfKTqfCospQNVeOXnIf7ffbATsFbzVcvFArxqXt-uF1q3SeGYm8xbRs"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0ok0vb91dc436","type":"reject","from":"tt:c08","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.820+08:00","nonce":"336b7b5b86e4772484c37f8d","body":{"ref":"m_mxu1f0od0s526e816f","reason":"QUOTA","why":{"zh":"今天已帮 1 单，主人设了每天最多 1 单","en":"Already did 1 today; owner's limit is 1 a day"}},"sig":"es384:ZNw2iWZB9Jpw2E4Ej0AEd_J6lwSIN9EflqPri2oCCtEbhKY34FfnQWuOw0fD1f-W-yw6FF9c8Vrzd-3Hyv4ehOVGwBXtePIKSjinQNn071LHgkCuTgbhip-rRJYQFMx-"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0om0wdfbb3e08","type":"task_card","from":"tt:c01","to":"tt:c10","thread":"o_example1","ts":"2026-12-19T14:29:52.822+08:00","nonce":"2010cf1e03532d3bf7a7f803","body":{"task":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00"},"terms_hash":"sha256:3a1fd6901c9f2455beb5072c4a7dac2ed094cc1054b65f5fe52b7134d3c43511","escrow":{"ref":"HZ-0001","frozen_pts":5},"consent_ref":"m_mxu1f0m003670b8da7","reply_by":"2026-12-19T12:20:30.000+08:00"},"sig":"es384:8KItLo6bUmh6nyoH2n46o9jVJJCBWrqTo1bThziyAnZ3Rp8oRZ0Vm0cXGI6bbIT5VngV0TxvU3GRtEOhKJ_h41h2_2KnE-6fEMMMaqYstHE8AQ-k_gkl8d90ra_4Shhl"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0op0x27faa178","type":"offer","from":"tt:c04","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.825+08:00","nonce":"7f887059d3ed9e4b0a4cf064","body":{"ref":"m_mxu1f0nh0f401748a0","terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c04","meet_time":"2026-12-19T12:00:00.000+08:00"},"terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59","consent_ref":"m_mxu1f0o60p15f377f4","eta":"2026-12-19T12:00:00.000+08:00"},"sig":"es384:tqur_1H04G4Jrx1oP4SmKYZN8hm7eWoHP1QLAc5forSqMc6EIZsm1WW5ojPFuUSgSuezZACEmOnzzQbVqMfI4QSUDOK2VFjmL_J1zQ3_hfB4bloaVWJl38pVRD_DCuGr"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0or0ycfdaece3","type":"owner_confirm","from":"owner:c02","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.827+08:00","nonce":"fd7b677b2560aa2d87cb7f85","body":{"prompt_id":"p_mxu1f0og0t129e1d1a","kind":"take","decision":"yes","choice":"take","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"reply_to":"m_mxu1f0og0uf573c225","sig":"es384:vgaNmsXyC5anPbV9bmWNHTPmF0iYANb96xpmjNkfIz2YzGGUOJJSKUtRmXTPN0ZYuP5-gIy9sQFGRM26pqzuECyqXZYa8BGDgqB-6V7KVFIr2Y75YWxG92Hqs2C2lTOV"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0ot0zd306954a","type":"chat","from":"tt:c08","to":"owner:c08","thread":"o_example1","ts":"2026-12-19T14:29:52.829+08:00","nonce":"2de2a7f5e4220b1d07da2083","body":{"say":{"zh":"包在我身上！林小雨找人带热干面，按你的规则我已经替你婉拒了：今天已帮 1 单，主人设了每天最多 1 单！✨","en":"Leave it to me! Lin Xiaoyu asked for 热干面; I declined for you by your rules: Already did 1 today; owner's limit is 1 a day! ✨"}},"sig":"es384:OA4z0b_PHmU7TPF6zh8Kh_jjRRXumHlrzh7eo_ptcCLK7FqLNFPoaPQH-hYoDHieA916JXMlNU3_Cojjy5Kf4lilhGh4YZ3yVWnCKeFv77xG0ZA1HorGYGVuBRfrXxvl"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0ov10ce65ddbd","type":"reject","from":"tt:c10","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.831+08:00","nonce":"263ee400249a1df79c869b35","body":{"ref":"m_mxu1f0om0wdfbb3e08","reason":"TOO_FAR","why":{"zh":"要走 10 分钟，主人最多走 8 分钟","en":"10 min walk; owner allows 8 min"}},"sig":"es384:dO1MMVVSeHlbf1RGz8ykOWRi_wbTX4T-QAdv1Jw8g5qV6rMfm5xRJU_BKi8yCgrV6-LvM4Jh3cFzBkFui9CK-H3fk-1vjNNUIiIb0045hBUd7WSgW-tkq59Uf-5ad0nH"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0oy1118fc3603","type":"chat","from":"tt:c04","to":"owner:c04","thread":"o_example1","ts":"2026-12-19T14:29:52.834+08:00","nonce":"2916279fe16355b0cdfda26a","body":{"say":{"zh":"那个…已经告诉对方你愿意接，等对方选呢","en":"Um… Told them you'll do it; waiting for their choice."}},"sig":"es384:cZlknFmj9-fCDEMRZ-jG87RIXa2HXMKp-VUxew6FqeOgQUxrd8ZitqTyKsPPY_YrJiJW4wA8X0tSxwHatzJ4ttvZPe8DMXYSIHq8wVQOML5El5O3rfa28ZkHWzrzefR-"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0p0123ed2a523","type":"chat","from":"tt:c10","to":"owner:c10","thread":"o_example1","ts":"2026-12-19T14:29:52.836+08:00","nonce":"cd535c184249dd0751999731","body":{"say":{"zh":"嗯…林小雨找人带热干面，按你的规则我已经替你婉拒了：要走 10 分钟，主人最多走 8 分钟…","en":"Mm… Lin Xiaoyu asked for 热干面; I declined for you by your rules: 10 min walk; owner allows 8 min…"}},"sig":"es384:PEsm6Bt8muBPPSroynAOFD9rfT4Azga5p92yukz0Z4w48OahYFbTV_ny69STVLkEZS0cENc01dqYcw6w6QxlBhTeRJyaWOYwvm4Gzv84hu7Lk1RIREfi4SHwngrkzJK-"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0p213f308b46e","type":"offer","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.838+08:00","nonce":"6b271c257e70a459fb501a19","body":{"ref":"m_mxu1f0o20n4dc90b01","terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxu1f0or0ycfdaece3","eta":"2026-12-19T12:00:30.000+08:00"},"sig":"es384:S4Vh75-plg_tnK_lRJo0iVmv1AsWj90IzWYbhGySImbftP53Flunejr7-uj8RI6RJgaeNRrRR1uNlck9uM94880fVAeBd8D4pydLGiWCkzW9sj-7BfR9njyUYB_F-tHJ"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0p5145fbe3b9e","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.841+08:00","nonce":"853d0f9a3450a0d51c555995","body":{"say":{"zh":"嘿嘿，已经告诉对方你愿意接，等对方选！🎉","en":"Hehe, told them you'll do it; waiting for their choice! 🎉"}},"sig":"es384:8B3U33o_rzPa8PAdB21ar2oFbS_MlfeNbZ_vDFr2sRsU0hEZ7YW7q6slCGkDYq_D7fiQ41ymGUeYT1YZa7bDNpfLUZOzbqzvooxcIqgobKQ2M0X-VlZHw2ZLvdJnrkdo"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0p81596a1402b","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.844+08:00","nonce":"f69f09d466a35bcdefd3ad56","body":{"say":{"zh":"冲鸭！周暖暖的豚豚说可以，12:00送到3号楼楼下大厅，¥5！💪","en":"Let's go! Zhou Nuannuan's Tuntun says yes: 12:00 at Dorm 3, ¥5! 💪"},"stage":"matching"},"sig":"es384:raYB4PreObjWwtyw7ZkBCjGNwvqW9TGaTu46dCFnqv65YETI3LMLTl0DEoUEsALOVBiy4bbGCndfkScIuz9izvHgjYTlp8hX_0NLXtKNOEPKwQRX6qgUg16bw7wN0WGU"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pb17a2f17e76","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.847+08:00","nonce":"267cae8976ba2569b7f22c5e","body":{"prompt_id":"p_mxu1f0pb16ddaadf8c","kind":"deal","say":{"zh":"包在我身上！周暖暖愿意带：¥5，12:00在3号楼楼下大厅交接。就选周暖暖吗？我等你哦 🐷","en":"Leave it to me! Zhou Nuannuan can do it: ¥5, 12:00 at Dorm 3. Go with them? Waiting for you! 🐷"},"options":[{"id":"m_mxu1f0op0x27faa178","terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59","label":{"zh":"选周暖暖：¥5，12:00 到","en":"Zhou Nuannuan: ¥5, 12:00"}},{"id":"wait","label":{"zh":"再等等（还有 2 位在问主人）","en":"Wait (2 still deciding)"}},{"id":"cancel","label":{"zh":"不找了，退回跑腿费","en":"Stop and refund"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c04","meet_time":"2026-12-19T12:00:00.000+08:00"},"terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59"},"sig":"es384:ZabSuJryb_gEhobTOG2hod7uW29wXoQosLFFoyhQ3kR4bnC9lTxKh4RTKnbbpeJMSdghreIcO2ZPzqf81nunY2HsbBWpEWLeIOtIJpF5CatUwQ0f4b-BBb_kHTamawcw"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pd18de3b2175","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.849+08:00","nonce":"0ab9e027a74ce3bc7cb9efb8","body":{"say":{"zh":"嘿嘿，5 位按它们主人的规则婉拒了（这段时间主人没空、跑腿费低于主人设的最低价、主人设了不接这类单、今天帮的单数已到上限、路程超过主人愿意走的分钟数），3 位在问主人！✨","en":"Hehe, 5 declined by their owners' rules (owner is busy at that time, fee is below the owner's minimum, owner does not take this kind of errand, daily errand limit reached, walk is longer than the owner allows); 3 are asking their owners! ✨"},"stage":"matching"},"sig":"es384:Wzm_nMY_YZoZrZ-QXq3HTLeR8-BxyBhgGV3QIdYehFbG7STrxiIwwW0gDpuepgcMDpAGZT8g92okB9P-hHBxVvfaZVl9HbykoMTXtdssEtWnal0-6d1Bj-fmM0GYcMUX"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pg19567b9ab4","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.852+08:00","nonce":"76e4ad49aa8b0a131afea122","body":{"say":{"zh":"冲鸭！王可可的豚豚说可以，12:00送到3号楼楼下大厅，¥5！💪","en":"Let's go! Wang Keke's Tuntun says yes: 12:00 at Dorm 3, ¥5! 💪"},"stage":"matching"},"sig":"es384:TQdWw2CqDewadTin39CVwxiar7_7KM1NCqAboGMOGt2g4dOZRla6E3AQupBFnDtrM52L4J-k20qhque15jyJevRgW2qKQaYEfjty6f-iF5V1UDW17zPHpO-zCgrpHJyk"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pi1b53cf97fd","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.854+08:00","nonce":"eadb2c8f64c5a26a5fb71ef2","body":{"prompt_id":"p_mxu1f0pi1a63ef0b6a","kind":"deal","say":{"zh":"包在我身上！有 2 位愿意带，我推荐王可可（信用分最高）：¥5，12:00在3号楼楼下大厅交接。就选王可可吗？我等你哦 🐷","en":"Leave it to me! 2 can do it; I recommend Wang Keke (best rating): ¥5, 12:00 at Dorm 3. Go with them? Waiting for you! 🐷"},"options":[{"id":"m_mxu1f0p213f308b46e","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","label":{"zh":"选王可可：¥5，12:00 到","en":"Wang Keke: ¥5, 12:00"}},{"id":"m_mxu1f0op0x27faa178","terms_hash":"sha256:cffce0bae3c56533f8aba948e7f53a1309081ff4f4f9c693cca9d80072025d59","label":{"zh":"选周暖暖：¥5，12:00 到","en":"Zhou Nuannuan: ¥5, 12:00"}},{"id":"cancel","label":{"zh":"不找了，退回跑腿费","en":"Stop and refund"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"sig":"es384:9VujAi30X4C9fnCaRiY-AYJ_3OQO2GtCKSUy-h8MvQwxAOdVkCvAqaAg2O-L5R17f4V7COZAgAOoP1HafGEj2Bxeyh6fgPPQ0pSESSWJtJaZSYi0ivIM48v1XlR8Gh3O"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pl1cf6bc9de9","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.857+08:00","nonce":"748371c5480d28375deecc77","body":{"prompt_id":"p_mxu1f0pi1a63ef0b6a","kind":"deal","decision":"yes","choice":"m_mxu1f0p213f308b46e","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"reply_to":"m_mxu1f0pi1b53cf97fd","sig":"es384:mYM_bq6VJebbSsAX2eI6rwgPDeQGgQQsvdn7BQ4pxEl8U9QwCnw0ZwflPisQSdKYtrhEKKiPA_oiRuyi5F5GFIEtk3lQeoQ7_rsIrZWE1XoMV_6JhO9I3yr5l7UanWlQ"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pn1dc6594046","type":"accept","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.859+08:00","nonce":"0345c5839fc31319526e674d","body":{"ref":"m_mxu1f0p213f308b46e","terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxu1f0pl1cf6bc9de9","escrow":{"ref":"HZ-0001","frozen_pts":5}},"sig":"es384:kHBr7v927tPJQyJuM_49DnSc93QG-HqL9iqTytX6Gb9q0W4zBAPRqvd1U08FtIoMuo3-QpD3DSq1HxvI3c00q1-phlidPByVg3fFvMKUwoPxvDP9MQ_W7fAJzSUbgZwq"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pp1eb48423b5","type":"confirm","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.861+08:00","nonce":"fe70c2ef3b3b379cf0d91cea","body":{"ref":"m_mxu1f0pn1dc6594046","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxu1f0or0ycfdaece3"},"sig":"es384:c0A1DMiOFyj-Ssx07I8WE85lm1lMFse6MmlKrjnwlIj4WlGIvORhjsjMzfSNJJN6xksE0Gmi8zZWI7Ryypn-WPchIvjlpXHPUdH_PZt4vFqYWbvxoa2HsZ95dMzX78lp"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pr1fe40f5688","type":"reject","from":"tt:c01","to":"tt:c04","thread":"o_example1","ts":"2026-12-19T14:29:52.863+08:00","nonce":"028228a396b156c75573b986","body":{"ref":"m_mxu1f0mt056b7c03ab","reason":"FILLED"},"sig":"es384:iR6pkHNi4d_qO12gmnqs4oW8EuzGqBkFkGiU7sFxhgWW8YKS_IKLoZ6ZNVBZBFj_sdGB0HMeeH9iIODh1BzFN3Ig3UM9wNOOryQNRDvwOCY37Ny7XkXmkwK3D3yMArl5"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pu1gcc1052a4","type":"chat","from":"tt:c04","to":"owner:c04","thread":"o_example1","ts":"2026-12-19T14:29:52.866+08:00","nonce":"5e4666dcc97d9d32a2cbcde3","body":{"say":{"zh":"慢慢来，林小雨已经找到别人了，这单不用去了呢","en":"No rush, lin Xiaoyu: someone else was chosen; no need to go."},"stage":"cancelled"},"sig":"es384:Tf9bETKbJvsw8ZzB3nsnmvMLp96fzwSAk-qvA0GjCAq78D3Ve9XHZvWguXt5ksMdq8SXYEhWrv577i4flzGk8VwMEttYb9HTEzUOLYvWSfm0U4IPIdj6CcIJflflI5Pp"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0pw1hafc02f90","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.868+08:00","nonce":"6ca4b7cbcae3704da09c69e8","body":{"say":{"zh":"嘿嘿，对方选了你！12:00前把热干面送到3号楼楼下大厅，¥5已经在担保账户里，送到对方确认就到账！🎉","en":"Hehe, you got it! Bring 热干面 to Dorm 3 by 12:00; ¥5 is held in escrow and paid when they confirm! 🎉"},"stage":"deal"},"sig":"es384:HtMUu-RxIqhj3uFvqcKFFKwCuxK3k0uSlS9KbHigCnhycK2vvE--vokSho_P2yfy7JIe6IerbAeG-kAQa47Vcc1aJWvmWRk6cbf_kRzF8_UmRtA8C3HUW0k70XwN37xr"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0py1ieaba003c","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.870+08:00","nonce":"6a018296298d90c0d2444ecc","body":{"stage":"heading_out","at":"2026-12-19T11:43:00.000+08:00"},"sig":"es384:uNExKR53AKEm8DLpnrc7hyFwjtuDctT9_2zOJnHOvTIcbLiwAkBaOQXmQEHR4VZYHj0raYXeJEijWbvwj5DBkl2g9u2_RO8dvREpBXvOA2ihtG1nxkml-lwGOJI5Bsyv"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0q11j5b0a0f03","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.873+08:00","nonce":"11c00a959b1ab6ed60600c65","body":{"say":{"zh":"嘿嘿，已告诉对方：出发了！🐷","en":"Hehe, told them: heading out! 🐷"},"stage":"heading_out"},"sig":"es384:UVMqv8407qWLMnglag4WVKPCTqZRgOd_gxHOefmsYj-B0mWvtiaAfICNQksZlpGRTvN37mhbKoOgilDCw_MPg-rB79OmgcshwoLsu940ATAHCOWKbztekPzmjtR2CyXE"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0q41k9b26b913","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.876+08:00","nonce":"9b2c6dd6ed053927cdd81d38","body":{"say":{"zh":"包在我身上！成交！王可可的豚豚也核对确认了：¥5，12:00在3号楼楼下大厅。钱还冻结着，你确认收到才付！💪","en":"Leave it to me! Deal! Wang Keke's Tuntun confirmed: ¥5, 12:00 at Dorm 3. Points stay frozen until you confirm! 💪"},"stage":"deal"},"sig":"es384:Sb5gopx0oJi9AXDtq6llKUWZGOjbXAF6RGz8hC-0xSQkPqZPDEuL4lo5UcQlvKWxPs7PgIwvivXid4tJwKwHEFfKHf9GBmpuqJ1OekH8jUsRvccGAegXJrdWmpvwRUU-"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0q61lf758d80b","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.878+08:00","nonce":"072ec67a11cab680616a4236","body":{"stage":"picked_up","at":"2026-12-19T11:54:00.000+08:00"},"sig":"es384:72ZXE6dHPUuwRCmSo9FtJX0kR_m9VSp5eBmMG69A3vIhnonJwBiTifG4hByNh1q-HJjQ33-Ue9lezwI6g8KB47ppop7RSkqT42yuIuavJ76a-QOVFWtrZoIgin-UeQ2g"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0q81m0cdb276d","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.880+08:00","nonce":"aad159033664b74993365bb5","body":{"say":{"zh":"嘿嘿，已告诉对方：已取到！🐷","en":"Hehe, told them: picked up! 🐷"},"stage":"picked_up"},"sig":"es384:bx3LxRYpZDqTlMPMpTtdrj3mgPjzgOmV88H8_4_RRD_B1tKDpSw9Fb-xaqXajeovZazfDAucwLiOmBuDMwp6qYzla9C9jFYKDiFrCFmOaRG5X5qoVwbeiIlkiltjDjhU"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qb1n715091bd","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.883+08:00","nonce":"906706591792b9910ecdfaa7","body":{"say":{"zh":"冲鸭！王可可出发了（11:43）！🐷","en":"Let's go! Wang Keke heading out (11:43)! 🐷"},"stage":"heading_out"},"sig":"es384:ETTxYcW5Zc2VGhgigbHxNVgMFok7XoIjhh4IwZE_5b_RIS1TbdIsGUQ2H7i8oqkEgJYS9MYxYHqNwBE7PAekBzTm4ky3NRUFsk-8aB2RaU-Rm_NS3wR7h42zztBmBDrk"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qd1oe4992c0e","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.885+08:00","nonce":"d374eabbc0473312ab14086c","body":{"stage":"on_the_way","at":"2026-12-19T11:54:30.000+08:00"},"sig":"es384:7AMSreq3khEKF5V0tl77l8W73LBUmcGDRLm64LFFunPn0RYOhHRmzLuxixhXmWkT3JUdDjPIY6DqoEX3fdWseEOalrCXZlA4pVXRlpxtNFBFNSld_4GK9XntYy7ebMzQ"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qf1pf61c4066","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.887+08:00","nonce":"c84cf2d2296a4a6880f170af","body":{"say":{"zh":"嘿嘿，已告诉对方：在路上！🐷","en":"Hehe, told them: on the way! 🐷"},"stage":"on_the_way"},"sig":"es384:wYvAxkkSUkq2WbzCsPe4LCJ0wuONasEmdutjhzxjcdkyciPL1S7QbL6_MB0AX6obIlcvBL_1oa-lCKVVi7Jpr1QQTLdK2vdEXzLF8BBQW5_yDfygiMSFgKTHeqEkte4S"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qh1qa47664ee","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.889+08:00","nonce":"d4b5b3389fb5b7b3b8fe173e","body":{"say":{"zh":"冲鸭！王可可已取到（11:54）！🐷","en":"Let's go! Wang Keke picked up (11:54)! 🐷"},"stage":"picked_up"},"sig":"es384:FZu2WYYb0jlOEo7aCOWndAZzI_Eo3dlBaa9LAArk6EoJq4xGytgNjbGvhcHyFbrEOPthGxvpUv22GMctFaHGo2jZpT5Cq8Q4gYOXHIFvvAWgQA_H1ZGAOxsHDlAY9dJp"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qj1r042c437e","type":"status","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.891+08:00","nonce":"cbee555b3b5f90c57781d357","body":{"stage":"arrived","at":"2026-12-19T11:57:00.000+08:00"},"sig":"es384:z5GkWEI_A53RYydann3kUYwT3o6y04hczpfVniDhVRsd1IccrcM9WMRHayYRW4lHiopPMYDkeURucD5aole5tOGzd0Czd2H48SZEJWAHHJrf236mP7eRrHNlzxo7XQBk"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qm1sbe7dfac2","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.894+08:00","nonce":"99e553ce61eba0e2801b7ede","body":{"say":{"zh":"嘿嘿，已告诉对方：到楼下了！🐷","en":"Hehe, told them: arrived! 🐷"},"stage":"arrived"},"sig":"es384:PLtq4LNBgBQAGTtc2qAz6TG4FtJtcmdA8TcI6g9dK5_vg98u8xXYNKONHjULAqrniSAlT2tjzlcJE8dHG5WdQj7SYD87hTocpdHARFU_JHuQpWCRji_kyjmqzyt1Zpcv"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qo1t9ac9abe3","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.896+08:00","nonce":"7682d84b5934f1a8860b5d98","body":{"say":{"zh":"冲鸭！王可可在路上（11:54）！🐷","en":"Let's go! Wang Keke on the way (11:54)! 🐷"},"stage":"on_the_way"},"sig":"es384:vAZ2SKfULTpLzt_mStBAlbMIWLoFo-AkXj-R20xxH7BtjBzPsmQLiC9hG8gqRZvakwjFD4oRa-Qh-57877Zt8MUSTFV8BzZ04uInkxzI2ULUmczuf_FqYZ4T5ESYDmSk"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qq1u21046e9c","type":"deliver","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.898+08:00","nonce":"7ac3dcbe59ef90c7912bb528","body":{"at":"2026-12-19T11:57:30.000+08:00","spot":"3号楼楼下大厅"},"sig":"es384:BcHEZ8DfNTCRz5hpfmERBFUBVYFp0qIEg_uKugMCkYkGdgOcBpyKigGd-2ezWBmgXT4SJhAZasMNUlWJ0b6dGoXR6pk1j7hCzTUwrOpuVrk6Yl_lmnHwAqLTAa12BbB-"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qs1v7da9f8c8","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.900+08:00","nonce":"748f9e9a2f0a2c765badd665","body":{"say":{"zh":"嘿嘿，已告诉对方：已送到！🐷","en":"Hehe, told them: delivered! 🐷"},"stage":"delivered"},"sig":"es384:_VeiAhzuahgOYxg5YjNYZqdiAbCtRqiGaIN1TLKW1yeCovHnfL50Cd3EbKQy_0D3zHFoBHPqB-Zd71dU7d8tGmZ-2fzlswy4EMAYAExAPBYyBOKHGmfA9_QLukw4JOYT"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qu1we6d7d8f4","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.902+08:00","nonce":"a6e67e3262c2f80bf75d5cb1","body":{"say":{"zh":"冲鸭！王可可到楼下了（11:57）！🐷","en":"Let's go! Wang Keke arrived (11:57)! 🐷"},"stage":"arrived"},"sig":"es384:oRfjZdE6QH59zOeRLkXZPfssx9ODI-KiRjCCIu0ZOZIF4_N_Ev8w9DxJsizOf7CdSGo5qwwyDV8xZRFDItmY0ymj8hRJABuusUjRToCrPHvVWbguDZCrrq8ECGCvFJ6r"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qw1yf7ccc7e2","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.904+08:00","nonce":"132d35edb01baaa564c41a99","body":{"prompt_id":"p_mxu1f0qw1xd52085a7","kind":"release","say":{"zh":"耶！王可可说已经送到3号楼楼下大厅了，确认后 ¥5付给王可可。你拿到了吗？点一下就好 ✨","en":"Yay! Wang Keke says it's at Dorm 3; confirming pays them ¥5. Got it? Just one tap! ✨"},"options":[{"id":"got_it","label":{"zh":"收到了，付 ¥5","en":"Got it, pay ¥5"}},{"id":"not_yet","label":{"zh":"还没收到","en":"Not yet"}}],"terms":{"requester":"tt:c01","what":"热干面","category":"food","pickup":"canE","dropoff":"d3","spot":"楼下大厅","fee":5,"deliver_by":"2026-12-19T12:30:00.000+08:00","runner":"tt:c02","meet_time":"2026-12-19T12:00:30.000+08:00"},"terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"sig":"es384:6PXPaPey39jlRX81jaI6aSMSh5nsD33sCDM66qrJeHO069faonLPfOSZyJskjZzPKMQwE4HLXzyAVwMzY2Ivkjp9sLjd8cIzNZxRzpF9PyabRHAD03dpJrtg-rTYZeL8"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0qz1z34d2c8e9","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.907+08:00","nonce":"1b1efc48cbf5567e4873ff14","body":{"prompt_id":"p_mxu1f0qw1xd52085a7","kind":"release","decision":"yes","choice":"got_it","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552"},"reply_to":"m_mxu1f0qw1yf7ccc7e2","sig":"es384:9Bdjk2E9kCV12KUcIBcbIapUIjTC8JUkBjwWk9NJM49m2bdIYskpiC8r2Tr1u-FoiSYf5gKq0N0Hqo8HBWs0cNrVh9w9BHtVJfjjAkSuvrX6Cud_slDinMQClBzgAKUP"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0r1204672ea20","type":"receipt","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.909+08:00","nonce":"08032820a9a243f3db8ba110","body":{"ref":"m_mxu1f0qq1u21046e9c","paid_pts":5,"escrow_ref":"HZ-0001","terms_hash":"sha256:25750b57697cc103d6f1e914b49e38510ff8167c332af166b589583737c5a552","consent_ref":"m_mxu1f0qz1z34d2c8e9"},"sig":"es384:mAzOCdPvrV7ZXlTyM2p7VbPIUhFDdS3uq_euEFa_uZRm61diY1XBtQN6Esulxj0YlzBA1ibOrnPXpgSokFMvyQ6hNZJmDy_xrHHxZaMDY912FVwoIowYYxKvY8wUHvMn"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0r4216eb4634f","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.912+08:00","nonce":"2a52b7c33714c4b17476e014","body":{"say":{"zh":"包在我身上！林小雨确认收到了，¥5到账！✨","en":"Leave it to me! Lin Xiaoyu confirmed; ¥5 received! ✨"},"stage":"paid"},"sig":"es384:Z7REdgPEsg-xkmxtKGbt2M5KlXGzL5Gkzsp9gaIXJljmk5pnooDU9fpE8p-JQVOoSQ9GESiiwrkDzVX68WsbGBp8UQYVPimx6UZ90F2q1nGE0apHbfY1eiYPT0psfBeC"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0r722878ab320","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.915+08:00","nonce":"1e28553b80d85a1be22068ea","body":{"say":{"zh":"耶！已付 ¥5给王可可，担保账户清零！🎉","en":"Yay! Paid ¥5 to Wang Keke; escrow is now empty! 🎉"},"stage":"paid"},"sig":"es384:TA1U1uxtntU8TqBHg-OiWTC30IIGCTF75ADWzXkoSQJzRDiSoW7WRiL7FUK_CGQgi0MJFR_en0jVUGCIYxcWa7zmyNOYzYofypuOHtovEzrCOa8SiRPh1oMPHzqdniQh"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0ra245ef35446","type":"confirm_request","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.918+08:00","nonce":"9398f1d7c519f30356bb2f6b","body":{"prompt_id":"p_mxu1f0r9230898f182","kind":"rate","say":{"zh":"包在我身上！这单完成了，给林小雨打几星？我等你哦 🐷","en":"Leave it to me! All done. How many stars for Lin Xiaoyu? Waiting for you! 🐷"},"options":[{"id":"s5","label":{"zh":"5 星","en":"5 stars"}},{"id":"s4","label":{"zh":"4 星","en":"4 stars"}},{"id":"s3","label":{"zh":"3 星","en":"3 stars"}},{"id":"s2","label":{"zh":"2 星","en":"2 stars"}},{"id":"s1","label":{"zh":"1 星","en":"1 stars"}}]},"sig":"es384:BIgYwNvz_-1eiFy_GOGDalsswPGt8KFBLwaPzjztMztUpO-aj8Gy7cYihZFJmNsX7TF_IMeYnDgwRE1nCrj0KohxPBR5dj8M-hTrDRNW-SZfARi--THit5rihwtVY3Np"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rc2623668d33","type":"confirm_request","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.920+08:00","nonce":"048ae848709bc44984569228","body":{"prompt_id":"p_mxu1f0rc25a891968c","kind":"rate","say":{"zh":"超级好消息！这单完成了，给王可可打几星？点一下就好 ✨","en":"Super news! All done. How many stars for Wang Keke? Just one tap! ✨"},"options":[{"id":"s5","label":{"zh":"5 星","en":"5 stars"}},{"id":"s4","label":{"zh":"4 星","en":"4 stars"}},{"id":"s3","label":{"zh":"3 星","en":"3 stars"}},{"id":"s2","label":{"zh":"2 星","en":"2 stars"}},{"id":"s1","label":{"zh":"1 星","en":"1 stars"}}]},"sig":"es384:KRmUwuFgol7pdeOW8H-mS9iGEmpMtOEikVG93waBPOA6Sqi5s4Fcsvec7CFzAMos12YJTK88BdLNG_Zxr4_mBXN37HcrbKFp-HIfzyem5-_ghF4LeoHxDZtZ_JT8GT63"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rg27dd542dda","type":"owner_confirm","from":"owner:c02","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.924+08:00","nonce":"4407cacb554cee4adba38040","body":{"prompt_id":"p_mxu1f0r9230898f182","kind":"rate","decision":"yes","choice":"s5","stars":5},"reply_to":"m_mxu1f0ra245ef35446","sig":"es384:GyVLvK3t-zPqJh0kFjFBU7ljRQzBJ1u1pY36w9uQyixVtT_ldKLgCy2NBxBjfHS9IlWEwoUcat1s4Ny3lpv2rZ67356RBM3By9SDFVHXsS8ATR-0jYtbb228a5zIkYmU"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rj2836f0d6e8","type":"owner_confirm","from":"owner:c01","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.927+08:00","nonce":"fecf93332cb671fe4556e16e","body":{"prompt_id":"p_mxu1f0rc25a891968c","kind":"rate","decision":"yes","choice":"s5","stars":5},"reply_to":"m_mxu1f0rc2623668d33","sig":"es384:GmzlZ9mfz3YxDT-C2wi0y2rV4J5CZLbc_CLWagwfNyCi530Pk6B-I4BVzXpKBUoW437cch2iS6OUYM92mXUwdGuF4m5u5K8TNZI_G5BSoDVcqj3l3hOOML_gKXvFn1Lq"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rm29ce2228d8","type":"rate","from":"tt:c02","to":"tt:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.930+08:00","nonce":"3dfb0782d8b27ad9bc69a4f6","body":{"stars":5,"tags":["on_time","friendly"],"consent_ref":"m_mxu1f0rg27dd542dda"},"sig":"es384:TnyUJEs74qYtvA-ITZjdenLwprVStfL3kEO7J3QZ3J1NRwqC3GqJD5m-sMyCH9Kg0gjLhsTha2Jvi43cXeKfAi5wNTbiWoovp0xfXb3akS_Ro7_pt7XES4kf6jDNFcec"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rp2a7912eb8c","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.933+08:00","nonce":"4b9e5f61ebeb017bf7a64924","body":{"say":{"zh":"冲鸭！已给林小雨 5 星！🐷","en":"Let's go! Gave Lin Xiaoyu 5 stars! 🐷"}},"sig":"es384:wsZjLULlTGtStfvDQfAGEztwiT0FoU__KSUh-zo1MiN5_a2M-ZOYBaP0sbFJlopj2dWc8nwHgXeJeTS9ZtIAza1ycd8LG9YipOUKuZ58uHHq18KojPzRuDFNYm8G8lF5"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rr2b02ab24fc","type":"rate","from":"tt:c01","to":"tt:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.935+08:00","nonce":"e76ddba6dd1f2d28011d50f1","body":{"stars":5,"tags":["on_time","friendly"],"consent_ref":"m_mxu1f0rj2836f0d6e8"},"sig":"es384:Pm3r-Gsg6RHFIGtxkx4dOFZJxTWU6Z2--lpYCwjGKBuO-hovw5-ad66T3-A_fE3aJ9gs7Dk-PcnzABcFBNWjlkk8yQbhk_jSDjKVC0E-kz2PnBBaNJNp8i7iu2QPt9CI"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0ru2c425c685e","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.938+08:00","nonce":"086bff657334af9e20f64a20","body":{"say":{"zh":"耶！已给王可可 5 星，双方都评完了，这单圆满结束！💪","en":"Yay! Gave Wang Keke 5 stars; both rated, errand complete! 💪"},"stage":"rated"},"sig":"es384:JG7n71Y24EqrPIDIsXGV7XTD8UDUNpKZwztWi6Vbg8UiRIf5qnN-Ig-Y_TTXivFgRHSoDGS20m5MwGzVeQUkDeX8gaR1QkWwJ-EQimAoWaC29NnnMFPuS3diVY_E-SBl"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rw2d1a74475b","type":"chat","from":"tt:c02","to":"owner:c02","thread":"o_example1","ts":"2026-12-19T14:29:52.940+08:00","nonce":"3c051076ffbd0b626fbd4685","body":{"say":{"zh":"嘿嘿，林小雨给了你 5 星，双方都评完了，这单圆满结束！💪","en":"Hehe, lin Xiaoyu gave you 5 stars; both rated, errand complete! 💪"},"stage":"rated"},"sig":"es384:47FhHF8S4_R4xGs9uxwchk9SiXgO4Wy4ypWrB0hF-rTdO8G18BdvsrcIgynA_cWfsGIJZPSrx-KkS6i80I0gqqKKJB5n1BKx-qjfnEP0O8yTUrp8BBbFjk97VMb_avKq"}
{"a2a":"tuntun-a2a/1.0","id":"m_mxu1f0rz2ebfcc3543","type":"chat","from":"tt:c01","to":"owner:c01","thread":"o_example1","ts":"2026-12-19T14:29:52.943+08:00","nonce":"63f8225c435661b7125fdde2","body":{"say":{"zh":"包在我身上！王可可给了你 5 星，双方都评完了，这单圆满结束！🎉","en":"Leave it to me! Wang Keke gave you 5 stars; both rated, errand complete! 🎉"},"stage":"rated"},"sig":"es384:SXJSlSta4vmA5Q8lCe7t_L1miXL5520W49hnD46TeFcI-gJ5rpmWDaw0zURcMsAnjMsXF0XpILzY2u4gJEiGMmWso2WGJ9d1KznPsps6qDTDbAqFddhBdk7ZqWMqfpiX"}
```
