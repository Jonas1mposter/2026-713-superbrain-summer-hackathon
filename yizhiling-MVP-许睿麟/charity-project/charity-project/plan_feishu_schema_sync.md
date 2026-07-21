# 飞书三表 → 产品 Schema 同步 - 实施方案（方案 A）

## 决策摘要

| 问题 | 决定 |
|------|------|
| 方案 | **A**（最小侵入，accounts 加列，matches 加列） |
| 需求类型 | **枚举**（学业辅导/职业规划/心理支持/升学指导/技能培训/其他） |
| 每月可用时长 | **Slots 档位**（周末/工作日/晚间，JSON 数组） |
| 紧迫度 | **1-5 整数**（5=最紧急） |
| 性别约束 | **软偏好**（允许异性匹配，不做硬条件否决） |
| 导师超时 | **允许**（不做时长上限硬条件） |
| matches 维度分 | **拆 9 列**（career/industry/major/personality/rating/capacity/region/time/qualification） |
| 硬条件保留 | **原有 5 条不变** + 新增"要求同地区"硬条件 |

---

## 一、D1 Schema 变更

### 1.1 accounts 表新增 11 列

```sql
ALTER TABLE accounts ADD COLUMN gender TEXT DEFAULT '';
ALTER TABLE accounts ADD COLUMN city TEXT DEFAULT '';
ALTER TABLE accounts ADD COLUMN grade TEXT DEFAULT '';
ALTER TABLE accounts ADD COLUMN personality TEXT DEFAULT '';
ALTER TABLE accounts ADD COLUMN needType TEXT DEFAULT '';
ALTER TABLE accounts ADD COLUMN preferredMentorGender TEXT DEFAULT 'any';
ALTER TABLE accounts ADD COLUMN preferredSameRegion INTEGER DEFAULT 0;
ALTER TABLE accounts ADD COLUMN urgency INTEGER DEFAULT 3;
ALTER TABLE accounts ADD COLUMN expectedStudentGender TEXT DEFAULT 'any';
ALTER TABLE accounts ADD COLUMN monthlyAvailableSlots TEXT DEFAULT '[]';
ALTER TABLE accounts ADD COLUMN currentStudentCount INTEGER DEFAULT 0;
```

**各列说明**：

| 列名 | 类型 | 适用角色 | 含义 | 默认值 |
|------|------|---------|------|--------|
| `gender` | TEXT | 通用 | male/female/other | '' |
| `city` | TEXT | 导师 | 常住城市（和 region 解耦） | '' |
| `grade` | TEXT | 学生 | 年级（如"高一""大二"） | '' |
| `personality` | TEXT | 学生 | 性格特征（自由文本） | '' |
| `needType` | TEXT | 学生 | 需求类型（枚举值） | '' |
| `preferredMentorGender` | TEXT | 学生 | 期望导师性别（male/female/any）| 'any' |
| `preferredSameRegion` | INTEGER | 学生 | 要求同地区 0/1 | 0 |
| `urgency` | INTEGER | 学生 | 紧迫度 1-5 | 3 |
| `expectedStudentGender` | TEXT | 导师 | 期望学员性别（male/female/any）| 'any' |
| `monthlyAvailableSlots` | TEXT | 导师 | JSON 数组，档位枚举 | '[]' |
| `currentStudentCount` | INTEGER | 导师 | 已配学生数（冗余缓存） | 0 |

### 1.2 matches 表新增 10 列

```sql
ALTER TABLE matches ADD COLUMN rank INTEGER DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimCareer REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimIndustry REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimMajor REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimPersonality REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimRating REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimCapacity REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimRegion REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimTime REAL DEFAULT 0;
ALTER TABLE matches ADD COLUMN dimQualification REAL DEFAULT 0;
```

**各列说明**（0..1 浮点，与 engine.ts FeatureVector 一一对应）：

| 列名 | 维度 | 含义 |
|------|------|------|
| `dimCareer` | 职业契合 | 学生诉求中被导师覆盖的比例 |
| `dimIndustry` | 行业契合 | |
| `dimMajor` | 专业契合 | |
| `dimPersonality` | 性格契合 | |
| `dimRating` | 导师评分 | (rating-3)/2 |
| `dimCapacity` | 带教余量 | capacity/maxCapacity |
| `dimRegion` | 地域匹配 | 1=匹配, 0=不匹配 |
| `dimTime` | 时间匹配 | 1=有交集, 0=无交集 |
| `dimQualification` | 资质匹配 | 1=满足, 0=不满足 |
| `rank` | 排名 | 同学生内按 score 降序排位 |

---

## 二、后端代码变更

### 2.1 `mockData.ts` — Account interface 扩展

在现有 interface 末尾追加：

```typescript
// === 飞书三表对齐新增 ===
gender?: string                  // male/female/other
city?: string                    // 导师常住城市
grade?: string                   // 学生年级
personalityField?: string        // 学生性格
needType?: string                // 需求类型枚举
preferredMentorGender?: string   // 期望导师性别（学生用）
preferredSameRegion?: boolean    // 要求同地区
urgency?: number                 // 紧迫度 1-5
expectedStudentGender?: string   // 期望学员性别（导师用）
monthlyAvailableSlots?: string[] // 导师可用档位（周末/工作日/晚间）
currentStudentCount?: number     // 已配学生数
```

种子数据同步补充新字段。

### 2.2 `db.ts` — 变更点

#### insertAccount 更新
- SQL INSERT 语句追加 11 个新列
- 新字段序列化规则：gender/city/grade/personalityField/needType/expectedStudentGender 直接存字符串；preferredSameRegion → 0/1；urgency → 整数；monthlyAvailableSlots → JSON 数组字符串

#### rowToAccount 更新
- 解析新列（空值回退默认值）
- monthlyAvailableSlots → `safeJsonArray()`
- urgency → `Number()` 或默认 3

#### insertMatch 更新
- SQL INSERT 追加 10 个新列
- rank 和 9 个 dim 分直接存入

#### rowToMatch 更新
- 新增维度分解析

#### Match 接口扩展
- 新增 `rank?: number`
- 新增 `dimensions?: FeatureVector`（可选，方便前端直接拿）

### 2.3 `match/engine.ts` — 变更点

#### hardVeto 新增
- **要求同地区**：若 `student.preferredSameRegion === true` 且导师不在同地区（region 不匹配且不是线上），否决。

性别匹配 **不做硬条件**（用户确认允许异性匹配）。

#### extractFeatures
- 无逻辑变更，只需确保返回的 FeatureVector 被正确传到 insertMatch

#### regenerateAllMatches
- 改造 insertMatch 调用：传入 rank + 9 维分
- rank 计算：同一学生内按 score 降序，第 1 名 rank=1

---

## 三、需求类型枚举定义

```typescript
const NEED_TYPES = [
  '学业辅导',
  '职业规划', 
  '心理支持',
  '升学指导',
  '技能培训',
  '其他',
] as const

type NeedType = typeof NEED_TYPES[number]
```

飞书表单和前端表单用同枚举下拉。

---

## 四、前端变更

### 4.1 `admin.ts` — TypeScript 类型扩展

- `AdminAccount` 新增 11 个字段
- `AdminMatch` 新增 `rank` + 9 个 `dim*` 字段
- `MatchStudent` 新增：`grade`, `personality`, `needType`, `preferredMentorGender`, `preferredSameRegion`, `urgency`, `gender`
- `MatchMentor` 新增：`gender`, `city`, `expectedStudentGender`, `monthlyAvailableSlots`, `currentStudentCount`

### 4.2 `AdminAccounts.vue` — 添加白名单表单扩展

- 学生 tab 添加：年级、性别、性格、需求类型（下拉枚举）、期望导师性别、要求同地区（开关）、紧迫度（1-5 步进）
- 导师 tab 添加：性别、常住城市、期望学员性别（下拉枚举）、每月可用档位（多选：周末/工作日/晚间）

### 4.3 `MatchList.vue` — 9 维度显示增强

- 展开卡片中 9 维对比图显示**真实数值**（从 `dim*` 读取，不再用 ratioStudent/Mentor 模拟数据）
- 每维结果栏新增具体分数显示

### 4.4 `AdminMatches.vue` — 排名显示

- 匹配卡片头部显示 rank（如 🥇🥈🥉）

---

## 五、执行顺序

| 步骤 | 文件 | 影响范围 |
|------|------|---------|
| 1 | `db.ts` → SCHEMA_SQL + insertAccount/rowToAccount | 数据库结构 + DAO |
| 2 | `db.ts` → insertMatch/rowToMatch/Match 接口 | 匹配存储 |
| 3 | `mockData.ts` → Account/Match 接口 + 种子数据 | 数据模型 |
| 4 | `match/engine.ts` → hardVeto 加同地区 + regenerateAllMatches 传 rank+dim | 匹配引擎 |
| 5 | `routes/v1/index.ts` → approve 时更新 currentStudentCount | API |
| 6 | 前端 `admin.ts` TypeScript 类型 | 类型对齐 |
| 7 | 前端 `AdminAccounts.vue` 表单 | 录入体验 |
| 8 | 前端 `MatchList.vue` + `AdminMatches.vue` | 展示增强 |
| 9 | `wrangler d1 execute --remote` ALTER TABLE | 线上数据库 |

---

## 六、风险点 & 注意事项

1. **ALTER TABLE 是破坏性吗？** → 不是。所有新列都有 DEFAULT，现有数据不受影响。
2. **月度可用时长** → 用户改为档位制，和 `availableSlots` 重叠。这里设计为：`monthlyAvailableSlots` 存导师"愿意投入的时间档位"，`availableSlots` 存导师"能做的时间档位"——两者不同维度，一个表达意愿量，一个表达可服务时间。
3. **currentStudentCount** → 冗余字段，approve 匹配时 +1。首次部署需要对历史已通过匹配做一次回填。
4. **性别字段** → 用 `male`/`female`/`other` 三值，中文展示时映射为 男/女/其他。`expectedStudentGender` 和 `preferredMentorGender` 默认 `any` 表示不限。
5. **匹配维度分** → 从内存 FeatureVector 直接落库，不再丢失。后续可以做"历史某次匹配的维度分变化趋势"分析。
