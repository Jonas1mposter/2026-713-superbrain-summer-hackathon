# Alpha 1.9.12 — 数据看板聚合

**日期**：2026-07-20

## 背景

管理员后台的数据可视化分散在三个不同入口：「我的」页的运营看板 4 卡片、「风险」tab、「时长」tab。用户需求：将所有数据视图聚合到一个「数据看板」tab 中，内部再分子类目。

## 改动

### 新增文件

| 文件 | 说明 |
|------|------|
| `frontend/src/views/admin/AdminDashboard.vue` | 数据看板聚合页，van-tabs 分 3 个子面板 |

### 修改文件

| 文件 | 改动 |
|------|------|
| `frontend/src/views/admin/AdminMy.vue` | 移除运营看板 4 卡片网格、`dash` reactive 状态、`loadDashData()` 函数 |
| `frontend/src/layouts/AdminLayout.vue` | 底部导航「风险」「时长」→「看板」(icon: bar-chart-o) |
| `frontend/src/router/index.ts` | 新增 `/admin/dashboard` 路由（保留旧路由向后兼容） |
| `frontend/src/version.ts` | Alpha 1.9.11 → 1.9.12 |

## AdminDashboard.vue 三个子面板

| 面板 | 数据来源 | 功能 |
|------|---------|------|
| 📈 运营概览 | `listAccounts` + `listMatches('pending')` + `listEvents` | 4 卡片（学生数/导师数/待审核/活动数）+ 快捷入口 |
| ⏱ 导师时长 | `mentorHours` API | 导师列表 + 进度条（已用时长/年度上限），4 色警戒 |
| 🛡 导师风险 | `mentorRiskList` API | 风险评分卡 + 维度分解 + 重新计算 + 封号处理 |

## 技术说明

- 三个面板数据独立加载，懒加载——首次切换 tab 才拉数据
- 旧路由 `/admin/mentors/risk` 和 `/admin/mentors/hours` 保留，收藏链接不失效
- 运营概览的 4 卡片可点击跳转（白名单/匹配审核/活动管理）

---

## Alpha 1.9.12b — 活动学生/导师查看页面

**日期**：2026-07-20

## 背景

上次会议遗留的 Item ③：学生能看到自己被分配的活动，导师能看到自己带的活动。

## 改动

### 后端新增 API

| 端点 | 说明 | SQL 查询 |
|------|------|----------|
| `GET /api/v1/student/my-events` | 学生查看自己的活动 | `SELECT * FROM events WHERE studentIds LIKE '%"<studentId>"%'` |
| `GET /api/v1/mentor/my-events` | 导师查看自己带的活动 | `SELECT * FROM events WHERE selectedMentorId = <mentorId>` |

### 引用变动

| 文件 | 改动 |
|------|------|
| `backend/src/data/db.ts` | `parseEventRow` 从 internal 改为 export |
| `backend/src/routes/v1/index.ts` | 导入 `parseEventRow` + 新增 2 个路由 + 调用处 |

### 前端

| 文件 | 改动 |
|------|------|
| `frontend/src/api/student.ts` | 新增 `myEvents()` API 方法 + 类型 |
| `frontend/src/api/mentor.ts` | 新增 `myEvents()` API 方法 + 类型 |
| `frontend/src/views/student/StudentHome.vue` | 顶部加「📅 我的活动」可折叠卡片区 |
| `frontend/src/views/mentor/MentorMy.vue` | 身份卡下方加「📅 我带的活动」可折叠卡片区 |

## 学生/导师看到的活动卡片

```
┌──────────────────────────────────┐
│ 📅 暑期编程辅导班      🟢 已通过 │
│ 📆 2026-07-25 14:00              │
│ 📍 线上 · 腾讯会议               │
└──────────────────────────────────┘
```

导师端额外显示「👥 N 名学生」。

## 技术说明

- 活动列表默认展开，可点击折叠
- 4 种状态标签配色：待审核(黄) / 已通过(绿) / 已完成(蓝) / 已驳回(红)
- 数据和反馈列表独立加载，互不阻塞

---

## ⑦⑧⑥ — 通知深化（活动提醒 + 投诉通知 + 匹配详情）

### ⑦ 活动即将开始提醒

| 改动 | 文件 | 说明 |
|------|------|------|
| 重构 `notifyEventReminder` | `sender.ts:159` | 改为接受 event 完整数据 + adminUrl，卡片更丰富（含双方姓名） |
| 新增 `POST /admin/events/tick-reminders` | `routes/index.ts` | 扫 `status='approved'` 且未来 3 天内的事件，逐条发飞书卡片 |

**效果**：每天定时调（或手动调）这个端点，活动临近时群里收到提醒。

### ⑧ 投诉 AI 研判通知被投诉方

| 改动 | 文件 | 说明 |
|------|------|------|
| 新增 `notifyComplaintToMentor` | `sender.ts:363` | 投诉类型 + AI 研判 + 原因简述 + 管理后台链接 |
| 学生投诉路由补调用 | `routes/index.ts:1458` | 学生投诉导师后，通知导师 |
| 导师投诉路由补调用 | `routes/index.ts:1542` | 导师投诉学生后，通知学生 |

**效果**：投诉提交后，被投诉方立刻在飞书群看到卡片，含 AI 研判严重等级。

### ⑥ 匹配详情推送增强

| 改动 | 文件 | 说明 |
|------|------|------|
| 增强 `reasons` 文本 | `routes/index.ts:394,535` | 在 `notifyMatchSuccessMentor` 的匹配理由中增加评分和各维度得分 |
| 补 `notifyMatchSuccessStudent` 调用 | `routes/index.ts:427,560` | 两个审批点（手动 + AI）都补发学生侧飞书卡片 |

**效果**：导师收到的匹配成功卡片现在包含 `🏆 匹配评分：85分` 和各维度分数。