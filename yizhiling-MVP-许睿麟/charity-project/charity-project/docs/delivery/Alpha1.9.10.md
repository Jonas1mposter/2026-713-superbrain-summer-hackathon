# Alpha 1.9.10 交付说明 —— 匹配逻辑"不对之处"修复

> 版本：`Alpha 1.9.10` ｜ 构建时间：2026-07-19 19:40 UTC+8
> 生产地址：https://charity-frontend-9dx.pages.dev
> 关联文档：docs/analysis/匹配与通知机制梳理及不足审查.md（🔴 严重项修复）

## 一、本次修复了什么（对应审查报告 🔴 严重项）

审查发现：匹配对**种子导师正常、对表单真实创建的导师全废**。根因不止"行业字段没接"，而是**整套字段接线错位 + 一处生产级误杀**。本版本一次性修复。

### 🔴① 导师行业 / 专精 / 授课主题完全未参与匹配
- **根因**：`mentorTextTokens()` 只读取 `domains` / `tags`，而这两个字段**仅种子导师有**；通过白名单表单创建的导师只有 `industry` / `specialty` / `teachingTopics` / `serviceTypes`。
- **后果**：权重最高的「行业契合 0.32」维度对真实导师恒为 0，连带「需求 0.23」「服务 0.15」也捞不到关键词。
- **修复**（`backend/src/match/engine.ts`）：`mentorTextTokens` 补入 `industry` / `specialty` / `teachingTopics`（按 `／、，,` 切分归一），保留 `domains`/`tags` 兼容种子数据。

### 🔴② 期望性别字段是摆设
- **根因**：`preferredMentorGender`（学生期望导师性别）与 `expectedStudentGender`（导师期望学员性别）从未进入任何过滤逻辑。
- **修复**（`engine.ts` `hardFilterMatch` + `mockData.ts` `hardVeto`）：两处硬过滤均加入期望性别否决——任一方**明确指定**（`male`/`female`）且对方不符即否决；`any` 或缺失放行。新增 `genderLabel()` 生成中文否决理由。

### 🔴③ 学生 region / preferredSlots / requiredQualifications 无录入 + 字段接线错位（含生产级误杀）
原审查只指出"无录入入口"，实测发现还有更深的**字段名错位**，导致三维对真实导师恒默认：

| 匹配引擎读取 | 表单/路由实际存储 | 后果 |
|---|---|---|
| `m.region`（导师服务地区） | `preferredRegion`（且 `rowToAccount` 不读该列） | 地域维度恒默认 |
| `m.availableSlots`（导师时间） | `monthlyAvailableSlots` | 时间维度恒默认 |
| `m.qualifications`（数组） | `qualification`（单字符串） | 资质维度恒失效 |
| `m.capacity` | 表单**从不发送** → 存 `null` | **真实导师被"名额已满"全误杀** |

**修复**：
1. **路由接线修正**（`routes/v1/index.ts` `addAccount`）：
   - `capacity: body.capacity ?? body.maxCapacity ?? 1` —— 修复真实导师被"名额已满"误杀（此前所有表单导师 `capacity=null` → `hardVeto` 一票否决 → 永不出现，连带 `listAccountsByType` 的 `capacity>0` 候选池过滤也把真实导师全剔除）。
   - `region: body.region || body.preferredRegion` / `availableSlots: body.availableSlots || body.monthlyAvailableSlots` / `qualifications: body.qualifications || [body.qualification]` —— 把表单字段正确落到引擎读取的列。
2. **学生表单补 3 个录入入口**（`frontend/src/views/admin/AdminAccounts.vue`）：「所在地区」(picker)、「期望时段」(`无/周末/工作日` 多选)、「必需资质」(与导师资质同词表多选)。均纳入必填校验（无则填「无」）。
3. **导师「资质类型」改为 picker**，与学员「必需资质」共用受控词表 `QUALIFICATIONS`，使资质维度端到端可匹配。
4. **"无"语义贯穿匹配**：学生填「无」视为无要求，`hardVeto` / `hardFilterMatch` / `extractFeatures` 的时间、资质、地域判断均加 `includes('无')` 豁免，避免误杀。
5. **地域判断兼容「线上（不限区域）」**：原 `hardVeto` 只认精确字符串 `'线上'`，修正为 `isOnlineRegion()` 也覆盖「线上（不限区域）」，防止接线后误杀线上导师。

## 二、本次未改动（遵守"只动 bug 部分"规则）
- 前端紧迫度相关代码（已于 1.9.8/1.9.9 移除）。
- 通知机制、飞书 @、sender 死代码清理、提醒引擎假阳性、cron 定时任务、CSV 导入、urgency 后端孤儿存储清理（均为独立待办，不在本指令范围）。
- 后端历史 `interests` 重复 key 告警（非本次引入，未触碰）。

## 三、验证
- 前端 `vite build` 通过；Functions `esbuild` 打包通过。
- 已部署至生产：`https://charity-frontend-9dx.pages.dev`。

## 四、跟进中的新功能：CSV 批量导入（"那就补齐吧"）

应你要求完成了 CSV 批量导入的完整功能（上传→解析→预览→确认写入）：

### 工作方式
1. **上传**：在白名单页点击「CSV 批量导入」→ 选文件（`student_template.csv` / `mentor_template.csv`）→ 选角色 → 点「解析」。
2. **预览**：后端解析 CSV（BOM/CRLF/引号包裹/转义引号全部处理）→ 列映射 → 逐行校验（手机号格式/必填/批次内重复/DB 已存在）→ 返回每行有效/无效状态。**无效行不会写入**。
3. **确认**：点「确认导入（N 条有效）」→ 后端逐条 `addAccount`（跳过已存在手机号）→ 报告导入/跳过/失败数量 → 弹窗关闭、白名单列表自动刷新。

### 后端新增
- `backend/src/utils/csvImport.ts` — 解析引擎 + 列定义 + 校验 + 提交逻辑。
- `POST /v1/admin/csv/import`（`requireAdmin`）— 接收 `{ type, csv }`，返回解析预览。
- `POST /v1/admin/csv/import/:batchId/commit` — 提交有效行。
- `db.ts`：新增 `csv_imports` 表 + `saveCsvImport`/`getCsvImport`/`markCsvImportCommitted`。

### 前端新增
- `admin.ts`：`csvImport` / `csvCommit` API 方法。
- `AdminAccounts.vue`：导入弹窗（角色选择 → 文件选择 → 解析按钮 → 行级校验状态预览 → 确认导入按钮）。
- CSS 样式（非 scoped，因 van-dialog teleport 到 body）。

### 研究阶段发现的同步 bug 修复
- 路由 `addAccount` 从未捕获 `body.preferredSlots` / `body.requiredQualifications`，导致 Alpha 1.9.10 前端表单提交的"期望时段/必需资质"被静默丢弃。已修复（第 1 版 1.9.10 漏了）。

## 五、仍待办
- 活动匹配 `hardFilterMatch` 的"更新导师"路径（`PUT /admin/mentors/:id`）未做同样的 `availableSlots/qualifications` 重映射，编辑导师时间/资质时 `availableSlots` 不会刷新；建议后续统一。

## 六、后续补充（「备注选填 + 导师性格 + 性格匹配加分」）

你指出三个问题，一并修复（同版本，无需升号）：

### ① 备注选填
- 从 `reqChecks` 移除「备注」校验。
- 提交时 `note: form.note || '无'`——留空则自动填"无"，不再提示必填。

### ② 导师添加性格 + AI 标准化
- 导师表单右侧列新增「性格」文本域 +「✨ AI 标准化」按钮 + 标签展示（与学生对等）。
- 后端：
  - `Account` 类型新增 `personalityTags?: string[]`（AI 标准化的标签数组）。
  - DB 新增列 `personalityTags TEXT DEFAULT '[]'` + 迁移 + insertAccount/rowToAccount。
  - `insertAccount` / `rowToAccount` 均已补入。
- 前端：导师 `onAdd` 同时提交 `personality`（格式化文本）和 `personalityTags`（标签数组）。
- CSV 导师模板加「性格」列；README 同步。

### ③ 性格匹配加分（Jaccard 相似度）
- `synonyms.ts`：新增 `NEGATIVE_PERSONALITY_TAGS`（焦虑/孤僻/暴躁/…等负面标签，即使双方共现也不加分）。
- `engine.ts` `extractFeatures` 的 `personality` 维度重写：
  - 如果双方都有 `personalityTags` → 计算正/中性标签的 Jaccard 重叠率（`得分 = 0.5 + 重叠比例 × 0.5`），范围 0.5–1.0。
  - 如果一方或双方无标签 → 回退旧 logic（种子导师关键词匹配）→ 仍未匹配则保持 `0.5`。
  - 负面标签被过滤，不参与分子/分母。
- `buildReasons`：人格理由中附上匹配标签列表。
- 权重 `personality: 0.12` 不变（已足够）。
