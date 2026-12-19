# 远程咖啡馆排班系统 · #34

**一家全靠远程操作机器人运转的咖啡馆，排班、换班、请假、工资都在这里完成。员工说一句话就能换班；店长一屏看完覆盖、成本和待批申请，一键批准。**

[在线体验](https://cafe-t06.besafr.app)（店长 PIN `2026`；`?lang=en` 切英文） · [员工指南](https://cafe-t06.besafr.app/guide/员工) · [店长指南](https://cafe-t06.besafr.app/guide/店长)

![店长后台：冻结表头的排班表、红色空缺、待审批申请](screenshots/2-admin-dashboard-zh.png)

## 亮点

- **两个身份，两套界面**：员工用手机，首页只有下一班、语音框、我的工时、我的申请；店长用电脑，一屏看完排班表、四个关键数字和审批箱。
- **自然说话，不用背指令**：“我下周三下午有课，帮我换个班”“今天四点我就得走”“下周想多排两个班”。语音先在自己的服务器上转文字，再由大模型理解，最后弹出确认卡，员工点“确认提交”才生效。实测 27 种说法 27/27 理解正确。
- **一键审批，自动推荐接班人**：推荐的人一定有空、已培训、没超工时，本周工时少的人排在前面。批准后班表立刻更新，找不到人的时段自动标成红色空缺。
- **改排班三种方式，规则只有一套**：点班次换人、拖到别人那一行、按“自动补排空缺”。每一次改动都重新检查可用时间、培训、每天 4 小时和每周上限，不合规就拒绝并说明原因。
- **成本和工资一眼看清**：人工成本对比周预算，接近工时上限的人自动提醒；工资表按打卡算到分，一键导出 Excel（只有数值，没有公式）。

![员工手机：说一句话，变成确认卡](screenshots/6-staff-voice-confirm-zh.png)

## 产品考量

- **店长是主角**：这是门店的管理系统，不是打卡工具。店长后台先摆出问题（空缺、超预算、待批、工时风险），再一键处理；员工端只保留员工真正会做的事。
- **模型只负责听懂，不负责算数**：大模型把一句话变成“换班 / 请假 / 提前走 / 多排班 / 查询”和日期、时段。哪个班、谁接班、合不合规、工资多少，全部由普通代码计算。模型把“明天”算错时，以代码算出的日期为准。
- **语音永远有退路**：录音不超过 12 秒，识别 20 秒超时；超时、没权限、浏览器不支持时都会说明原因，并把光标放进打字框。打字框和语音按钮一样大、一样显眼。模型不可用时，离线规则照样能理解同样的 27 种说法。
- **先确认，再提交**：员工的每个申请都先变成一句看得懂的确认卡（“把 周三 12/23 14:30–16:30 咖啡 2 的班换给别人，可以吗？”），点确认才交给店长；店长批准才改班表。
- **比法律更严**：每人每天不超过 4 小时，每周不超过本人上限，也不超过 24 小时（《劳动合同法》第 68 条）；工资至少每 15 天结算一次（第 72 条）；时薪从 ¥26 起，高于武汉非全日制最低工资 ¥24。
- **示例数据像真的店**：20 位虚构员工、两周排班、3 条待批申请和 1 条已批准的请假，打开就有内容可看。档案只记工作信息，不记身份证、手机号或健康信息。

## 验收标准 → 实测

| 评分项 | 分 | 实测 |
|---|---|---|
| 排班符合可用时间 | 30 | 两周共 178 个班，超出可用时间 0 个；每个推荐接班人、每个自动补排的班都由独立代码复查（`test/schedule.test.ts`、`test/roster.test.ts`） |
| 工时与工资正确 | 25 | 4 个手算例子全部一致，合计 ¥412.13；员工端、店长工资表、Excel 用同一个算法（`test/pay.test.ts`、`test/xlsx.test.ts`） |
| 读屏与语音 | 25 | 浏览器端到端 32/32 通过，axe-core WCAG 2.2 AA 0 个问题（中英文、手机和电脑）；自然说话理解 27/27（`docs/e2e-output.txt`、`docs/voice-eval.txt`） |
| 说明文档 | 20 | 本页、[详细说明](docs/DETAILS.md)、员工和店长各一页指南、`screenshots/` 8 张截图 |

单元测试 63 个，全部通过。页面底部的“验收清单”链接列出每一项怎么核对。

## 一键运行

```bash
cd cafe-34 && npm install
npm start                                   # 打开 http://localhost:5734
npm test                                    # 单元测试（63 个）
npm run e2e                                 # 浏览器端到端（需先启动服务）
npm run eval:voice                          # 27 种说法的理解测试（需要模型密钥）
```

| 环境变量 | 默认值 | 用途 |
|---|---|---|
| `PORT` | 5734 | 端口 |
| `CAFE_STATE` | `cafe-34/.state/state.json` | 数据文件，删掉即恢复示例数据 |
| `CAFE_ADMIN_PIN` | 2026 | 店长 PIN |
| `XAI_TOKEN_FILE` | 服务器上的密钥文件 | 理解说话用的模型密钥（只在服务器读取） |
| `CAFE_LLM` | 开 | 设为 `off` 时只用离线规则 |
| `CAFE_WHISPER` | `http://127.0.0.1:8910/inference` | 本地 Whisper 语音转文字 |

工作原理、数据模型、接口和边界情况见 [docs/DETAILS.md](docs/DETAILS.md)。

## 演示版的边界

- 店长 PIN 固定为演示用的 `2026`（可用环境变量 `CAFE_ADMIN_PIN` 换掉），员工端选名字即进入、不另设登录，方便评审直接体验；数据全部是虚构的示例店。正式上线前需要：每位员工单独登录、店长登录后发会话令牌并限制输错次数、Excel 导出和工资数据只对店长开放。
- 语音上传只接受浏览器录音格式（webm、ogg、mp4、wav），格式由文件头判断后明确交给 ffmpeg，不让它自动识别其他文件类型。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向（店长为主角、员工端只留真正会用的功能）、“模型只负责听懂、代码负责算数”的取舍、比法律更严的工时规则以及验收标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** 语音转文字用本地部署的 Whisper（whisper.cpp 服务，音频不出服务器）；把一句话理解成“换班 / 请假 / 提前走 / 多排班 / 查询”用 xAI Grok `grok-4.20`（6 秒超时，失败改用离线规则）。日期、班次、合规检查和工资全部由普通代码计算。
- **开源库：** exceljs（MIT，Excel 导出）、opencc-js（MIT，简繁转换）、tsx（MIT）；测试用 axe-core（MPL-2.0）和 playwright-core（Apache-2.0）。
- **测试数据：** 20 位员工、门店和两周排班全部虚构（`data/`），27 种说法的测试句在 `test/fixtures/phrases.json`，不含真人数据。
- **参考文献：** 《劳动合同法》第 68 条（非全日制每周不超过 24 小时）、第 72 条（工资结算周期不超过 15 天）；武汉非全日制最低小时工资标准。工作原理与实测见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Scheduling for a café run entirely by remotely operated robots.** Team members swap shifts, take leave or ask for more hours by just saying it; the manager sees coverage, labour cost against budget and pending requests on one screen and approves with one tap.

- Live: https://cafe-t06.besafr.app (manager PIN `2026`, `?lang=en` for English). One-page guides: [team](https://cafe-t06.besafr.app/guide/staff?lang=en) · [manager](https://cafe-t06.besafr.app/guide/admin?lang=en).
- Two roles, two clean screens: a phone home for team members (next shift, voice box, hours, requests) and a desktop dashboard for the manager (frozen-header schedule grid, red gaps, approvals inbox with suggested cover, cost vs budget, hours risk, payroll with Excel export).
- Free speech, not commands: local Whisper turns speech into text, Grok turns it into an action, and a confirmation card asks before anything is sent. 27/27 phrasings understood; offline rules also get 27/27 when the model is down. Code, not the model, decides dates, shifts, rule checks and pay.
- Measured: 0 of 178 shifts outside availability; 4 hand-worked pay cases match (¥412.13); browser end-to-end 32/32 with 0 WCAG 2.2 AA issues; 63/63 unit tests.
- AI use: all code was written by AI coding assistants; the player owned product direction, the "model understands, code calculates" trade-off, the hour rules and acceptance. Speech-to-text runs on a self-hosted Whisper; xAI Grok turns a sentence into an action; all staff and shop data are fictional.
