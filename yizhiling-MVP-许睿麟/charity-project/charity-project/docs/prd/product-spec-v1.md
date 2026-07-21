# 益志领 · AI 志愿者导师全流程管理体系 — 产品说明文档 v1

> 版本：v1 · 2026-07-16 · 状态：MVP 核心就绪

---

## 一、项目概述

**「AI 驱动的志愿者导师全流程管理体系」** 是上海益志领公益基金会委托致极营 AI 产品设计方向学员开发的一套公益 SaaS 工具。

**核心目标**：用 AI Agent 替代人工 Excel 管理，让运营同事从"执行者"变成"监督者"，实现学生-导师智能匹配、活动组织、飞书通知的全链路自动化。

### 服务对象

| 角色 | 说明 |
|------|------|
| **公益运营人员**（管理员） | 唯一后台账号，管理白名单、审核匹配、创建活动 |
| **志愿导师** | 1000+ 位企业志愿者，通过飞书接收通知 |
| **困境青少年学生** | 事实孤儿 / 农村学子，需要导师陪伴 |

---

## 二、技术架构

```
┌─────────────── 前端层 ───────────────┐
│ Cloudflare Pages · Vue 3 + Vant 4    │
│ https://charity-frontend-9dx.pages.dev │
├─────────────── 计算层 ───────────────┤
│ Cloudflare Pages Functions · Hono    │
│ /api/* 同源（免 CORS）               │
├─────────────── 数据层 ───────────────┤
│ Cloudflare D1（SQLite 兼容 · 5GB 免费）│
├─────────────── AI 层 ────────────────┤
│ Workers AI · Qwen3-30B-A3B-FP8      │
│ 权重推导 / 理由生成 / 性格标准化     │
├─────────────── 通知层 ───────────────┤
│ 飞书自定义机器人 Webhook · 卡片消息  │
└──────────────────────────────────────┘
```

**整栈组件**：Cloudflare Pages + Workers + D1 + Workers AI + 飞书 Webhook
**运营成本**：全部免费档，月费 ¥0

---

## 三、功能模块

### 3.1 管理后台（Admin）

**访问入口**：`/admin/login`

| 功能 | 说明 |
|------|------|
| 登录 | 每日强密码（20 位，0 点自动轮换）+ 5 次失败锁 IP 15 分钟 |
| 隐秘密码查看 | `/admin-secret-7f3a2b9d8c4e` 查看今日密码（一次性，Referer 防护） |
| 匹配审核 | 待审核 / 已通过 / 已驳回 三栏，支持按学生筛选 |
| 白名单管理 | 学生/导师 CRUD，年级 picker，性格 AI 标准化 |
| AI 建议审核 | 学生反馈 → AI 生成 mentor 评分调整建议 → admin 批准/拒绝 |
| 历史样本管理 | 已通过的匹配记录自动训练 AI 权重 |
| 数据导出 | CSV 下载（账号/匹配/历史） |
| 活动管理 | 创建 → AI 匹配 → 确认对 → 标记确认 → 飞书通知 |

**安全机制**：
- 强密码永不暴露在公开 API（无鉴权 GET → 403）
- CORS 白名单仅允许公网域名
- 账号列表 API 自动剥离密码字段
- 登录失败 5 次锁定 IP 15 分钟

### 3.2 AI 匹配引擎

```
学生画像                   导师画像
  ↓                           ↓
  interests, needType       domains, tags
  personality, grade        serviceTypes, rating
  region, urgency           capacity, region
  ↓                           ↓
        ┌──── 9 维特征提取 ────┐
        │ industry / need      │
        │ service / personality│
        │ rating / capacity    │
        │ region / time        │
        │ qualification        │
        └────┬─────────────────┘
             ↓
      AI 权重推导（基于历史样本）
             ↓
        加权打分 → Top-N 推荐
             ↓
      LLM 理由生成（千问中文）
```

**匹配审核流程**：AI 自动生成 → admin 审核通过/驳回 → 飞书推送通知 → 导师 currentStudentCount +1

### 3.3 活动匹配系统（v3 新增）

```
管理员创建活动
     ↓
点「AI 匹配」→ 拉取有空导师 + 所有学生 → 9 维评分 → Top 20 推荐
     ↓
管理员选一对确认 → 飞书通知导师「活动邀请，请确认有空」
     ↓
管理员标记导师已确认 → 飞书通知导师「匹配成功，你和 XX 学生配对」
     ↓
活动完成
```

### 3.4 学生端（v2 · 孤儿友好）

**访问入口**：`/student/login`（支持用户名 / 孤儿 ID / 手机号三选一）

| 功能 | 说明 |
|------|------|
| 登录 | 三选一凭证 + 密码，首次强制改密 |
| 查看匹配 | AI 匹配结果 + 推荐理由 + 权重 |
| 匿名反馈 | 1-5 星评分 + 评论（24h 内同 mentor 限 1 次） |

### 3.5 性格 AI 标准化（v3 新增）

管理员输入自由文本性格描述 → AI 从 20 个预置标签库中匹配 2-5 个标签 → 生成标准化描述。

**标签库**（D1 `personality_tags` 表，20 个预置）：

| 分类 | 标签 |
|------|------|
| 性格 | 内向、外向、沉稳、活泼、善于沟通、有同理心、坚韧、好奇心强、自律、乐观、乐于助人 |
| 能力 | 创新思维、动手能力强、逻辑思维、艺术感知、领导力、团队协作、独立思考、细心、分析能力强 |

### 3.6 飞书通知体系

| 场景 | 触发时机 | 卡片内容 |
|------|---------|---------|
| 匹配审核通过 | admin approve | "XX 导师 ← 新推荐学生 XX，查看详情" |
| 活动邀请 | admin 确认匹配对 | "你被邀请参加 XX 活动，请确认有空" |
| 匹配成功 | admin 标记导师已确认 | "匹配成功，你和 XX 学生配对，活动详情" |
| 活动提醒 | 手动触发 | "明天活动提醒，时间地点参会人" |

---

## 四、数据库结构

### 核心表

| 表名 | 用途 | 关键字段 |
|------|------|---------|
| `accounts` | 学生/导师账号 | id, type, phone, name, personality, needType, grade, gender, domains, tags, rating, capacity |
| `matches` | AI 匹配结果 | studentId, mentorId, score, reasons, status, 9 维分 |
| `history` | 历史训练样本 | studentId, mentorId, outcome, rating |
| `events` | 活动 | title, date, time, location, status |
| `event_pairs` | 活动匹配对 | eventId, studentId, mentorId, score, mentor_status |
| `personality_tags` | 性格标签库 | tag_id, tag_name, category |
| `daily_password` | 每日强密码 | password, createdAt, shown |
| `login_attempts` | 登录锁定 | ip, failCount, lockedUntil |
| `student_feedback` | 学生反馈 | mentorId, rating, comment, isAnonymous |
| `ai_adjustment_suggestions` | AI 评分建议 | mentorId, currentRating, suggestedRating, status |
| `match_config` | 匹配阈值配置 | strongMin, cautionMax, topN |

---

## 五、API 端点速查

### 公开端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/health` | 健康检查 |
| POST | `/api/v1/student/login` | 学生登录 |
| POST | `/api/v1/admin/login` | 管理员登录 |
| GET | `/api/v1/admin/daily-password` | 查看强密码（需 Referer） |
| POST | `/api/v1/admin/daily-password/mark-shown` | 标记已查看 |

### Admin 端点（需 Bearer Token）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/admin/accounts` | 账号列表 |
| POST | `/admin/accounts` | 添加账号 |
| PATCH/DELETE | `/admin/accounts/:id` | 更新/删除账号 |
| GET | `/admin/matches` | 匹配列表 |
| POST | `/admin/matches/regenerate` | 重新生成匹配 |
| POST | `/admin/matches/:id/approve` | 通过匹配 + 飞书通知 |
| POST | `/admin/matches/:id/reject` | 驳回匹配 |
| GET | `/admin/history` | 历史样本 |
| GET | `/admin/export?type=` | CSV 导出 |
| GET/POST | `/admin/events` | 活动列表/创建 |
| PATCH | `/admin/events/:id` | 更新活动 |
| POST | `/admin/events/:id/match` | AI 匹配评分 |
| POST | `/admin/events/:id/confirm-pair` | 确认匹配对 + 飞书 |
| PATCH | `/admin/events/:eid/pairs/:pid` | 更新匹配状态 + 飞书 |
| GET | `/admin/personality-tags` | 性格标签库 |
| POST | `/admin/ai/format-personality` | AI 性格标准化 |
| POST | `/admin/suggestions/generate` | 生成 AI 评分建议 |
| GET/POST | `/admin/suggestions` | 建议列表/审核 |

---

## 六、部署与运维

### 部署命令

```bash
cd frontend && npm run build
npx wrangler pages deploy dist --project-name=charity-frontend
```

### 环境要求

- Node.js 22+
- Cloudflare 账号（免费档）
- 飞书群 + 自定义机器人 Webhook
- D1 数据库绑定（`charity` 数据库）

### 每日运维

| 事项 | 频率 | 说明 |
|------|------|------|
| 强密码轮换 | 每日 0 点自动 | 无需人工 |
| 匹配重新生成 | 按需 | 白名单变更后手动触发 |
| 活动创建 | 按需 | 管理员手动 |
| 数据导出 | 按需 | CSV 下载 |

---

## 七、已知限制 & 下阶段计划

| 项 | 当前状态 | 计划 |
|----|---------|------|
| 导师自助报名 | ❌ 仅白名单 | P1 |
| 活动前端页面 | ❌ 仅 API | P1 |
| 通知多渠道 | ⚠️ 仅飞书 | P2 |
| 导师评估仪表盘 | ❌ | P2 |
| 学生通知查看 | ❌ | P3 |
| 飞书表单导入 | ⚠️ 方案已有 | P2 |

---

## 八、团队与联系方式

| 角色 | 说明 |
|------|------|
| 项目方 | 上海益志领公益基金会 |
| 开发方 | 致极营 · AI 产品设计方向学员 |
| 技术栈 | Cloudflare 全家桶 + Vue3 + Hono + 千问 AI |
| 公网地址 | https://charity-frontend-9dx.pages.dev |

> 📌 本文档随代码迭代同步更新。代码仓库见资产库 `项目本体/charity-project-source.zip`。
