# 交付文档 · Alpha 1.9.3 — 匹配审核页升级为「活动审核 + AI 匹配」（方案 B）

> 生产环境：https://charity-frontend-9dx.pages.dev ｜ 版本：**Alpha 1.9.3**

## 背景与问题
原 `AdminMatches.vue` 出现两类数据混排：
- 顶部「待审核/已通过/已完成/已驳回」tab 过滤的是 `matches`（导师-学生匹配）；
- 底部「已创建的活动」列表过滤的是 `events`（活动），其默认状态也是 `pending`（显示「待审核」）。

因此用户看到：底部活动已是「待审核」，但上方「待审核」tab 却「暂无数据」——两者不是同一张表。用户要求统一：删除冗余底部活动预览，让活动进入顶部按状态分组的 tab，并支持在状态对话框里一键 AI 智能匹配。

## 改动清单
| 文件 | 改动 |
|---|---|
| `frontend/src/views/admin/AdminMatches.vue` | 重写为「活动审核」页：顶部 4 个 tab 改为按 `event.status`（`pending/draft`→待审核、`approved`→已通过、`completed`→已完成、`rejected`→已驳回）过滤；删除底部「已创建的活动」区块；移除 `MatchList` 与按学生筛选；状态对话框新增「🤖 生成 AI 智能匹配」按钮；改完状态后 `tab` 立即跳转到对应状态页 |
| `frontend/src/views/admin/EventCardList.vue` | **新组件**：活动卡片列表，展示标题/状态/日期/地点/学生数，卡片可点开状态对话框，并提供「🤖 AI 匹配」快捷按钮（`@click` / `@ai` 事件） |
| `frontend/src/api/admin.ts` | 新增 `matchEvent(id)` 封装 `POST /v1/admin/events/:id/match`（批量 9 维评分，写入 `event_pairs`） |
| `frontend/src/version.ts` | `Alpha 1.9.2 → 1.9.3` |

## 行为说明
- 新建活动默认 `pending`，自动出现在「待审核」tab（即用户期望的「待审核名单」）。
- 点击活动卡片 → 弹出「编辑活动状态」对话框：可选 草稿/待审核/已通过/已驳回/已完成；每次改状态后，卡片立即跳转到对应 tab。
- 「🤖 生成 AI 智能匹配」按钮（对话框内 + 卡片上均有）：调用 `POST /admin/events/:id/match`，对该活动生成学生×导师 9 维评分候选对，写入 `event_pairs`，活动状态置 `matching`。
- 底部保留「重新生成匹配」按钮（全局重算 matches，与原活动审核解耦）。

## 验证
- `vue-tsc` 对 `AdminMatches.vue` / `EventCardList.vue` 无新增错误；`vite build` 成功。
- 部署后：`/admin/matches` HTTP 200；`GET /admin/events` 返回活动数据（如「公益营」`pending`），确认其现在进入「待审核」tab；构建产物含「生成 AI 智能匹配」「编辑活动状态」等文案。

## 已知限制
- `POST /admin/events/:id/match` 当前对**全部学生 × 全部可用导师**做评分（既有行为），不局限于该活动绑定的学生；如需仅对活动绑定学生生成，需后端缩小范围（另立项）。
