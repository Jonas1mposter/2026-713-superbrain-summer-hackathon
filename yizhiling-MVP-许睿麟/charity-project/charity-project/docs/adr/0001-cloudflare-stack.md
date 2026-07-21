# ADR-0001：全栈收口到 Cloudflare 全家桶

> 状态：已采纳 ｜ 日期：2025（项目早期）

## 背景
项目从 0 搭建公益主题的 H5 应用，要求全部使用免费服务。初期前端托管在 Vercel、未来数据库考虑 Supabase。
用户后续希望**额度更宽松、单账号零运维**，遂调整方案。

## 决策
整栈收口到 **Cloudflare 全家桶**：
- 前端：**Cloudflare Pages**（带宽基本不限额，无休眠）
- 后端：**Cloudflare Workers**（10 万请求/天，无休眠），Hono 框架
- 未来数据库：**Cloudflare D1**（5GB 免费，无 MAU 上限）
- 未来媒体：**Cloudflare R2**（10GB 免费）

## 理由
- 预算为 0：全部免费档。
- 额度最宽松：Pages 带宽基本不设上限；D1 比 Supabase 免费档存储大 10 倍且无登录人数上限。
- 零运维、无休眠：Workers/Pages 边缘运行，适合长期公网公益站。
- 单账号：前端 / 后端 / 数据库 / 存储都在一个 Cloudflare 账号，管理简单。

## 影响
- 前端部署：`npx wrangler pages deploy dist`（首次需 `wrangler pages project create <名>`）。
- 后端部署：`npm run deploy`（即 `wrangler deploy`）。
- 应用代码（Vue 组件、Hono 路由）未因切换而改动，仅调整部署配置与文档。
- Vercel / Supabase 作为备选仍可沿用。

## 备选方案
- **Vercel + Supabase**：额度较紧（100GB 带宽、500MB 库 + 5 万 MAU），且跨两个服务商。
- **Oracle Cloud Always Free**：额度最猛（4 ARM 实例 + 10TB 流量），但需信用卡与自运维，复杂度高。
