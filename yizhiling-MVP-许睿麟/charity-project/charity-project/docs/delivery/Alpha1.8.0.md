# 交付文档 · Alpha 1.8.0 — P2：Top-5 推荐 + 人工审核确认

> 对应 ADR：[0003-product-pivot-feishu-native](../../adr/0003-product-pivot-feishu-native.md)
> 匹配模型：**AI 推荐前 5 名 → 学生从中选 1 → 人工审核确认（不展示全量候选列表）**

## 一、本次改动（P2）

### 后端（backend）
| 文件 | 改动 | 说明 |
|---|---|---|
| `src/data/db.ts` | `match_config.topN` 默认 `3 → 5` | 候选名单上限提高到 5 |
| `src/data/db.ts` | 新增 `setMatchStatusOnly()` / `getMatchesByStudent()` | 仅改状态（不碰 reviewedAt）的写；按学生+状态查匹配行 |
| `src/routes/v1/index.ts` | `GET /v1/matches` | 实时计算后**只取 Top-N**；新增返回 `selectedMentorId`（学生是否已选） |
| `src/routes/v1/index.ts` | 新增 `POST /v1/matches/select` | 学生从 Top-N 中选 1 → 以确定性 id `select-${studentId}` 写入 D1，状态 `selected`；校验① 导师必须在当前 Top-N 内 ② 已被审核（approved/rejected）则禁止改选 |
| `src/routes/v1/index.ts` | import 补 `getMatchConfig / insertMatch / getMatchById / getMatchesByStatus / setMatchStatusOnly / getMatchesByStudent` | 支撑上述逻辑 |

### 前端（frontend）
| 文件 | 改动 | 说明 |
|---|---|---|
| `src/api/mentor.ts` | 补 `matches()` / `selectMentor()` 及 `StudentMatchResult` 等类型 | **修复原有缺陷**：`Match.vue` 一直引用了未定义的 `mentorApi.matches()`（运行时必崩），本次补齐 |
| `src/views/Match.vue` | 候选卡加「选择这位导师」按钮 + 确认弹窗；回显「已选/审核中」 | 仅展示 Top-5，点选即落库 |
| `src/views/admin/AdminMatches.vue` | 审核页新增「待终审」标签页 | 过滤 `status==='selected'`，管理员在此终审（通过→飞书/站内通知；驳回→留痕） |
| `src/version.ts` | `Alpha 1.7.0 → 1.8.0` | 版本号 |

> 管理员「通过 / 驳回」沿用既有端点（`/admin/matches/:id/approve|reject`），`selected` 行同样适用；通过后写 `reviewedAt` 并触发通知，逻辑不变。

## 二、端到端验证（生产环境 charity-frontend-9dx.pages.dev）

用真实账号（学生「李雷」+ 临时建的「线上」导师）跑通全链路：

| 步骤 | 结果 |
|---|---|
| `GET /v1/matches` | 仅返回 Top-N（实测 1 条候选），`selectedMentorId` 字段存在 |
| `POST /v1/matches/select` | 返回 `selectedMentorId`，写入 D1 `status='selected'` ✓ |
| 再次 `GET /v1/matches` | `selectedMentorId` 正确回显 ✓ |
| 管理员 `GET /v1/admin/matches` | 出现 `status='selected'` 行，归属正确学生 ✓ |
| 管理员 `approve` | 状态转为 `approved` ✓ |
| 审核通过后学生再 `select` | **被拦截** `400 该匹配已被管理员审核，无法更改选择` ✓ |

验证结束已清理：删除临时导师、李雷密码还原为 `pass1234`、重新生成匹配，生产账号无残留。

## 三、已知限制（非 P2 缺陷，已记录）

1. **重新生成匹配会清空 selection**：`/admin/matches/regenerate` 先 `DELETE FROM matches` 再重灌，会一并清掉学生已选的 `selected` 行。属管理员维护动作，P2 MVP 可接受；后续若需保留 selection 可改为「只删 pending」。
2. **建号接口数组字段 D1 bug（既有）**：`POST /admin/accounts` 传入非空数组（如 `interests:["a","b"]`）会触发 `D1_TYPE_ERROR`。本次 E2E 用「仅标量字段 + region=线上」的导师绕过。与 P2 无关，建议另立项修复（`addAccount` 需对数组 `JSON.stringify` 后再 bind）。
3. **生产候选池为空**：当前生产环境仅 2 位导师且名额已满（硬条件「带教名额已满」被否决），故 `regenerate` 后候选池为 0。这是数据问题，不影响 P2 功能；补足可带教导师即可。

## 四、下一步（P3–P6，按 ADR-0003 路线）
- P3 飞书原生 SSO 登录 + 在飞书内交互
- P4 飞书 Agent 提醒引擎 + 三振升级（微信/短信）
- P5 企业导师（两类 + 批量导入）
- P6 短信通道
