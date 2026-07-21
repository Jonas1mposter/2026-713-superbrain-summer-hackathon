import { Hono } from 'hono'

// 健康检查：供前端联调、监控探活使用。
export const healthRoute = new Hono()

healthRoute.get('/', (c) =>
  c.json({
    ok: true,
    ts: Date.now(),
    data: false,
  }),
)
