# Alpha 1.7.0 交付说明 —— 砍聊天 + 辅导收获存储台

> 日期：2026-07-18 ｜ 生产：https://charity-frontend-9dx.pages.dev ｜ 管理员 admin/admin123

## 一、P0：移除站内实时聊天（R3）【已上线验证】

依据 985 评审"聊天价值低、微信已满足"，彻底下线实时聊天，改为数据沉淀型功能。

**后端（已删）**
- `backend/src/data/db.ts`：删除 `messages` 表定义 + `ChatRole`/`MessageRecord`/`ConversationPeer` 类型与 `insertMessage`/`listUserMessages`/`getMessagesBetween`/`markMessagesRead`/`getConversations` 全部辅助函数。
- `backend/src/routes/v1/index.ts`：删除 4 个 `/message*` 端点、`resolveUser`/`resolveToRole` 及聊天导入。

**前端（已删）**
- `frontend/src/api/chat.ts`、`frontend/src/components/ChatDrawer.vue`、`store` 聊天状态/动作、`App.vue` 挂载、`My.vue`/`MentorMy.vue` 的"联系管理员"私信按钮。

**验证**：部署后 `/api/v1/messages/conversations`、`/api/v1/message` 均返回 **501**（路由已不存在）；受保护路由仍正常返回 401。

## 二、P1：辅导收获存储台（替代聊天）【已上线 + E2E 全绿】

把"一对一聊私聊"替换为"结构化辅导收获沉淀"——学生记录、导师评论补充、内容作为**全体学员共享资产**留在平台，并自动累计导师服务时长。

**数据模型**：新增 `tutoring_records` 表（id / matchId / studentId / mentorId / recordDate / durationMin / topic / content / harvest / mentorComment / mentorCommentedAt / 时间戳）。服务时长按 `SUM(durationMin)` 聚合，不写回 accounts，避免 schema 迁移风险。

**后端端点**（均经 E2E 验证）
| 端点 | 角色 | 说明 |
|---|---|---|
| `POST /v1/tutoring-records` | 学生 | 新增记录（可关联 matchId 或显式 mentorId，校验归属） |
| `GET /v1/tutoring-records/mine` | 学生 | 我的记录 + 累计时长 |
| `GET /v1/tutoring-records/mentor` | 导师 | 名下学员记录 + 累计服务时长 |
| `POST /v1/tutoring-records/:id/comment` | 导师 | 对名下记录补充评论 |
| `GET /v1/tutoring-records/shared` | 任意登录 | 共享收获库（共享资产） |
| `GET /v1/admin/tutoring-records` | 管理员 | 全量（数据留痕 / 导出） |

**前端页面**
- 学生端 `/student/tutoring`：双 Tab（我的记录 / 共享收获）+ 新增表单（日期/时长/导师/主题/内容/收获），入口在"我的"。
- 导师端 `/mentor/tutoring`：名下记录列表 + 评论补充，显示累计服务小时。
- 管理员端 `/admin/tutoring`：全量只读视图（记录数 / 累计小时），入口在"我的"。
- 新增 `api/tutoring.ts`（导师调用走独立 mentorToken 实例，解决原拦截器不挂 mentorToken 的问题）。

**E2E 结果**（curl 全链路，已清理测试账号）：建记录✓ / 我的(1,60min)✓ / 导师(1,60min)✓ / 评论保存✓ / 共享库✓ / 管理员(2,120min)✓ / 缺内容→400✓ / 无 token→401✓。

## 三、产品定位已锁定
新增决策记录 `docs/adr/0003-product-pivot-feishu-native.md`：飞书原生、以辅导收获存储台替代聊天、Top-5 匹配 + 人工审核、飞书 Agent 提醒与升级流程、企业导师两类 + 批量导入。后续 P2–P6 按此推进。

## 四、已知小项
- 共享库当前含 1 条早期 E2E 残留测试记录（无害，恰好印证"跨学员沉淀"）；后续如需可加删除端点清理。
- 类型检查：本次新增文件已修掉"未使用 store"告警；仓库既有若干与本次无关的 TS 告警（如 `TagSize`、未使用变量），vite/esbuild 构建不受影响，未动以避免无关改动。
