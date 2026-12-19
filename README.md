# SAIG 2026 · T06 #32 巴公房子中英文住客助手

住客用手机打开就能用中文或英文问入住、早餐、这栋百年老楼的历史、周边和交通；每条史实都带出处；需要真人时一键转前台，前台在后台直接回复。

- 在线体验：https://bagong-t06.besafr.app （前台后台：https://bagong-t06.besafr.app/admin.html ，演示 PIN 2026）
- 说明（评审请看这里）：[docs-bagong/README.zh.md](docs-bagong/README.zh.md) · English: [docs-bagong/README.md](docs-bagong/README.md)
- 实施 SOP 和运行成本：[docs-bagong/SOP.zh.md](docs-bagong/SOP.zh.md)

## 目录

| 位置 | 内容 |
|---|---|
| `server/` | 后端（Hono），启动文件 `server/index.ts`；`answer.ts` 回答、`handoff.ts` 转前台和证件号删除、`kb.ts` 知识库 |
| `web/` | 前端：`bagong.html` 住客页、`admin.html` 前台后台、`src/` 页面逻辑 |
| `data/` | 巴公房子事实表（带出处）和中英文住客须知 |
| `kb/` | 知识库构建脚本和生成的 `kb.json` |
| `eval/` | 20 个订单测试问题、对抗问题和测评报告 |
| `scripts/` | 按钮检查、对抗测试、订房和截图脚本 |

## 运行

```bash
npm install
npm run build      # 构建前端和知识库
npm start          # http://localhost:8787 ；需要环境变量 XAI_API_KEY
npm test           # 118 个测试
```

本项目在豚豚（SAIG 线上赛的武汉城市 AI 接待员）的基础上搭建，原项目说明见 [docs-bagong/TUNTUN-BASE.md](docs-bagong/TUNTUN-BASE.md)。
