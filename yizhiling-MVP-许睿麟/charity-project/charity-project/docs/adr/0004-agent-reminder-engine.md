# ADR-0004：飞书 Agent 提醒引擎 + 三振升级（P4）

> 状态：已采纳 ｜ 日期：2026-07-18 ｜ 版本：Alpha 1.9.0
> 关联交付文档：[../delivery/Alpha1.9.0.md](../delivery/Alpha1.9.0.md)

## 背景

公益志愿者导师体系（"益志领公益集团"）依赖「导师 ↔ 学生」的长期辅导关系。已上线的能力（P0–P3）解决了匹配、审核、辅导收获存储，但**缺少主动的沟通保障**——匹配通过后导师可能迟迟不发起首次沟通、飞书通知发出后无人回复、满一季度后关系容易冷却。

需要一套**自动巡逻**机制，周期性地发现"该沟通却没沟通"的匹配，并通过飞书群机器人主动催办；当飞书催办多次无效时，升级到人工运营（微信/电话）兜底。约束仍是：**预算为 0，不能引入付费定时器**。

## 决策

落地一个**由外部免费定时器周期性触发的 Agent 提醒引擎**：

- **三阶段巡逻**（基于 `approved` 匹配行的时间线）：
  | 阶段 `stage` | 触发条件 | 场景文案 |
  |---|---|---|
  | `first_comm` | 匹配成功后超过 **3 天** 仍未建立首次沟通 | 首次沟通提醒 |
  | `no_reply` | 飞书通知发出超过 **24h** 仍未回复 | 未回复催办 |
  | `quarterly` | 匹配满 **90 天**（一季度） | 季度沟通提醒 |

- **三振升级**：每个阶段在飞书通道最多催办 **3 次**（间隔 **3 天**）；达到上限仍无响应 → 自动切换到**微信/运营**通道（`channel='wechat'`、`status='handoff'`），由运营带「手机号/微信」链接（`OPERATOR_PHONE_LINK`）接管。

- **免费外部定时器驱动**：不依赖 Cloudflare 付费 Cron Triggers。由 `cron-job.org`（或 GitHub Actions）每分钟/每小时 `POST /api/v1/admin/lark/cron/agent-tick`，请求头带 `x-cron-secret`（比对环境变量 `CRON_SECRET`）。该端点**与 admin JWT 解耦**，仅用独立密钥鉴权。

- **新表 `reminder_state`**：在 `ensureSchema` 的 `SCHEMA_SQL` 中新增，记录每条提醒的 `stage / channel / strikeCount / maxStrikes / status / nextSendAt` 等，支撑幂等种子与续发。

- **管理后台可视化**：新增「提醒」页（`/admin/reminders`），管理员可按状态筛选、对 active 提醒执行「确认已沟通 / 立即重发 / 升级微信」。

## 理由

- **预算为 0**：Cloudflare Cron Triggers 需付费 Workers 计划；用 `cron-job.org`（免费、永久 HTTP 定时）或 GitHub Actions（免费 2000 分钟/月）完全满足"每分钟探活、命中到期才动作"的轻量需求。引擎本身无状态、纯函数式跑 D1，不占常驻资源。
- **解耦鉴权更安全**：定时任务是机器调用，不该持有 admin JWT。独立 `CRON_SECRET` 密钥可随时轮换，泄露也不影响管理员账号。
- **三振而非一振**：给导师合理缓冲（首次沟通 3 天宽限、每次催办间隔 3 天），避免骚扰；真·失联才升级人工，节省运营精力。
- **飞书原生 + 微信兜底**：飞书是主沟通面（P3 已落地），但失联场景需人工，故升级到运营微信/电话，符合"不漏掉任何一段关系"的目标。

## 影响

### 代码改动
- 后端 `backend/src/data/db.ts`：新增 `reminder_state` 表 + 索引；新增类型 `ReminderState` 及 CRUD（`upsertReminderState` / `getReminderState` / `getActiveReminder` / `listReminderStates` / `listDueReminders` / `bumpReminderStrike` / `markReminderDone`）。
- 后端 `backend/src/feishu/sender.ts`：新增 `notifyWechatHandoff` / `notifyQuarterlyReminder`（复用既有 `notifyFirstCommReminder` / `notifyNoReplyFollowup`）。
- 后端 `backend/src/agent/reminderEngine.ts`：新增引擎 `runAgentTick(db, env)`，实现种子 + 到期处理 + 三振升级全流程。
- 后端 `backend/src/routes/v1/index.ts`：新增 5 个端点（见下）。
- 前端 `frontend/src/api/admin.ts` + `router/index.ts` + `views/admin/AdminReminders.vue` + `layouts/AdminLayout.vue`：提醒管理页与入口。
- 版本号 `Alpha 1.8.1 → 1.9.0`。

### 新增端点
| 方法 / 路径 | 鉴权 | 说明 |
|---|---|---|
| `POST /admin/lark/cron/agent-tick` | `x-cron-secret` 头比对 `CRON_SECRET` | 引擎入口，由外部定时器调用 |
| `GET /admin/reminders` | `requireAdmin` | 列表（支持 `?status=&stage=` 筛选） |
| `POST /admin/reminders/:id/confirm` | `requireAdmin` | 标记 `done`（确认已沟通） |
| `POST /admin/reminders/:id/escalate` | `requireAdmin` | 立即升级微信/运营 |
| `POST /admin/reminders/:id/send-now` | `requireAdmin` | 重置 `strikeCount=0` 并立即重发飞书 |

### 运维部署（详见 ../delivery/Alpha1.9.0.md）
1. 注入环境变量（均需 `wrangler pages secret put`，改后**重新部署**才生效）：`CRON_SECRET`（定时任务密钥）、`OPERATOR_PHONE_LINK`（升级时运营可点的微信/电话页）、既有 `FEISHU_WEBHOOK`。
2. 在 `cron-job.org` 建 HTTP 定时任务：`POST https://charity-frontend-9dx.pages.dev/api/v1/admin/lark/cron/agent-tick`，请求头 `x-cron-secret: <你的密钥>`，频率建议 **每 30 分钟**（`*/30 * * * *`）。
3. 部署命令：`cd frontend && npx wrangler pages deploy dist --project-name charity-frontend --branch main`（前端部署即同时打包后端 Functions）。

## 变更记录（Alpha 1.9.1 增强）

> 依据运营反馈，对三振升级做一次增强（详见 [../delivery/Alpha1.9.1.md](../delivery/Alpha1.9.1.md) 与 [../tutorial/2026-三振升级教程.md](../tutorial/2026-三振升级教程.md)）。

- **需求 1 —— 逐次留痕**：导师在飞书渠道每次被判定未响应（提醒到期仍未回复），引擎都会向新表 `mentor_nonresponse_log` 写入一条记录（`stage` / `strikeIndex` / `mentorId` 等）。新增只读接口 `GET /admin/reminders/nonresponses`（支持 `?mentorId=` 与 `?summary=1` 聚合），管理后台「提醒」页每张卡片展示「该导师累计未响应 N 次」。
- **需求 2 —— 三振通知管理员 + 微信号**：原"飞书×3 → 升级微信（@运营带手机号链接）"改为"飞书连续 3 次未响应 → **通知管理员**，并在飞书卡片中**附带该导师微信号**（`accounts.wechat`，未填则提示'未提供'）"。后端 `notifyWechatHandoff` 由新函数 `notifyAdminMentorEscalation(mentorName, mentorWechat, studentName, stage, adminUrl)` 取代；手动「升级」按钮同步改调，文案改为"通知管理员"。
- 设计决策：「三次」= 同一条提醒线程内连续 3 次飞书未响应（沿用 `MAX_STRIKES=3`）；导师微信号取自既有 `accounts.wechat` 字段（无需迁表）。

## 备选方案

- **Cloudflare Cron Triggers**：原生、零外部依赖，但**需付费 Workers 计划**，与 $0 预算冲突，否决。
- **自建 VPS / 云函数定时**：可控但需信用卡与运维，复杂度高，否决。
- **只发飞书不升级**：实现最简单，但"飞书失联"场景无人兜底，违背"不漏关系"目标，否决。
- **单振即升级**：实现更简单，但对导师骚扰大、运营成本高，否决（故选三振）。

## 安全备注

- 测试期曾注入临时 `CRON_SECRET=test-cron-secret-2026`，**上线前必须轮换为强随机值**（`openssl rand -hex 32`），并同步更新 cron-job.org 的请求头。
- `OPERATOR_PHONE_LINK` 指向的页面应仅对授权运营可见，避免泄露学生/导师手机号。
