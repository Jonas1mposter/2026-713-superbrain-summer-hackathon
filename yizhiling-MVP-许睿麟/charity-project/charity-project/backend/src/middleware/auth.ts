import { createMiddleware } from 'hono/factory'
import { verifyAdminToken } from '../data/mockData'

// 管理员鉴权中间件
// 注：v2 起学生不再直接登录（学生白名单由管理员管理，AI 自动匹配），
// 所以 requireStudent 中间件已移除
export const requireAdmin = createMiddleware(async (c, next) => {
  const header = c.req.header('Authorization')
  if (!header || !header.startsWith('Bearer ')) {
    return c.json({ code: 401, message: '请先登录', data: null }, 401)
  }
  const token = header.slice(7)
  const username = verifyAdminToken(token)
  if (!username) {
    return c.json({ code: 401, message: '登录已过期，请重新登录', data: null }, 401)
  }
  c.set('adminUser', username)
  await next()
})
