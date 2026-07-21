# 交付文档 · Alpha 1.9.1 — P4 增强：三振升级改通知管理员 + 未响应逐次留痕

> 对应 ADR：[0004-agent-reminder-engine.md](../../adr/0004-agent-reminder-engine.md)（变更记录段）
> 教程：[../tutorial/2026-三振升级教程.md](../tutorial/2026-三振升级教程.md)
> 生产环境：https://charity-frontend-9dx.pages.dev ｜ 版本：**Alpha 1.9.1**

## 一、本次改动（运营反馈增强）

### 需求 1：导师飞书未响应时，机器人每次都记录
| 文件 | 改动 | 说明 |
|---|---|---|
| `backend/src/data/db.ts` | 新增 `mentor_nonresponse_log` 表 + 2 索引；新增 `insertMentorNonresponse` / `countMentorNonresponses` / `listMentorNonresponses` / `summarizeMentorNonresponses` | 每次引擎判定某提醒在飞书未获响应即落一条记录；随 `ensureSchema` 自动建表 |
| `backend/src/agent/reminderEngine.ts` | 在到期飞书分支、`insertLarkNotification` 之后，调用 `insertMentorNonresponse` | **逐次留痕**（1 次到期 = 1 次未响应记录） |
| `backend/src/routes/v1/index.ts` | 新增 `GET /admin/reminders/nonresponses`（`?mentorId=` / `?summary=1`） | 后台可查逐次记录 / 聚合各导师次数 |
| `frontend/src/api/admin.ts` | 新增 `listNonresponses` / `nonresponseSummary` + 类型 | 前端 API |
| `frontend/src/views/admin/AdminReminders.vue` | 卡片展示「累计未响应 N 次」徽标；`load()` 拉取聚合 | 留痕可视化 |

### 需求 2：某导师三次未响应 → 通知管理员 + 提供微信号
| 文件 | 改动 | 说明 |
|---|---|---|
| `backend/src/feishu/sender.ts` | `notifyWechatHandoff` → `notifyAdminMentorEscalation(mentorName, mentorWechat, studentName, stage, adminUrl)` | 飞书卡片通知管理员，正文含导师微信号（取自 `accounts.wechat`，未填提示"未提供"） |
| `backend/src/agent/reminderEngine.ts` | 三振分支由 `notifyWechatHandoff` 改调 `notifyAdminMentorEscalation`（传 `mentor?.wechat`） | 自动升级目标由"运营"改为"管理员" |
| `backend/src/routes/v1/index.ts` | 手动 `escalate` 端点同步改调，移除 `OPERATOR_PHONE_LINK` 依赖 | 手动升级亦通知管理员 |
| `frontend/src/views/admin/AdminReminders.vue` | 按钮"升级微信"→"通知管理员"；状态标签"已升级微信"→"已通知管理员"；说明文案更新 | UI 一致 |

### 其他
- 版本号 `Alpha 1.9.0 → 1.9.1`。
- 移除死亡代码：`operatorPhoneLink` 辅助函数、`notifyWechatHandoff`（无其余引用）。

## 二、端到端验证（生产环境）

| 步骤 | 结果 |
|---|---|
| `GET /admin/reminders/nonresponses` | `{"total":0,"logs":[]}` —— 新表已建、可读 ✓ |
| `GET /admin/reminders/nonresponses?summary=1` | `{"total":0,"summary":[]}` —— 聚合接口正常 ✓ |
| `POST /admin/lark/cron/agent-tick`（带 `x-cron-secret`） | `errors:[]` —— 含新留痕代码路径的引擎零错误 ✓ |
| 错误密钥调用 agent-tick | `401` 鉴权正确 ✓ |

> 注：未在生产环境强制制造"连续 3 次未响应"以触发真实飞书卡片，避免向真实飞书群刷屏；逻辑经代码审查 + 引擎零错误运行确认。

## 三、设计决策
- 「三次」= 单条提醒线程内连续 3 次飞书未响应（沿用 `MAX_STRIKES=3`），与"每次未响应记一条"共同构成审计。
- 导师微信号取自**既有** `accounts.wechat` 字段（建表时已存在，无需数据迁移）；未填则在卡片中提示"未提供"。
- 升级后 `reminder_state.status='handoff'`，停止自动发送；`channel` 保持 `feishu`（最后通知渠道为飞书）。

## 四、你方待办（见教程与对话 To-Do）
1. 给导师补全微信号（后台账号 `wechat` 字段），否则管理员卡片显示"未提供"。
2. 轮换临时 `CRON_SECRET`（当前仍为 `test-cron-secret-2026`）并重新部署。
3. 在 cron-job.org 建 `POST …/api/v1/admin/lark/cron/agent-tick` 定时任务（头 `x-cron-secret`）。
4. 可选：用一条 overdue 测试匹配跑 3 轮 tick，验证飞书管理员卡片含微信号。
