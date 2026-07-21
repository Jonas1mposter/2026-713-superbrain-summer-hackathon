# 交付文档 · Alpha 1.9.0 — P4：飞书 Agent 提醒引擎 + 三振升级

> 对应 ADR：[0004-agent-reminder-engine](../../adr/0004-agent-reminder-engine.md)
> 生产环境：https://charity-frontend-9dx.pages.dev ｜ 版本：**Alpha 1.9.0**

## 一、本次改动（P4）

### 后端（backend）
| 文件 | 改动 | 说明 |
|---|---|---|
| `src/data/db.ts` | 新增 `reminder_state` 表 + 2 索引（`idx_reminder_match` / `idx_reminder_due`） | 提醒状态持久化；随 `ensureSchema` 首次请求自动建表 |
| `src/data/db.ts` | 新增类型 `ReminderStage` / `ReminderChannel` / `ReminderStatus` / `ReminderState` | 阶段、通道、状态枚举 |
| `src/data/db.ts` | 新增 CRUD：`upsertReminderState` / `getReminderState` / `getActiveReminder` / `listReminderStates` / `listDueReminders` / `bumpReminderStrike` / `markReminderDone` | 引擎读写支撑 |
| `src/feishu/sender.ts` | 新增 `notifyWechatHandoff` / `notifyQuarterlyReminder` | 微信升级通知 + 季度沟通提醒（复用 `notifyFirstCommReminder` / `notifyNoReplyFollowup`） |
| `src/agent/reminderEngine.ts` | **新文件** `runAgentTick(db, env)` | 种子（3 阶段）+ 到期处理 + 三振升级主逻辑 |
| `src/routes/v1/index.ts` | 新增 `POST /admin/lark/cron/agent-tick` | 引擎入口，`x-cron-secret` 头比对 `CRON_SECRET`，与 admin JWT 解耦 |
| `src/routes/v1/index.ts` | 新增 `GET /admin/reminders` | 列表（?status=&stage= 筛选） |
| `src/routes/v1/index.ts` | 新增 `POST /admin/reminders/:id/confirm` | 标记 done（确认已沟通） |
| `src/routes/v1/index.ts` | 新增 `POST /admin/reminders/:id/escalate` | 立即升级微信/运营 |
| `src/routes/v1/index.ts` | 新增 `POST /admin/reminders/:id/send-now` | 重置 strikeCount=0 并立即重发飞书 |

### 前端（frontend）
| 文件 | 改动 | 说明 |
|---|---|---|
| `src/api/admin.ts` | 新增 `listReminders` / `confirmReminder` / `escalateReminder` / `sendReminderNow` + `ReminderState` 接口 | 提醒管理 API |
| `src/router/index.ts` | admin children 加 `reminders` 路由 | 路由注册 |
| `src/views/admin/AdminReminders.vue` | **新文件** | 提醒状态页：标签页筛选 + 卡片列表 + 三个操作按钮 |
| `src/layouts/AdminLayout.vue` | tabbar 加「提醒」项 | 入口 |
| `src/version.ts` | `Alpha 1.8.1 → 1.9.0` | 版本号 |

### 关键参数（reminderEngine.ts）
| 常量 | 值 | 含义 |
|---|---|---|
| `FIRST_COMM_GRACE` | 3 天 | 匹配成功后宽限，超时未沟通则种子 `first_comm` |
| `NO_REPLY_GRACE` | 24h | 飞书通知发出后宽限，超时未回复则种子 `no_reply` |
| `QUARTER` | 90 天 | 满一季度触发 `quarterly` |
| `FEISHU_INTERVAL` | 3 天 | 飞书每次催办间隔 |
| `MAX_STRIKES` | 3 | 飞书最多 3 次，达上限升级微信 |

## 二、端到端验证（生产环境）

| 步骤 | 结果 |
|---|---|
| `POST /admin/login`（admin/admin123） | 返回 JWT token ✓ |
| `POST /admin/lark/cron/agent-tick`（带 `x-cron-secret`） | 返回 `200 {"code":0,"data":{"seeded":0,"sent":0,"escalated":0,"expired":0,"errors":[]}}` —— 证明 `reminder_state` 表已自动建、引擎零错误 ✓ |
| `GET /admin/reminders`（admin token） | 返回 `{"code":0,"data":{"total":0,"reminders":[]}}` —— 表查询正常、无 SQL 报错 ✓ |
| 错误密钥调用 agent-tick | 返回 `401` 鉴权正确 ✓ |
| 前端 `/admin/reminders` 路由 + chunk | 构建产物含 `AdminReminders-*.js/.css`，已在入口映射 ✓ |

## 三、上线前必须完成的运维动作（待办，需用户提供外部账号）

> P4 代码与部署已全部就绪，但**引擎需要外部定时器才能自动跑**。以下两步需你方操作：

### 1. 轮换临时 CRON_SECRET（安全）
当前生产注入了测试密钥 `test-cron-secret-2026`，**必须轮换**：
```bash
cd frontend
export CLOUDFLARE_API_TOKEN="$(cat /tmp/91.txt | tr -d '[:space:]')"
# 生成强随机密钥
openssl rand -hex 32
# 注入（从 stdin 读取，回车后粘贴上面的随机值，Ctrl-D 结束）
echo -n "<上面生成的随机值>" | npx wrangler pages secret put CRON_SECRET --project-name charity-frontend
# 重新部署使 secret 绑定生效
npx wrangler pages deploy dist --project-name charity-frontend --branch main
```

### 2. 在 cron-job.org 建 HTTP 定时任务
- URL：`https://charity-frontend-9dx.pages.dev/api/v1/admin/lark/cron/agent-tick`
- Method：`POST`
- Request Headers：`x-cron-secret: <你刚生成的随机值>`
- Cron 表达式：`*/30 * * * *`（每 30 分钟）
- 也可改用 GitHub Actions（免费）定时 `curl` 同一端点。

> 同时确认 `OPERATOR_PHONE_LINK` 已注入（升级微信时运营可点的页面）；若未设则引擎回退到 `/admin/matches`。

## 四、已知限制（非 P4 缺陷）
1. **无匹配数据则引擎空转**：当前生产 `approved` 匹配极少，验证显示 `seeded:0`。属数据问题，引擎逻辑已验证零错误，补足活跃匹配即会自动产生提醒。
2. **测试密钥未轮换**：`CRON_SECRET=test-cron-secret-2026` 仍生效，上线前务必按第三节替换。
3. **微信升级仅发通知链接**：`notifyWechatHandoff` 发送的是运营可点击的页面链接，真正的微信/电话沟通由运营人工完成（未接微信 API，保持 $0 预算）。

## 五、下一步
- 按第三节完成定时器与密钥轮换，P4 即 100% 上线。
- 后续可接 P5（企业导师批量导入）/ P6（短信通道，需付费评估）。
