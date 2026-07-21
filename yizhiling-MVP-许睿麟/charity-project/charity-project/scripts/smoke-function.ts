// 合体后端冒烟测试（无需 Cloudflare Token / workerd）。
// 直接加载前端的 Pages Function 文件（functions/api/[[route]].ts），
// 调用其 onRequest，验证合体后的后端逻辑返回正确响应。
//
// 运行（复用 backend 已装的 tsx 与 hono）：
//   cd backend && ../backend/node_modules/.bin/tsx ../scripts/smoke-function.ts
import { onRequest } from '../frontend/functions/api/[[route]].ts'

type Case = { method: string; path: string; expect: number }

const cases: Case[] = [
  { method: 'GET', path: '/api/health', expect: 200 },
  { method: 'GET', path: '/api/v1', expect: 200 },
  { method: 'GET', path: '/api/v1/nope', expect: 501 },
]

async function main() {
  let allOk = true
  for (const c of cases) {
    const req = new Request('http://localhost' + c.path, { method: c.method })
    const res = await onRequest({ request: req })
    const body = await res.text()
    const ok = res.status === c.expect
    allOk = allOk && ok
    console.log(
      `${ok ? '✅' : '❌'} ${c.method} ${c.path} -> [${res.status}] (期望 ${c.expect}) ${body}`,
    )
  }
  console.log(allOk ? '\n✅ 合体 Function 运行期验证通过' : '\n❌ 存在异常状态码')
  process.exit(allOk ? 0 : 1)
}

main()
