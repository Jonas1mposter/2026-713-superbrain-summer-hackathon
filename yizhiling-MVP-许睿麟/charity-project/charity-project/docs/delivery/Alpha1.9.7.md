# Alpha 1.9.7 交付纪要

> 发布时间：2026-07-19 16:00 UTC+8
> 范围：导师白名单表单新增「飞书用户ID」字段（飞书 @ 通知前置）

## 一、改动清单
| # | 文件 | 改动 |
|---|------|------|
| 1 | `backend/src/data/db.ts` | `ALTER TABLE accounts ADD COLUMN larkOpenId TEXT DEFAULT ''`（给存量表加列） |
| 2 | `backend/src/data/db.ts` | `addAccount` 字段数组加 `['larkOpenId', a.larkOpenId \|\| '']` |
| 3 | `backend/src/data/db.ts` | `rowToAccount` 映射加 `larkOpenId: r.larkOpenId \|\| ''` |
| 4 | `backend/src/routes/v1/index.ts` | `POST /admin/accounts` 透传 `larkOpenId` |
| 5 | `frontend/src/views/admin/AdminAccounts.vue` | 导师表单新增「飞书用户ID」字段（选填） |
| 6 | `frontend/src/views/admin/AdminAccounts.vue` | `form` 加 `larkOpenId` + `resetForm` 清空 |
| 7 | `frontend/src/views/admin/AdminAccounts.vue` | `onAdd` 的 mentor 分支提交 `larkOpenId` |

**未改但自动生效**：`PATCH /admin/accounts` 路由直接 `updateAccount(db,id,body)` 透传，`updateAccount` 复用同一 `insertAccount` 字段数组，加列后编辑自然支持（已验证）。

## 二、踩坑与修复（关键）
排查中发现"创建不落库、PATCH 却生效"的诡异现象，根因为：
- `db.ts:531` ALTER 行尾注释误用 `--`（TS 注释须为 `//`）。
- `--` 被解析为递减运算符，导致 `db.ts` **模块编译失败**，wrangler 部署时没能打包最新 `routes`，线上退回旧包（routes 无该字段）。
- 修复：将 `--` 改为 `//`（仅改此一处，未触碰其他代码）。重新部署后全链路正常。

## 三、验证（生产实测）
| 项 | 结果 |
|----|------|
| 创建导师带 larkOpenId | 响应含 `larkOpenId='ou_real_001'` ✅ |
| GET 列表读取 | `larkOpenId= ou_real_001` ✅ |
| PATCH 修改 larkOpenId | 可存可读 ✅ |
| 本地 esbuild 打包 | 无 error，bundle 含 `larkOpenId` ✅ |

## 四、下一步（飞书 @ 通知真正落地）
本轮仅完成"数据准备"：导师可录入并存储飞书 `open_id`。要让三振升级通知**真正 @ 到该导师/管理员**，还需：
1. 在 `notifyAdminMentorEscalation`（sender.ts）的卡片 body 中用飞书 `<at id="ou_xxx">` 语法 @ 对应人；
2. 三振触发时取该导师的 `larkOpenId` 填入 @。
属新功能，待确认后按 riper-5 执行。

## 五、版本
- `APP_VERSION = 'Alpha 1.9.7'`
