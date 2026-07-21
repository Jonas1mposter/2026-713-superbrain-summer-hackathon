import type { Context } from 'hono'

// 统一错误处理：所有未捕获异常汇总为 { code, message } 结构。
export function errorHandler(err: Error, c: Context) {
  console.error('[error]', err)
  // 高 ROI #X：JSON 解析错误（SyntaxError）属于客户端请求体格式错误，应返回 400 而非 500。
  // 避免泄露内部解析器细节（"Unexpected token..."、"position 1" 等）。
  if (err instanceof SyntaxError) {
    return c.json(
      {
        code: 400,
        message: '请求格式错误（非合法 JSON）',
        data: null,
      },
      400,
    )
  }
  return c.json(
    {
      code: 500,
      message: err?.message || '服务器内部错误',
      data: null,
    },
    500,
  )
}
