# Alpha 1.9.8 交付纪要

> 发布时间：2026-07-19 17:30 UTC+8
> 范围：移除「紧迫度」+ 添加白名单表单/CSV 全部字段必填（无信息填「无」）

## 一、改动清单
| # | 文件 | 改动 |
|---|------|------|
| 1 | `frontend/src/views/admin/AdminAccounts.vue` | 模板删除「紧迫度」stepper 块 |
| 2 | `frontend/src/views/admin/AdminAccounts.vue` | `form` 删除 `urgency: 3` |
| 3 | `frontend/src/views/admin/AdminAccounts.vue` | `resetForm` 删除 `form.urgency = 3` |
| 4 | `frontend/src/views/admin/AdminAccounts.vue` | `onAdd` student 分支删除 `urgency: form.urgency` |
| 5 | `frontend/src/views/admin/AdminAccounts.vue` | picker 选项加「无」：`GRADES` / `NEED_TYPES` / `INDUSTRIES` / `SPECIALTIES`（`INTERESTS` 派生）/ `REGIONS` / 客服尺码内联 picker |
| 6 | `frontend/src/views/admin/AdminAccounts.vue` | 多选组加「无」：`weekdayWeekendSlots`（每月可用档位）、`serviceTypes`（可提供服务） |
| 7 | `frontend/src/views/admin/AdminAccounts.vue` | `onAdd` 开头重写为「统一必填校验」：遍历所有可见字段，空则 `showToast('请填写${label}（无则填「无」）')` 并 return |
| 8 | `frontend/src/views/admin/AdminAccounts.vue` | 多选「无」与其他值互斥：勾了「无」又勾其他时仅留 `['无']` |
| 9 | `frontend/src/views/admin/AdminAccounts.vue` | 学生「微信号」由选填改为必填（加 `required` + 校验规则） |
| 10 | `frontend/src/views/admin/AdminAccounts.vue` | 表单顶部加必填提示条 `.req-tip`（样式在 scoped 块） |
| 11 | `frontend/src/version.ts` | `APP_VERSION = 'Alpha 1.9.8'` |
| 12 | `csv-templates/student_template.csv` | 移除「紧迫度」列（现 13 列） |
| 13 | `csv-templates/README.md` | 移除紧迫度说明；全部字段标注「必填」，无信息填 `无`；多值 `;` 分隔 |

## 二、必填校验覆盖字段
**学生**：手机号、姓名、性别、年级、性格、感兴趣方向、学校、微信号、客服尺码、需求类型、期望导师性别、备注。
**导师**：手机号、姓名、性别、常住城市、期望学员性别、每月可用档位、所属行业、可提供服务、专精领域、期望辅导区域、擅长授课主题、资质类型、毕业院校、工作年限、所在机构、年度时长上限、导师微信号、飞书用户ID。

> 说明：`preferredMentorGender` / `expectedStudentGender` 默认 `any`、`preferredSameRegion` 开关、`maxCapacity` 步进器、`workYears` / `annualHoursCap` 数字均有默认值，不会触发"空"拦截；`性别` 为 radio 必须选（男/女/其他）。`region`（学生 CSV 留痕字段，UI 不可见）未纳入校验，保持原行为。

## 三、未改动（提示）
- 列表/匹配页的 **紧迫度展示**（`AccountList.vue`、`MatchList.vue` 的星级显示，`api/admin.ts` 类型里的 `urgency?`）本轮**未动**：它们均有 `v-if` 守卫，新账号不再带 urgency 值，不会报错，只是不再有星级。是否一并下线展示代码待你确认。
- 后端未改：紧迫度此前即非后端必填；本次前端不再提交该字段即可。

## 四、验证（构建 + 部署）
| 项 | 结果 |
|----|------|
| `npx vite build` | 成功（AdminAccounts chunk 25.61 kB）✅ |
| `wrangler pages deploy` | 成功，`https://charity-frontend-9dx.pages.dev` ✅ |
| 产物含 `Alpha 1.9.8` | 已确认（index chunk）✅ |
| 构建告警 | `index.ts` 后端 `interests` 重复 key（历史代码，非本次引入，仅 warning） |

## 五、版本
- `APP_VERSION = 'Alpha 1.9.8'`
- `BUILD_TIME = '2026-07-19 17:30 UTC+8'`
