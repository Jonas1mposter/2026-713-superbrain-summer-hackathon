/**
 * Charity 公益项目 - Keep-Alive Worker
 *
 * V1.9.17 / Alpha1.2：每 5 分钟（cron 在 wrangler.toml）执行：
 *   1. ping /api/v1/admin/ping - 保持 Pages Functions + D1 温热
 *   ~~2. POST /api/v1/admin/auto-rotate - 强制轮换强密码~~（已废弃：admin 改用普通密码）
 */
export default {
  async scheduled(_event: ScheduledController, _env: any, _ctx: ExecutionContext): Promise<void> {
    const baseUrl = 'https://charity-frontend-9dx.pages.dev'
    // 1. 温热
    try {
      const resp = await fetch(`${baseUrl}/api/v1/admin/ping`, { method: 'GET' })
      console.log(`[keepalive] ping ${resp.status}`)
    } catch (e) {
      console.error('[keepalive] ping failed:', e)
    }
    // 2. （已废弃：admin 不再 5 分钟轮换，保留 auto-rotate 端点为兼容）
  },
}
