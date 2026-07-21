// 根级 catch-all：一个函数接管所有请求，自己分流，消除 _redirects 与 /api/* 的优先级纠缠。
// - /api/*  → 交给 Hono 后端（前后端合体，同源免 CORS）
// - 其余    → 优先返回静态资源；命中不到则回退到 SPA 入口 index.html
//
// 此外：Cloudflare Pages scheduled handler 可每日自动轮换管理员强密码。
// 当前 Pages 项目未通过 wrangler/API 配置 cron（Pages 暂不支持 wrangler triggers），
// 但后端实现了"请求驱动 24h 自动轮换"：密码超过 24 小时会自动重新生成。
import { createApp } from '../../backend/src/app'
import { rotateDailyPassword, seedAdmin } from '../../backend/src/data/db'
import { initFeishuWebhook } from '../../backend/src/feishu/sender'
import { initTokenSecret } from '../../backend/src/data/mockData'
import { APP_VERSION, BUILD_TIME } from '../src/version'

// 🚀 后端启动横幅：版本号 + build 时间
// 每次 update 前改 frontend/src/version.ts 即可前后端同步
console.log(
  `[🤖 志愿者导师 AI 匹配系统] v${APP_VERSION} (${BUILD_TIME}) — Functions loaded`,
)

const app = createApp()

// V1.9.17 / Alpha1.2：首次启动 seed admin 账号（admin/admin123）
// 放在模块顶层 → 冷启动时执行一次（Workers 单实例 共享模块作用域）
async function bootstrapOnce(env: any) {
  if (env?.DB) {
    try { await seedAdmin(env.DB) } catch (e) { console.error('seedAdmin failed:', e) }
  }
  initFeishuWebhook(env?.FEISHU_WEBHOOK)
  initTokenSecret(env?.TOKEN_SECRET)
}
let bootstrapped = false

export const onRequest: PagesFunction = async (ctx) => {
  if (!bootstrapped) {
    bootstrapped = true
    await bootstrapOnce(ctx.env)
  }
  const url = new URL(ctx.request.url)

  // 1) API 请求：交给 Hono 处理（把 ctx.env 透传进去，路由里才能拿到 env.AI 等绑定）
  if (url.pathname.startsWith('/api/')) {
    return app.fetch(ctx.request, ctx.env)
  }

  // 2) 非 API：优先返回静态资源（JS/CSS/图片等）
  const asset = await ctx.env.ASSETS.fetch(ctx.request)
  if (asset && asset.status < 400) {
    return asset
  }

  // 3) SPA 回退：未知前端路由统一返回 index.html
  return ctx.env.ASSETS.fetch(new Request(url.origin + '/index.html'))
}

// scheduled handler：若用户在 Cloudflare Dashboard 配置了 cron，则触发密码轮换。
// 即使未配置 cron，系统也通过 24h 请求驱动轮换保证每天有新密码。
export const onSchedule: PagesFunction = async (ctx) => {
  const db = (ctx.env as any)?.DB
  if (db) {
    try {
      await rotateDailyPassword(db)
    } catch (e) {
      console.error('daily password rotation failed:', e)
    }
  }
  return new Response('ok')
}
