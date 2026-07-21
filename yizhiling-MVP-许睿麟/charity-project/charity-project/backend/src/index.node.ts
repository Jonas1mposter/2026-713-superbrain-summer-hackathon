// 本地 Node 入口（无需 wrangler/miniflare，便于联调与测试）。
// 运行：npm run dev:node
import { serve } from '@hono/node-server'
import { createApp } from './app'

const port = Number(process.env.PORT) || 8787

serve(
  { fetch: createApp().fetch, port },
  (info) => {
    console.log(`[node] charity-backend listening on http://localhost:${info.port}`)
  },
)
