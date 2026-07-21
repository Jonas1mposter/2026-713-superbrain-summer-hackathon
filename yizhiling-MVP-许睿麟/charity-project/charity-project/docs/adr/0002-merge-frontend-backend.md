# ADR-0002：前后端合体为单个 Pages 项目

> 状态：已采纳 ｜ 日期：2025（合体改造）

## 背景
ADR-0001 确定整栈使用 Cloudflare 全家桶，前后端**分两个项目**部署：
- 前端：Cloudflare Pages（`charity-frontend`）
- 后端：Cloudflare Workers（`charity-backend`，Hono）

分离部署带来两个问题：
1. 前端需跨域调用后端（`/api` → `https://<worker>.workers.dev/api`），要配 CORS、记两个地址。
2. 一次主题上线要部署两次、维护两个子域。

公益项目目前主题未定，前后端都还只是"空壳 + 健康检查"，尚无数据库。此时合并成本最低。

## 决策
将后端 API **合入前端同一个 Pages 项目**，通过 **Cloudflare Pages Functions** 承载：
- 新增 `frontend/functions/api/[[route]].ts` 作为 Function 入口。
- 该入口直接复用后端已验证的 `createApp()`（来自 `backend/src/app.ts`），不做逻辑改写。
- 请求交由 `app.fetch(ctx.request)` 处理，Hono 路由原样生效。
- 生产环境 `VITE_API_BASE` 由 `https://<worker>.workers.dev/api` 改为同源 `/api`。

达成：**一个项目、一个域名、一次部署、免 CORS**。

## 理由
- **改动最小**：后端 `createApp()` 是"单一事实来源"，Function 仅做一层薄薄的适配（`app.fetch`），不复制、不重写业务逻辑，符合"复用已验证模式"。
- **零额外依赖**：手动适配 `onRequest → app.fetch` 即可，无需引入 `@hono/cloudflare-pages` 等包。
- **免费额度不变**：Pages Functions 复用 Pages 的免费额度，Workers 的 10 万请求/天用于独立后端的需求消失。
- **主题未定 = 合并窗口**：现在还没有数据层，合体几乎无副作用；等主题确定、要接 D1/R2 时，直接在 `createApp()` 上挂路由即可。

## 影响
- 部署简化：只需 `npx wrangler pages deploy dist`，前后端一次上线。
- 前端调用改为同源 `/api`，开发期仍由 `vite.config.ts` 代理到本地后端（`localhost:8787`）。
- 原先独立的 `charity-backend` Worker 变为**冗余**（前端不再调用它）。保留不删，待用户确认后清理。
- 跨目录导入：`functions/api/[[route]].ts` 相对引用 `../../../backend/src/app`；`wrangler pages deploy` 打包时会一并打包 `hono` 等依赖（已验证 `✨ Compiled Worker successfully`）。

## 备选方案
- **保持前后端分离（两个项目）**：CORS + 双子域 + 双部署，运维更碎。仅在后端需要独立扩缩容/独立域名时才值得。
- **改用 `@hono/cloudflare-pages` 适配器**：更"官方"，但多一个依赖；当前手写 `app.fetch` 已足够，故不引入。

## 验证
- [x] 前端 `npm run build` 通过
- [x] 前端 `npm run typecheck` 通过
- [x] Pages Function 本地 `wrangler pages dev` 编译成功（`Compiled Worker successfully`），跨目录导入 `backend/src/app` 与 `hono` 解析正常
- [x] **运行期实测（Node 直接加载 Function 文件）**：`/api/health`→200、`/api/v1`→200 占位、`/api/v1/nope`→501，证明 `onRequest → createApp().fetch` 链路生效
- [x] 部署后线上实测：`https://charity-frontend-9dx.pages.dev/api/health` → 200，确认 Cloudflare 平台把 `/api/*` 正确路由到该 Function；`/about` 与 `/` 均 200（SPA 回退正常）
