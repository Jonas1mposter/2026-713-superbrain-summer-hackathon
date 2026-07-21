import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { errorHandler } from './middleware/errorHandler'
import { healthRoute } from './routes/health'
import { v1Route } from './routes/v1'

// 路由上下文变量：鉴权中间件注入身份，后续 c.get('accountId' | 'adminUser') 强类型
export type AppVariables = {
  accountId: string
  adminUser: string
}

// 创建 Hono 应用（与运行环境解耦，Worker / Node 共用）。
export function createApp() {
  const app = new Hono<{ Variables: AppVariables }>()

  // 全局中间件：日志、CORS、统一错误
  app.use('*', logger())
  // CORS 白名单：仅允许公网域名 + 本地开发
  const ALLOWED_ORIGINS = [
    'https://charity-frontend-9dx.pages.dev',
    'http://localhost:5173',
  ]
  app.use('*', cors({
    origin: (origin) => ALLOWED_ORIGINS.includes(origin || '') ? origin : null,
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }))

  // 统一错误处理：返回 { code, message }
  app.onError(errorHandler)

  // 健康检查
  app.route('/api/health', healthRoute)

  // v1 业务接口（当前为占位）
  app.route('/api/v1', v1Route)

  // 根路径说明
  app.get('/', (c) =>
    c.json({
      name: 'charity-backend',
      status: 'ok',
      data: false,
      docs: '/api/health, /api/v1',
    }),
  )

  return app
}
