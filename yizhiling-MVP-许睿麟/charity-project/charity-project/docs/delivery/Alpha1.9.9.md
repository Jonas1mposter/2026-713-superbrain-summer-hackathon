# Alpha 1.9.9 交付纪要

> 发布时间：2026-07-19 18:10 UTC+8
> 范围：删除「紧迫度星级」展示代码（前端可见部分 + 直连数据管线）

## 一、改动清单
| # | 文件 | 删除内容 |
|---|------|---------|
| 1 | `frontend/src/views/admin/AccountList.vue` | 学生行内 `<span class="urgency">⭐</span>` 星级节点 |
| 2 | `frontend/src/views/admin/AccountList.vue` | `.cell-label .urgency` CSS 规则 |
| 3 | `frontend/src/views/admin/MatchList.vue` | 案主需求区的「紧迫度」`<span>` 展示行 |
| 4 | `frontend/src/views/admin/MatchList.vue` | `urgencyStars()` 函数 |
| 5 | `frontend/src/api/admin.ts` | `AdminAccount` / `MatchStudent`（或类似接口）中的 `urgency?: number`（共 2 处） |
| 6 | `backend/src/routes/v1/index.ts` | `enrichMatch` 中 `urgency: s.urgency`（前端已不消费） |
| 7 | `backend/src/routes/v1/index.ts` | 导出列定义 `{ label:'紧迫度', key:'urgency' }` |

## 二、未动（刻意保留，列为后续清理项）
后端 `db.ts` 的 `urgency` 列 / `insertAccount` 字段数组 / `rowToAccount` 映射 / `students_log` 写入；`mockData.ts` 的样例 `urgency` 值；`routes/v1/index.ts` 的 `addAccount` 默认 `urgency ?? 3`、学生创建回写 `acc.urgency`/`updated.urgency`。
> 理由：涉及 D1 改列（ALTER DROP COLUMN）与多个写入点，风险较高，且当前前端已不再提交/展示该字段，属孤儿存储。建议作为独立清理任务（带数据迁移评估）另行处理，不在本次「星级代码删除」范围内。

## 三、验证
| 项 | 结果 |
|----|------|
| 前端源码 `urgency` / `urgencyStars` 检索 | 0 命中 ✅ |
| `npx vite build` | 成功 ✅ |
| esbuild Functions 打包 | 通过（仅历史 duplicate-key 警告）✅ |
| `wrangler pages deploy` | 成功，`https://charity-frontend-9dx.pages.dev` ✅ |

## 四、版本
- `APP_VERSION = 'Alpha 1.9.9'`
- `BUILD_TIME = '2026-07-19 18:10 UTC+8'`
