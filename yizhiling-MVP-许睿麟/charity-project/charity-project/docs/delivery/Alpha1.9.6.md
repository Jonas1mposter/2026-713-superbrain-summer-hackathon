# Alpha 1.9.6 交付纪要

> 发布时间：2026-07-19 15:30 UTC+8
> 范围：导师白名单微信号必填（前端+后端）+ 生产密钥轮换与重新部署

## 一、本次改动

### 1. 导师「微信号」设为必填项（用户要求）
**背景**：三振升级通知管理员时需要导师微信号作为联系方式。原系统仅学生表单有微信号字段，**导师表单根本没有该字段**，导致三振通知常显示"未提供微信号"。

**前端** `frontend/src/views/admin/AdminAccounts.vue`
- 在导师专属区域（`v-if="form.type==='mentor'"`）新增「导师微信号」`van-field`
- 加 `required` 属性（红星）+ `:rules=[{ required: true, message: '请输入导师微信号' }]`
- `resetForm` 已清空 `form.wechat`，无需改动

**后端** `backend/src/routes/v1/index.ts`（`POST /admin/accounts`）
- 新增校验：当 `type==='mentor'` 且缺 `wechat` 时返回 `400 {code:400, message:'导师微信号为必填项'}`
- 与前端校验形成双保险（前端拦截体验、后端兜底防绕过）

### 2. 生产 `CRON_SECRET` 轮换 + 重新部署（安全收尾）
- 旧测试密钥 `test-cron-secret-2026` 已失效
- 新密钥已通过 `wrangler pages secret put CRON_SECRET` 注入生产
- 已重新 `wrangler pages deploy`（含本轮全部代码改动）

## 二、验证结果（生产环境实测）
| 项 | 结果 |
|----|------|
| 导师无微信号创建 | `400 导师微信号为必填项` ✅ |
| 导师有微信号创建 | `200` 且 `wechat` 落库 ✅ |
| 新密钥触发 `agent-tick` | `{"code":0,"errors":[]}` ✅ |
| 旧密钥触发 `agent-tick` | `401 未授权`（已失效）✅ |
| 构建产物含「导师微信号」文案 | 已打入 `AdminAccounts` chunk ✅ |

## 三、上线后仍需用户执行（外部项）
### cron-job.org 定时任务（驱动三振提醒引擎）
本项目为 Cloudflare Pages，自身无 Cron Trigger，需外部定时器每 30 分钟调一次：
- **URL**：`https://charity-frontend-9dx.pages.dev/api/v1/admin/lark/cron/agent-tick`
- **Method**：`POST`
- **Headers**：`x-cron-secret: <本轮生成的新密钥>`
- **Cron 表达式**：`*/30 * * * *`（每 30 分钟）
- （替代方案：GitHub Actions `schedule` 或任意能发 HTTP 的定时器均可）

> 注：本轮生成的新密钥已注入 Cloudflare 生产环境；cron-job.org 配置时请使用此值（可从 Cloudflare 后台 Pages → Settings → Environment variables 查看，或直接向执行本次部署的会话索取）。

## 四、待澄清（飞书 @ 某人能力）
用户问"飞书机器人能不能 @ 某个人？"
- **结论**：能。飞书自定义群机器人发卡片/文本消息时可用 `<at id="ou_xxx">` 语法 @ 指定人。
- **前提**：必须知道对方的**飞书 `open_id`/`user_id`**（群内身份 ID）。当前系统只存微信号、手机号，**没有飞书 ID 字段**，因此暂时无法精确 @ 某个具体人。
- **若要实现**：需给管理员/导师新增「飞书用户ID」录入字段，并在三振升级通知卡片中 @ 该管理员。这属新功能，待用户确认后按 riper-5 规划执行。

## 五、版本
- `APP_VERSION = 'Alpha 1.9.6'`
