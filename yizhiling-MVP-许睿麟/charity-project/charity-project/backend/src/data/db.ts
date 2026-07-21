// D1 持久化层：matches（审核队列） + history（AI 加权闭环） + daily_password（每日管理员强密码）
// 设计：
//   - 首次请求时建表（CREATE IF NOT EXISTS，幂等）
//   - 首次请求时若 matches/history 表为空，灌入初始种子（4 条匹配 + 8 条合成历史）
//   - daily_password 不自动灌种子，由 Cron Trigger 或首次请求时生成
//   - 后续所有读写走 D1（跨 Cloudflare 隔离一致，模块重启不丢）

import type { Match, HistoryRecord, Account } from './mockData'

export interface D1Binding {
  prepare(sql: string): any
  batch(statements: any[]): Promise<any>
  exec?(sql: string): Promise<any>
  withSession?<T>(fn: (s: any) => Promise<T>): Promise<T>
}

export interface DailyPassword {
  id: string
  password: string
  createdAt: number
  shown: boolean   // 0=false 1=true，是否已被管理员查看过
}

export interface AccountRecord extends Account {
  // 与 Account 完全相同，仅用于导出类型
}

// 简化：实际就是 D1Database，这里用 duck typing 兼容 tsx 测试
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  studentId TEXT NOT NULL,
  studentName TEXT NOT NULL,
  mentorId TEXT NOT NULL,
  mentorName TEXT NOT NULL,
  score INTEGER NOT NULL,
  reasons TEXT NOT NULL,
  status TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  reviewedAt INTEGER,
  reviewedBy TEXT,
  -- 飞书三表对齐：排名 + 9 维特征分
  rank INTEGER DEFAULT 0,
  dimCareer REAL DEFAULT 0,
  dimIndustry REAL DEFAULT 0,
  dimMajor REAL DEFAULT 0,
  dimPersonality REAL DEFAULT 0,
  dimRating REAL DEFAULT 0,
  dimCapacity REAL DEFAULT 0,
  dimRegion REAL DEFAULT 0,
  dimTime REAL DEFAULT 0,
  dimQualification REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_matches_student ON matches(studentId);

-- V2 / Alpha 1.7.0：辅导收获存储台（替代实时聊天；内容沉淀为全体学员共享资产）
-- 学生记录每次辅导的日期/时长/主题/内容/收获；导师以评论方式补充；服务时长按 durationMin 聚合
CREATE TABLE IF NOT EXISTS tutoring_records (
  id TEXT PRIMARY KEY,
  matchId TEXT,                         -- 关联匹配（可空：未匹配也可记录）
  studentId TEXT NOT NULL,
  studentName TEXT NOT NULL,
  mentorId TEXT NOT NULL,
  mentorName TEXT NOT NULL,
  recordDate TEXT NOT NULL,             -- 辅导日期 YYYY-MM-DD
  durationMin INTEGER NOT NULL DEFAULT 0, -- 时长（分钟）
  topic TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',     -- 辅导内容
  harvest TEXT NOT NULL DEFAULT '',     -- 收获
  mentorComment TEXT,                   -- 导师评论补充
  mentorCommentedAt INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tr_student ON tutoring_records(studentId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_tr_mentor ON tutoring_records(mentorId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_tr_match ON tutoring_records(matchId);

CREATE TABLE IF NOT EXISTS history (
  id TEXT PRIMARY KEY,
  studentId TEXT NOT NULL,
  studentName TEXT NOT NULL,
  mentorId TEXT NOT NULL,
  mentorName TEXT NOT NULL,
  studentIntent TEXT NOT NULL,
  mentorProfile TEXT NOT NULL,
  outcome TEXT NOT NULL,
  rating REAL,
  synthetic INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_history_created ON history(createdAt);

CREATE TABLE IF NOT EXISTS daily_password (
  id TEXT PRIMARY KEY,
  password TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  shown INTEGER NOT NULL DEFAULT 0
);

-- V1.9.28：站内通知中心表（学生端 Tab Bar "通知"用）
-- 匹配成功、活动邀请、未回复催办等场景——不再发飞书，改发到这里
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,                    -- ULID
  userId TEXT NOT NULL,                   -- 接收者账号 ID（学生/导师/管理员）
  userRole TEXT NOT NULL,                 -- student / mentor / admin
  type TEXT NOT NULL,                     -- 通知类型：match_success / invite_confirm / first_comm_reminder / system
  title TEXT NOT NULL,                    -- 通知标题
  body TEXT NOT NULL,                     -- 通知正文（lark_md 格式）
  relatedUrl TEXT,                        -- 跳转链接（如 /match / /student/home）
  refType TEXT,                           -- 关联实体类型：match / event_pair
  refId TEXT,                             -- 关联实体 ID
  isRead INTEGER NOT NULL DEFAULT 0,     -- 0=未读 / 1=已读
  createdAt INTEGER NOT NULL,             -- 创建时间
  readAt INTEGER                          -- 阅读时间
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(userId, isRead, createdAt);
CREATE INDEX IF NOT EXISTS idx_notif_ref ON notifications(refType, refId);

-- V1.9.26 / 通知 Agent：飞书通知触发记录表（PRD v2 §10 通知 Agent）
-- 用于"未回复追踪 + 效果统计 + 审计追溯"
CREATE TABLE IF NOT EXISTS lark_notifications (
  id TEXT PRIMARY KEY,                 -- ULID
  scenario TEXT NOT NULL,              -- 5 模板：match_success_mentor/match_success_student/invite_confirm/first_comm_reminder/no_reply_followup
  refType TEXT NOT NULL,               -- 关联实体类型：match/event_pair/feedback
  refId TEXT NOT NULL,                 -- 关联实体 ID
  recipientId TEXT,                    -- 接收者账号 ID（mentor 或 student）
  recipientRole TEXT,                  -- mentor / student / admin
  payload TEXT,                         -- 发送时的完整 payload（JSON 字符串，便于重发）
  status TEXT NOT NULL DEFAULT 'sent',  -- sent / failed / replied / expired
  sentAt INTEGER NOT NULL,             -- 发送时间
  repliedAt INTEGER,                   -- 回复时间（人工审后由 cron 标记）
  expiresAt INTEGER,                   -- 过期时间（用于"未回复催办"判断）
  errorMsg TEXT                        -- 失败原因
);
CREATE INDEX IF NOT EXISTS idx_lark_ref ON lark_notifications(refType, refId);
CREATE INDEX IF NOT EXISTS idx_lark_status ON lark_notifications(status, sentAt);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  phone TEXT UNIQUE,  -- v2 改为可空：孤儿学生可无手机号（用 studentId 登录）
  password TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  avatar TEXT NOT NULL,
  interests TEXT,
  goal TEXT,
  preferredSlots TEXT,
  requiredQualifications TEXT,
  domains TEXT,
  tags TEXT,
  rating REAL,
  capacity INTEGER,
  maxCapacity INTEGER,
  paused INTEGER DEFAULT 0,
  region TEXT,
  availableSlots TEXT,
  qualifications TEXT,
  serviceTypes TEXT DEFAULT '[]',
  industry TEXT DEFAULT '',
  -- v2 学生独立账号新增字段
  username TEXT,         -- 学生登录名（孤儿友好，可选）
  studentId TEXT,        -- 孤儿 ID（不可重复）
  mustChangePassword INTEGER NOT NULL DEFAULT 0,  -- 1=首次登录需强制改密
  -- 飞书三表对齐新增 (accounts)
  gender TEXT DEFAULT '',
  city TEXT DEFAULT '',
  grade TEXT DEFAULT '',
  personality TEXT DEFAULT '',
  needType TEXT DEFAULT '',
  preferredMentorGender TEXT DEFAULT 'any',
  preferredSameRegion INTEGER DEFAULT 0,
  urgency INTEGER DEFAULT 3,
  expectedStudentGender TEXT DEFAULT 'any',
  monthlyAvailableSlots TEXT DEFAULT '[]',
  currentStudentCount INTEGER DEFAULT 0,
  createdAt INTEGER NOT NULL,
  -- 2026 暑期营员信息表新增字段（与飞书表对齐）
  school TEXT DEFAULT '',          -- 学校
  wechat TEXT DEFAULT '',          -- 微信号
  tshirtSize TEXT DEFAULT '',      -- 客服尺码（S/M/L/XL）
  note TEXT DEFAULT ''             -- 备注
);
CREATE INDEX IF NOT EXISTS idx_accounts_type ON accounts(type);
CREATE INDEX IF NOT EXISTS idx_accounts_phone ON accounts(phone);
-- v2：学生登录凭证唯一索引（SQLite UNIQUE 允许多个 NULL）
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_username ON accounts(username) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_studentId ON accounts(studentId) WHERE studentId IS NOT NULL;

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT PRIMARY KEY,
  failCount INTEGER NOT NULL DEFAULT 0,
  lastFailAt INTEGER NOT NULL DEFAULT 0,
  lockedUntil INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS admin_totp (
  username TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  boundAt INTEGER NOT NULL,
  lastUsedAt INTEGER NOT NULL DEFAULT 0
);

-- 高 ROI #4：分级阈值 + Top-N 配置（管理员可调）
-- 单一配置行：id='default'
-- strongMin: 强推荐最低分；cautionMax: 谨慎推荐最高分；topN: 每个学生推荐导师数
CREATE TABLE IF NOT EXISTS match_config (
  id TEXT PRIMARY KEY,
  strongMin INTEGER NOT NULL DEFAULT 80,
  cautionMax INTEGER NOT NULL DEFAULT 60,
  topN INTEGER NOT NULL DEFAULT 5
);

-- V1.9.30：match_config 加 customWeights 列（JSON 字符串）—— 持久化 admin 审批后的 weight 调整
-- null = 用 DEFAULT_WEIGHTS；非 null = 用这个值

-- v2 学生反馈系统：学生 → 导师评分 + 评论（可匿名）
CREATE TABLE IF NOT EXISTS student_feedback (
  id TEXT PRIMARY KEY,
  mentorId TEXT NOT NULL,
  mentorName TEXT NOT NULL,
  rating INTEGER NOT NULL,         -- 1-5
  comment TEXT,                    -- 学生评论（已脱敏）
  isAnonymous INTEGER NOT NULL DEFAULT 0,
  studentIdAtSubmit TEXT,          -- 提交时的学生 ID（匿名时为空）
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_mentor ON student_feedback(mentorId);
CREATE INDEX IF NOT EXISTS idx_feedback_created ON student_feedback(createdAt);

-- V1.9.45 / Alpha 1.6.0：投诉表（学生投诉 mentor / mentor 投诉学生 / admin 代提）
--   severity: low / medium / high（AI 研判后写入）
--   status: pending / ai_reviewing / banned / dismissed
CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  complainantId TEXT NOT NULL,         -- 投诉人 ID
  complainantRole TEXT NOT NULL,       -- student / mentor
  targetId TEXT NOT NULL,              -- 被投诉人 ID
  targetRole TEXT NOT NULL,            -- student / mentor
  reason TEXT NOT NULL,                -- 投诉原因
  severity TEXT NOT NULL DEFAULT 'pending',  -- pending / low / medium / high
  aiSuggestion TEXT,                   -- AI 建议的封号级别 + 理由
  status TEXT NOT NULL DEFAULT 'pending',  -- pending / banned / dismissed
  resolvedBy TEXT,                     -- 处理人 admin user
  resolvedAt INTEGER,                  -- 处理时间
  resolutionNote TEXT,                 -- 处理备注
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_complaints_target ON complaints(targetId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status, severity);
CREATE INDEX IF NOT EXISTS idx_complaints_created ON complaints(createdAt DESC);

-- v2 AI 评分调整建议：pending / approved / rejected
CREATE TABLE IF NOT EXISTS ai_adjustment_suggestions (
  id TEXT PRIMARY KEY,
  mentorId TEXT NOT NULL,
  mentorName TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'rating',     -- 'rating' = 导师评分调整 / 'weight' = 匹配权重调整
  currentRating REAL NOT NULL,
  suggestedRating REAL NOT NULL,            -- kind='rating' 用；kind='weight' 存 0
  suggestedDelta TEXT,                      -- kind='weight' 用：9 维 weight 增量 JSON
  rationale TEXT NOT NULL,
  confidence TEXT NOT NULL,                 -- high/medium/low
  status TEXT NOT NULL DEFAULT 'pending',
  reviewerNote TEXT,
  reviewedBy TEXT,
  reviewedAt INTEGER,
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_suggestions_status ON ai_adjustment_suggestions(status);
CREATE INDEX IF NOT EXISTS idx_suggestions_kind ON ai_adjustment_suggestions(kind);

-- v3 性格标签库（AI 标准化匹配用，管理员可在后台增删）
CREATE TABLE IF NOT EXISTS personality_tags (
  tag_id TEXT PRIMARY KEY,       -- 如 'introvert'、'creative'
  tag_name TEXT NOT NULL,        -- 中文标签，如 '内向'、'创新思维'
  category TEXT DEFAULT '性格'   -- 分类：性格/能力/偏好
);

-- V1.9.8 学生激励机制：积分 + 等级
CREATE TABLE IF NOT EXISTS student_points (
  studentId TEXT PRIMARY KEY,
  points INTEGER NOT NULL DEFAULT 0,
  level TEXT NOT NULL DEFAULT '萌新营员',
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS point_events (
  id TEXT PRIMARY KEY,
  studentId TEXT NOT NULL,
  event TEXT NOT NULL,           -- 事件名：first_login/personality_set/feedback_submit/feedback_accepted
  delta INTEGER NOT NULL,        -- 积分变化
  refId TEXT,                    -- 关联 ID（如 feedback.id）
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_point_events_student ON point_events(studentId, createdAt DESC);

-- v3 活动表（管理员手动创建，AI 辅助匹配）
CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  event_date TEXT DEFAULT '',       -- yyyy-mm-dd
  event_time TEXT DEFAULT '',       -- hh:mm-hh:mm
  location TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',  -- V1.9.40：pending/approved/rejected/completed
  created_by TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER DEFAULT 0
);

-- v3 活动匹配对（一个活动中可以有多对匹配）
CREATE TABLE IF NOT EXISTS event_pairs (
  pair_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  mentor_id TEXT NOT NULL,
  mentor_name TEXT NOT NULL,
  score INTEGER DEFAULT 0,
  reasons TEXT DEFAULT '[]',        -- JSON 数组
  mentor_status TEXT DEFAULT 'pending',  -- pending / invited / confirmed / declined
  student_status TEXT DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_pairs_event ON event_pairs(event_id);

-- P4：Agent 提醒引擎状态表
--   stage:     first_comm(首次沟通) / no_reply(未回复催办) / quarterly(季度沟通)
--   channel:   feishu(飞书) / wechat(微信，运营介入)
--   strikeCount/maxStrikes: 当前渠道已发送次数（飞书默认最多 3 次）
--   status:    active(进行中) / done(已确认) / handoff(已升级微信) / expired(失效)
--   nextSendAt: 下次应发送时间（cron 只处理到期行，避免重复打扰）
CREATE TABLE IF NOT EXISTS reminder_state (
  id TEXT PRIMARY KEY,
  matchId TEXT NOT NULL,
  studentId TEXT,
  mentorId TEXT,
  stage TEXT NOT NULL,
  scenario TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'feishu',
  strikeCount INTEGER NOT NULL DEFAULT 0,
  maxStrikes INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'active',
  lastSentAt INTEGER,
  nextSendAt INTEGER,
  doneAt INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminder_match ON reminder_state(matchId);
CREATE INDEX IF NOT EXISTS idx_reminder_due ON reminder_state(status, nextSendAt);

-- P4 增强（Alpha 1.9.1）：导师「飞书未响应」逐次留痕表
--   每次引擎判定某条提醒在飞书渠道未获响应（到期仍未回复）→ 落一条记录
--   用于审计「某导师累计几次未响应」，并在累计达上限时通知管理员
CREATE TABLE IF NOT EXISTS mentor_nonresponse_log (
  id TEXT PRIMARY KEY,
  mentorId TEXT,
  matchId TEXT,
  studentId TEXT,
  stage TEXT NOT NULL,
  strikeIndex INTEGER NOT NULL,   -- 第几次未响应（1-based，等于当时 strikeCount）
  reminderId TEXT,
  detectedAt INTEGER NOT NULL,    -- 判定未响应的时间
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nonresp_mentor ON mentor_nonresponse_log(mentorId);
CREATE INDEX IF NOT EXISTS idx_nonresp_match ON mentor_nonresponse_log(matchId);
-- Alpha 1.9.10 / CSV 批量导入：持久化解析批次（审批异步，CF 多实例内存态不可靠，必须落库）
CREATE TABLE IF NOT EXISTS csv_imports (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,          -- student | mentor
  rows TEXT NOT NULL,          -- JSON：每行 { rowIndex, fields, errors, valid }
  status TEXT NOT NULL,        -- pending | committed
  createdAt INTEGER NOT NULL
);
`

// V1.9.36 / Alpha 1.3.2：数据留痕 — 3 张 log 表（对齐资产库 CSV 模板）
//   students_log   ↔ students_数据表.csv
//   mentors_log    ↔ mentors_数据表.csv
//   matches_log    ↔ matches_template_数据表.csv
// 每次业务事件（白名单增改 / 匹配批准 / 反馈提交 / 评分调整）追加一行，导出时按时间倒序
const LOG_SCHEMA_SQL = `
-- 学生留痕：每次白名单增改/反馈都加一行
CREATE TABLE IF NOT EXISTS students_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  studentId TEXT NOT NULL,         -- 学生ID（S001 或 STU-XXX）
  grade TEXT,                       -- 年级
  region TEXT,                      -- 地区（如"四川县城"）
  gender TEXT,                      -- 性别
  interests TEXT,                   -- 感兴趣方向
  needType TEXT,                    -- 需求类型
  personality TEXT,                 -- 性格
  preferredSameGender TEXT,         -- 要求同性别
  preferredSameRegion TEXT,         -- 要求同地区
  urgency INTEGER,                  -- 紧迫度
  status TEXT,                      -- 状态（待匹配/已匹配/...）
  eventType TEXT NOT NULL,          -- created/updated/feedback
  rating INTEGER,                   -- 反馈评分（feedback 时填）
  feedbackComment TEXT,             -- 反馈内容（feedback 时填）
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_students_log_student ON students_log(studentId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_students_log_created ON students_log(createdAt DESC);

-- 导师留痕：每次白名单增改/匹配/评分调整都加一行
CREATE TABLE IF NOT EXISTS mentors_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mentorId TEXT NOT NULL,
  gender TEXT,
  city TEXT,                        -- 常住城市
  industry TEXT,                    -- 行业
  specialty TEXT,                   -- 专精领域
  preferredRegion TEXT,             -- 期望辅导区域
  preferredStudentGender TEXT,      -- 期望学员性别
  monthlyAvailableHours INTEGER,    -- 每月可用时长
  maxCapacity INTEGER,              -- 可同时辅导人数
  teachingTopics TEXT,              -- 擅长授课主题
  serviceTypes TEXT,                -- 可提供服务
  tags TEXT,                        -- 画像标签
  currentStudentCount INTEGER,      -- 已配学生数
  usedHours INTEGER,                -- 已用时长
  totalServiceHours INTEGER,        -- 累计服务时长
  totalStudentsServed INTEGER,      -- 累计服务学生数
  rating REAL,                      -- 好评率
  contributionScore INTEGER,        -- 组织贡献分
  starLevel TEXT,                   -- 当前星级
  qualification TEXT,               -- 资质类型
  school TEXT,                      -- 毕业院校
  workYears INTEGER,                -- 工作年限
  serviceStatus TEXT,               -- 服务状态
  mentorLevel TEXT,                 -- 导师级别
  organization TEXT,                -- 所在机构
  annualHoursCap INTEGER,           -- 年度时长上限
  eventType TEXT NOT NULL,          -- created/updated/matched/rating_changed
  eventDetail TEXT,                 -- 事件详情（如 "rating 4.8 → 5.0"）
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mentors_log_mentor ON mentors_log(mentorId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_mentors_log_created ON mentors_log(createdAt DESC);

-- 匹配留痕：每次匹配跑完/批准/拒绝都加一行
CREATE TABLE IF NOT EXISTS matches_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  matchId TEXT NOT NULL,
  studentId TEXT NOT NULL,
  mentorId TEXT NOT NULL,
  totalScore REAL,                  -- 综合得分
  dimScores TEXT,                   -- 各维度得分（JSON 字符串）
  rank INTEGER,                     -- 排名
  reason TEXT,                      -- 匹配理由
  status TEXT,                      -- 状态（pending/approved/rejected）
  matchDate TEXT,                   -- 时间（yyyy-mm-dd HH:MM:SS）
  dimIndustry REAL,                 -- 行业得分
  dimNeed REAL,                     -- 需求得分
  dimService REAL,                  -- 服务得分
  dimRegion REAL,                   -- 地区得分
  dimPersonality REAL,              -- 性格得分
  dimPortrait REAL,                 -- 画像得分
  eventType TEXT NOT NULL,          -- created/approved/rejected
  createdAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_matches_log_match ON matches_log(matchId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_matches_log_student ON matches_log(studentId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_matches_log_mentor ON matches_log(mentorId, createdAt DESC);
`

let schemaReady = false
export async function ensureSchema(db: D1Binding): Promise<void> {
  // 改进：用 PRAGMA table_info 检查 kind 列是否存在（兼容历史 schemaReady=true 但迁移未生效的 isolate）
  if (schemaReady) {
    try {
      const r = await db.prepare("PRAGMA table_info(ai_adjustment_suggestions)").all() as any
      const cols = (r.results || []).map((c: any) => c.name)
      if (cols.includes('kind') && cols.includes('suggestedDelta')) return
      // 缺列：强制跑迁移
    } catch { /* 表不存在：跑 SCHEMA_SQL */ }
  }
  // V1.9.41 bug fix：检查 events 表的所有新列（之前只检查 ai_adjustment_suggestions，
  //   导致新加的 events 列 migration 漏跑）
  try {
    const r = await db.prepare("PRAGMA table_info(events)").all() as any
    const cols = (r.results || []).map((c: any) => c.name)
    if (!cols.includes('selectedMentorId') || !cols.includes('studentIds')) {
      // 缺列：强制跑迁移（清 schemaReady flag）
      schemaReady = false
    }
  } catch { /* events 表不存在：跑 SCHEMA_SQL */ }
  // D1 不支持一次 exec 多语句分号（部分客户端支持），稳妥起见逐条
  const stmts = SCHEMA_SQL.split(';').map((s) => s.trim()).filter(Boolean)
  for (const sql of stmts) {
    await db.prepare(sql).run()
  }
  // V1.9.36：3 张数据留痕 log 表
  const logStmts = LOG_SCHEMA_SQL.split(';').map((s) => s.trim()).filter(Boolean)
  for (const sql of logStmts) {
    await db.prepare(sql).run()
  }
  // 增量迁移：补齐可能在旧版 schema 中缺失的列（ALTER TABLE 逐条 try-catch，已存在的列自动跳过）
  const migrations = [
    // accounts — v2 学生独立账号
    `ALTER TABLE accounts ADD COLUMN username TEXT`,
    `ALTER TABLE accounts ADD COLUMN studentId TEXT`,
    `ALTER TABLE accounts ADD COLUMN mustChangePassword INTEGER NOT NULL DEFAULT 0`,
    // accounts — v3 导师扩展
    `ALTER TABLE accounts ADD COLUMN serviceTypes TEXT DEFAULT '[]'`,
    `ALTER TABLE accounts ADD COLUMN industry TEXT DEFAULT ''`,
    // accounts — 飞书三表对齐
    `ALTER TABLE accounts ADD COLUMN gender TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN city TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN grade TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN personality TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN needType TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN preferredMentorGender TEXT DEFAULT 'any'`,
    `ALTER TABLE accounts ADD COLUMN preferredSameRegion INTEGER DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN urgency INTEGER DEFAULT 3`,
    `ALTER TABLE accounts ADD COLUMN expectedStudentGender TEXT DEFAULT 'any'`,
    `ALTER TABLE accounts ADD COLUMN monthlyAvailableSlots TEXT DEFAULT '[]'`,
    `ALTER TABLE accounts ADD COLUMN currentStudentCount INTEGER DEFAULT 0`,
    // Alpha 1.9.10：导师性格标签（AI 标准化数组，用于性格匹配）
    `ALTER TABLE accounts ADD COLUMN personalityTags TEXT DEFAULT '[]'`,
    // matches — 飞书三表对齐（排名+9维)
    `ALTER TABLE matches ADD COLUMN rank INTEGER DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimCareer REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimIndustry REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimMajor REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimPersonality REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimRating REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimCapacity REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimRegion REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimTime REAL DEFAULT 0`,
    `ALTER TABLE matches ADD COLUMN dimQualification REAL DEFAULT 0`,
    // accounts — 2026 暑期营员信息表（V1.9.8）
    `ALTER TABLE accounts ADD COLUMN school TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN wechat TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN tshirtSize TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN note TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN larkOpenId TEXT DEFAULT ''`,  // 飞书 open_id（@ 通知用）
    // V1.9.32：ai_adjustment_suggestions 加 kind + suggestedDelta 列
    // 注意：D1/SQLite 在已有数据的表上 ADD COLUMN NOT NULL 可能失败，故用 NULL + 读时默认
    `ALTER TABLE ai_adjustment_suggestions ADD COLUMN kind TEXT`,
    `ALTER TABLE ai_adjustment_suggestions ADD COLUMN suggestedDelta TEXT`,
    // V1.9.32：match_config 加 customWeights 列（兼容老 schema：可能只有 strongMin/cautionMax/topN）
    `ALTER TABLE match_config ADD COLUMN customWeights TEXT`,
    // V1.9.40：events 加活动状态机 + 审批字段
    `ALTER TABLE events ADD COLUMN selectedMentorId TEXT`,
    `ALTER TABLE events ADD COLUMN approvedAt INTEGER`,
    `ALTER TABLE events ADD COLUMN approvedBy TEXT`,
    `ALTER TABLE events ADD COLUMN rejectedReason TEXT`,
    // V1.9.40：events 加绑定学生组（活动=已固化的学生组，创建后学生不可变）
    `ALTER TABLE events ADD COLUMN studentIds TEXT`,
    // V2 / Alpha 1.6.3：导师风险评估列（仅后台可见）
    `ALTER TABLE accounts ADD COLUMN complaintOther INTEGER DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN complaintIllegal INTEGER DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN complaintAbsence INTEGER DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN complaintAttitude INTEGER DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN riskScore INTEGER DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN riskLevel TEXT DEFAULT 'low'`,
    `ALTER TABLE accounts ADD COLUMN riskUpdatedAt INTEGER DEFAULT 0`,
    // V2 / Alpha 1.6.3：投诉原因分类（其他/违法犯罪/无故旷课/态度不好）
    `ALTER TABLE complaints ADD COLUMN reasonType TEXT`,
    // Alpha 1.9.18：CSV 导师字段补全（insertAccount 之前缺失，导致编辑/新建导师时数据丢失）
    `ALTER TABLE accounts ADD COLUMN specialty TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN teachingTopics TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN workYears INTEGER`,
    `ALTER TABLE accounts ADD COLUMN annualHoursCap INTEGER`,
    `ALTER TABLE accounts ADD COLUMN organization TEXT DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN mentorSchool TEXT DEFAULT ''`,
    // Alpha 1.9.18：MBTI 人格类型（性格匹配用）
    `ALTER TABLE accounts ADD COLUMN mbti TEXT DEFAULT ''`,
  ]
  for (const sql of migrations) {
    try { await db.prepare(sql).run() } catch { /* 列已存在则跳过 */ }
  }
  schemaReady = true
}

// V1.9.17 / Alpha1.2：seed admin 账号（首次启动自动插入 admin/admin123）
// 幂等：存在则不重复插入
export async function seedAdmin(db: D1Binding): Promise<void> {
  const r = await db.prepare('SELECT id FROM accounts WHERE id = ? AND type = ?')
    .bind('admin', 'admin').first()
  if (r) return
  await db.prepare(`
    INSERT INTO accounts (id, username, name, password, type, avatar, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind('admin', 'admin', '系统管理员', 'admin123', 'admin', '👑', Date.now()).run()
}

// ========== Matches ==========

export async function getAllMatches(db: D1Binding): Promise<Match[]> {
  const { results } = await db.prepare('SELECT * FROM matches ORDER BY createdAt ASC').all()
  return (results || []).map(rowToMatch)
}

export async function getMatchesByStatus(db: D1Binding, status?: string): Promise<Match[]> {
  const sql = status
    ? 'SELECT * FROM matches WHERE status = ? ORDER BY createdAt ASC'
    : 'SELECT * FROM matches ORDER BY createdAt ASC'
  const stmt = status ? db.prepare(sql).bind(status) : db.prepare(sql)
  const { results } = await stmt.all()
  return (results || []).map(rowToMatch)
}

export async function getMatchById(db: D1Binding, id: string): Promise<Match | null> {
  const r = await db.prepare('SELECT * FROM matches WHERE id = ?').bind(id).first()
  return r ? rowToMatch(r) : null
}

export async function countMatches(db: D1Binding): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM matches').first()
  return Number((r as any)?.n ?? 0)
}

export async function insertMatch(db: D1Binding, m: Match): Promise<void> {
  await db.prepare(
    'INSERT OR REPLACE INTO matches (id, studentId, studentName, mentorId, mentorName, score, reasons, status, createdAt, reviewedAt, reviewedBy, rank, dimCareer, dimIndustry, dimMajor, dimPersonality, dimRating, dimCapacity, dimRegion, dimTime, dimQualification) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).bind(
    m.id, m.studentId, m.studentName, m.mentorId, m.mentorName, m.score,
    JSON.stringify(m.reasons), m.status, m.createdAt, m.reviewedAt ?? null, m.reviewedBy ?? null,
    m.rank ?? 0,
    m.dimensions?.need ?? 0, m.dimensions?.industry ?? 0, m.dimensions?.service ?? 0,
    m.dimensions?.personality ?? 0, m.dimensions?.rating ?? 0, m.dimensions?.capacity ?? 0,
    m.dimensions?.region ?? 0, m.dimensions?.time ?? 0, m.dimensions?.qualification ?? 0,
  ).run()
}

// V1.9.38 / Alpha 1.4.0：批量插入 matches — 用于"重新生成匹配"批量操作
// 1 次 batch 替代 N 次串行 await，把 60+ 次 D1 写从 ~30s 降到 ~2s
export async function insertMatchesBatch(db: D1Binding, list: Match[]): Promise<void> {
  if (!list.length) return
  const sql = 'INSERT OR REPLACE INTO matches (id, studentId, studentName, mentorId, mentorName, score, reasons, status, createdAt, reviewedAt, reviewedBy, rank, dimCareer, dimIndustry, dimMajor, dimPersonality, dimRating, dimCapacity, dimRegion, dimTime, dimQualification) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  const stmt = db.prepare(sql)
  const bound = list.map((m) =>
    stmt.bind(
      m.id, m.studentId, m.studentName, m.mentorId, m.mentorName, m.score,
      JSON.stringify(m.reasons), m.status, m.createdAt, m.reviewedAt ?? null, m.reviewedBy ?? null,
      m.rank ?? 0,
      m.dimensions?.need ?? 0, m.dimensions?.industry ?? 0, m.dimensions?.service ?? 0,
      m.dimensions?.personality ?? 0, m.dimensions?.rating ?? 0, m.dimensions?.capacity ?? 0,
      m.dimensions?.region ?? 0, m.dimensions?.time ?? 0, m.dimensions?.qualification ?? 0,
    )
  )
  // D1 batch 上限 1000 条/批
  for (let i = 0; i < bound.length; i += 1000) {
    await db.batch(bound.slice(i, i + 1000))
  }
}

export async function updateMatchStatus(db: D1Binding, id: string, status: 'approved' | 'rejected', reviewer: string): Promise<Match | null> {
  const now = Date.now()
  const cur = await getMatchById(db, id)
  if (!cur) return null
  const next: Match = { ...cur, status, reviewedAt: now, reviewedBy: reviewer }
  await db.prepare(
    'UPDATE matches SET status=?, reviewedAt=?, reviewedBy=? WHERE id=?',
  ).bind(status, now, reviewer, id).run()
  return next
}

// 通用状态变更（不强制写 reviewedAt/reviewedBy）—— 用于 admin 任意改状态
export async function setMatchStatus(db: D1Binding, id: string, status: 'pending' | 'approved' | 'rejected' | 'completed'): Promise<Match | null> {
  const cur = await getMatchById(db, id)
  if (!cur) return null
  await db.prepare('UPDATE matches SET status=? WHERE id=?').bind(status, id).run()
  return { ...cur, status }
}

// P2：学生从 Top-N 候选中选 1 位 —— 仅改状态，不触碰 reviewedAt/reviewedBy（那是管理员终审时才写）
export async function setMatchStatusOnly(db: D1Binding, id: string, status: string): Promise<Match | null> {
  const cur = await getMatchById(db, id)
  if (!cur) return null
  await db.prepare('UPDATE matches SET status=? WHERE id=?').bind(status, id).run()
  return { ...cur, status }
}

// P2：查某学生的匹配行（按状态过滤），用于判断"是否已选/是否已终审"
export async function getMatchesByStudent(db: D1Binding, studentId: string, statuses?: string[]): Promise<Match[]> {
  let sql = 'SELECT * FROM matches WHERE studentId = ?'
  const binds: any[] = [studentId]
  if (statuses && statuses.length) {
    const ph = statuses.map(() => '?').join(',')
    sql += ` AND status IN (${ph})`
    binds.push(...statuses)
  }
  sql += ' ORDER BY createdAt ASC'
  const { results } = await db.prepare(sql).bind(...binds).all()
  return (results || []).map(rowToMatch)
}

export async function clearMatches(db: D1Binding): Promise<void> {
  await db.prepare('DELETE FROM matches').run()
}

// ========== History ==========

export async function getAllHistory(db: D1Binding): Promise<HistoryRecord[]> {
  const { results } = await db.prepare('SELECT * FROM history ORDER BY createdAt ASC').all()
  return (results || []).map(rowToHistory)
}

export async function countHistory(db: D1Binding): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM history').first()
  return Number((r as any)?.n ?? 0)
}

export async function insertHistory(db: D1Binding, h: HistoryRecord): Promise<void> {
  await db.prepare(
    'INSERT OR REPLACE INTO history (id, studentId, studentName, mentorId, mentorName, studentIntent, mentorProfile, outcome, rating, synthetic, createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
  ).bind(
    h.id, h.studentId, h.studentName, h.mentorId, h.mentorName,
    h.studentIntent, h.mentorProfile, h.outcome, h.rating ?? null,
    h.synthetic ? 1 : 0, h.createdAt,
  ).run()
}

export async function deleteHistoryById(db: D1Binding, id: string): Promise<boolean> {
  const r = await db.prepare('DELETE FROM history WHERE id = ?').bind(id).run()
  return Number((r as any)?.meta?.changes ?? 0) > 0
}

export async function clearHistory(db: D1Binding): Promise<void> {
  await db.prepare('DELETE FROM history').run()
}

export async function deleteAllHistory(db: D1Binding): Promise<void> {
  await db.prepare('DELETE FROM history').run()
}

// 工具：行 -> 对象
function rowToMatch(r: any): Match {
  return {
    id: r.id,
    studentId: r.studentId,
    studentName: r.studentName,
    mentorId: r.mentorId,
    mentorName: r.mentorName,
    score: Number(r.score),
    reasons: safeJsonArray(r.reasons),
    status: r.status,
    createdAt: Number(r.createdAt),
    reviewedAt: r.reviewedAt != null ? Number(r.reviewedAt) : undefined,
    reviewedBy: r.reviewedBy ?? undefined,
    rank: r.rank != null ? Number(r.rank) : undefined,
    dimensions: {
      industry: r.dimIndustry != null ? Number(r.dimIndustry) : 0,    // 行业/专业/职业 三合一
      need: r.dimCareer != null ? Number(r.dimCareer) : 0,             // 需求-主题（复用 dimCareer 列）
      service: r.dimMajor != null ? Number(r.dimMajor) : 0,           // 服务类型（复用 dimMajor 列）
      personality: r.dimPersonality != null ? Number(r.dimPersonality) : 0,
      rating: r.dimRating != null ? Number(r.dimRating) : 0,
      capacity: r.dimCapacity != null ? Number(r.dimCapacity) : 0,
      region: r.dimRegion != null ? Number(r.dimRegion) : 0,
      time: r.dimTime != null ? Number(r.dimTime) : 0,
      qualification: r.dimQualification != null ? Number(r.dimQualification) : 0,
    },
  }
}

function rowToHistory(r: any): HistoryRecord {
  return {
    id: r.id,
    studentId: r.studentId,
    studentName: r.studentName,
    mentorId: r.mentorId,
    mentorName: r.mentorName,
    studentIntent: r.studentIntent,
    mentorProfile: r.mentorProfile,
    outcome: r.outcome,
    rating: r.rating != null ? Number(r.rating) : undefined,
    synthetic: Number(r.synthetic) === 1,
    createdAt: Number(r.createdAt),
  }
}

// ========== Daily Password ==========

// 密码学强力密码：20 位，仅含数字 + 大写字母（高 ROI #X Beta V1.9.1）
// 字符集 36 字符（0-9 + A-Z），20 字符熵 ≈ 103.3 bit（仍加密学强）。
// 不含小写字母、特殊符号，避免用户复制粘贴时手写失误（O/0、I/l/1 等）。
// 用 rejection sampling（floor(256/36)*36=252）消除 `b % charsLen` 偏置。
export function generateStrongPassword(length = 20): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const charsLen = chars.length
  // 256 = 36*7 + 4, range = 7*36 = 252，b < 252 时 b % 36 在 0..35 均匀分布
  const range = Math.floor(256 / charsLen) * charsLen
  const out: string[] = []
  while (out.length < length) {
    const arr = new Uint8Array((length - out.length) * 2) // 多生成一些用于 rejection
    crypto.getRandomValues(arr)
    for (const b of arr) {
      if (b < range) {
        out.push(chars[b % charsLen])
        if (out.length === length) break
      }
    }
  }
  return out.join('')
}

export async function getDailyPassword(db: D1Binding): Promise<DailyPassword | null> {
  const r = await db.prepare('SELECT * FROM daily_password WHERE id = ?').bind('today').first()
  if (!r) return null
  const now = Date.now()
  // Bug fix #X（V1.9.11）：轮换周期从 24h 改为 5 分钟 + 轮换时重置 shown=false
  // 用户要求：每 5 分钟必定刷新，无人访问时也通过 keepalive 触发
  const FIVE_MIN = 5 * 60 * 1000
  const createdAt = Number(r.createdAt)
  if (now - createdAt >= FIVE_MIN) {
    return rotateDailyPassword(db)
  }
  return rowToDailyPassword(r)
}

export async function ensureDailyPassword(db: D1Binding): Promise<DailyPassword> {
  const existing = await getDailyPassword(db)
  const now = Date.now()
  const oneDay = 24 * 3600 * 1000
  // 若已有密码且未超过 24 小时，则复用；否则生成新密码
  if (existing && now - existing.createdAt < oneDay) return existing
  const pw = generateStrongPassword(20)
  const rec: DailyPassword = { id: 'today', password: pw, createdAt: now, shown: false }
  await db.prepare(
    'INSERT OR REPLACE INTO daily_password (id, password, createdAt, shown) VALUES (?,?,?,?)',
  ).bind(rec.id, rec.password, rec.createdAt, rec.shown ? 1 : 0).run()
  return rec
}

export async function markDailyPasswordShown(db: D1Binding): Promise<void> {
  await db.prepare('UPDATE daily_password SET shown = 1 WHERE id = ?').bind('today').run()
}

export async function rotateDailyPassword(db: D1Binding, customPassword?: string): Promise<DailyPassword> {
  // V1.9.15：允许前端指定密码（前端本地生成 → 立即显示 → 后端覆盖 D1，避免 D1/Workers 冷启动等待）
  // 安全：auto-rotate 端点本身无鉴权（仅轮换操作，无数据泄露），但前端用 crypto.getRandomValues 加密学强
  const pw = customPassword && /^[0-9A-Z]{20}$/.test(customPassword) ? customPassword : generateStrongPassword(20)
  const rec: DailyPassword = { id: 'today', password: pw, createdAt: Date.now(), shown: false }
  await db.prepare(
    'INSERT OR REPLACE INTO daily_password (id, password, createdAt, shown) VALUES (?,?,?,?)',
  ).bind(rec.id, rec.password, rec.createdAt, rec.shown ? 1 : 0).run()
  return rec
}

function rowToDailyPassword(r: any): DailyPassword {
  return {
    id: r.id,
    password: r.password,
    createdAt: Number(r.createdAt),
    shown: Number(r.shown) === 1,
  }
}

// ========== Accounts（学生/导师白名单） ==========

function serializeStringArray(arr?: string[]): string | undefined {
  if (!arr || arr.length === 0) return undefined
  return JSON.stringify(arr)
}

function parseStringArray(s?: string): string[] {
  if (!s) return []
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export async function getAccountById(db: D1Binding, id: string): Promise<AccountRecord | null> {
  const r = await db.prepare('SELECT * FROM accounts WHERE id = ?').bind(id).first()
  return r ? rowToAccount(r) : null
}

export async function getAccountByPhone(db: D1Binding, phone: string): Promise<AccountRecord | null> {
  const r = await db.prepare('SELECT * FROM accounts WHERE phone = ?').bind(phone).first()
  return r ? rowToAccount(r) : null
}

export async function listAccountsByType(db: D1Binding, type?: 'student' | 'mentor'): Promise<AccountRecord[]> {
  const sql = type ? 'SELECT * FROM accounts WHERE type = ? ORDER BY createdAt ASC' : 'SELECT * FROM accounts ORDER BY createdAt ASC'
  const stmt = type ? db.prepare(sql).bind(type) : db.prepare(sql)
  const { results } = await stmt.all()
  return (results || []).map(rowToAccount)
}

export async function countAccounts(db: D1Binding): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM accounts').first()
  return Number((r as any)?.n ?? 0)
}

/** 生成不可重复的唯一账号 ID，格式：STU-XXXXXXXX（学生）/ MTR-XXXXXXXX（导师） */
export async function generateAccountId(db: D1Binding, type: 'student' | 'mentor'): Promise<string> {
  const prefix = type === 'mentor' ? 'MTR' : 'STU'
  // 最多重试 5 次（碰撞概率 ≈ 0，纯兜底）
  for (let attempt = 0; attempt < 5; attempt++) {
    const hex = [...crypto.getRandomValues(new Uint8Array(4))]
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
    const id = `${prefix}-${hex}`
    const existing = await db.prepare('SELECT 1 FROM accounts WHERE id = ?').bind(id).first()
    if (!existing) return id
  }
  // 极端兜底：加长到 8 字节
  const hex = [...crypto.getRandomValues(new Uint8Array(8))]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  return `${prefix}-${hex.slice(0, 8)}-${hex.slice(8, 16)}`
}

export async function insertAccount(db: D1Binding, a: Account): Promise<void> {
  // V2/Alpha1.6.3：用字段数组构建 SQL，列数与值数永远一致（避免手数 ? 出错）
  const fields: [string, any][] = [
    ['id', a.id],
    ['phone', a.phone],
    ['password', a.password],
    ['name', a.name],
    ['type', a.type],
    ['avatar', a.avatar],
    ['interests', JSON.stringify(a.interests || [])],
    ['goal', a.goal || ''],
    ['preferredSlots', JSON.stringify(a.preferredSlots || [])],
    ['requiredQualifications', JSON.stringify(a.requiredQualifications || [])],
    ['domains', JSON.stringify(a.domains || [])],
    ['tags', JSON.stringify(a.tags || [])],
    ['rating', a.rating ?? null],
    ['capacity', a.capacity ?? null],
    ['maxCapacity', a.maxCapacity ?? null],
    ['paused', a.paused ? 1 : 0],
    ['region', a.region || ''],
    ['availableSlots', JSON.stringify(a.availableSlots || [])],
    ['qualifications', JSON.stringify(a.qualifications || [])],
    ['serviceTypes', JSON.stringify(a.serviceTypes || [])],
    ['industry', a.industry || ''],
    ['gender', a.gender || ''],
    ['city', a.city || ''],
    ['grade', a.grade || ''],
    ['personality', a.personality || ''],
    ['personalityTags', JSON.stringify(a.personalityTags || [])],
    ['mbti', a.mbti || ''],
    ['needType', a.needType || ''],
    ['preferredMentorGender', a.preferredMentorGender || 'any'],
    ['preferredSameRegion', a.preferredSameRegion ? 1 : 0],
    ['urgency', a.urgency ?? 3],
    ['expectedStudentGender', a.expectedStudentGender || 'any'],
    ['monthlyAvailableSlots', JSON.stringify(a.monthlyAvailableSlots || [])],
    ['currentStudentCount', a.currentStudentCount ?? 0],
    ['createdAt', a.createdAt],
    ['school', a.school || ''],
    ['wechat', a.wechat || ''],
    ['larkOpenId', a.larkOpenId || ''],
    ['tshirtSize', a.tshirtSize || ''],
    ['note', a.note || ''],
    // V1.9.36：CSV 留痕字段（insertAccount 之前缺失，导致 PATCH 更新时数据丢失）
    ['specialty', a.specialty || ''],
    ['teachingTopics', JSON.stringify(a.teachingTopics || [])],
    ['workYears', a.workYears ?? null],
    ['annualHoursCap', a.annualHoursCap ?? null],
    // V2/Alpha1.6.3：导师风险评估列
    ['complaintOther', a.complaintOther ?? 0],
    ['complaintIllegal', a.complaintIllegal ?? 0],
    ['complaintAbsence', a.complaintAbsence ?? 0],
    ['complaintAttitude', a.complaintAttitude ?? 0],
    ['riskScore', a.riskScore ?? 0],
    ['riskLevel', a.riskLevel || 'low'],
    ['riskUpdatedAt', a.riskUpdatedAt ?? 0],
    ['mustChangePassword', a.mustChangePassword ? 1 : 0],
  ]
  const cols = fields.map((f) => f[0]).join(', ')
  const placeholders = fields.map(() => '?').join(', ')
  const values = fields.map((f) => f[1])
  await db.prepare(
    `INSERT OR REPLACE INTO accounts (${cols}) VALUES (${placeholders})`,
  ).bind(...values).run()
}

export async function updateAccount(db: D1Binding, id: string, patch: Partial<Account>): Promise<boolean> {
  const existing = await getAccountById(db, id)
  if (!existing) return false
  const next: Account = { ...existing, ...patch }
  await insertAccount(db, next)
  return true
}

export async function deleteAccount(db: D1Binding, id: string): Promise<boolean> {
  const r = await db.prepare('DELETE FROM accounts WHERE id = ?').bind(id).run()
  return Number((r as any)?.meta?.changes ?? 0) > 0
}

export async function clearAccounts(db: D1Binding): Promise<void> {
  await db.prepare('DELETE FROM accounts').run()
}

function rowToAccount(r: any): Account {
  return {
    id: r.id,
    phone: r.phone,
    password: r.password,
    name: r.name,
    type: r.type,
    avatar: r.avatar,
    interests: safeJsonArray(r.interests),
    goal: r.goal || undefined,
    preferredSlots: safeJsonArray(r.preferredSlots),
    requiredQualifications: safeJsonArray(r.requiredQualifications),
    domains: safeJsonArray(r.domains),
    tags: safeJsonArray(r.tags),
    rating: r.rating != null ? Number(r.rating) : undefined,
    capacity: r.capacity != null ? Number(r.capacity) : undefined,
    maxCapacity: r.maxCapacity != null ? Number(r.maxCapacity) : undefined,
    paused: Number(r.paused) === 1,
    region: r.region || undefined,
    availableSlots: safeJsonArray(r.availableSlots),
    qualifications: safeJsonArray(r.qualifications),
    serviceTypes: safeJsonArray(r.serviceTypes),
    industry: r.industry || undefined,
    // v2 学生独立账号字段
    username: r.username ?? undefined,
    studentId: r.studentId ?? undefined,
    mustChangePassword: Number(r.mustChangePassword ?? 0) === 1,
    // 飞书三表对齐新增
    gender: r.gender || undefined,
    city: r.city || undefined,
    grade: r.grade || undefined,
    personality: r.personality || undefined,
    personalityTags: safeJsonArray(r.personalityTags),
    mbti: r.mbti || '',
    needType: r.needType || undefined,
    preferredMentorGender: r.preferredMentorGender || 'any',
    preferredSameRegion: Number(r.preferredSameRegion ?? 0) === 1,
    urgency: r.urgency != null ? Number(r.urgency) : 3,
    expectedStudentGender: r.expectedStudentGender || 'any',
    monthlyAvailableSlots: safeJsonArray(r.monthlyAvailableSlots),
    currentStudentCount: r.currentStudentCount != null ? Number(r.currentStudentCount) : 0,
    createdAt: Number(r.createdAt),
    // 2026 暑期营员信息表新增字段
    school: r.school || '',
    wechat: r.wechat || '',
    larkOpenId: r.larkOpenId || '',
    tshirtSize: r.tshirtSize || '',
    note: r.note || '',
    // Alpha 1.9.18：CSV 导师字段
    specialty: r.specialty || '',
    teachingTopics: safeJsonArray(r.teachingTopics),
    workYears: r.workYears != null ? Number(r.workYears) : undefined,
    annualHoursCap: r.annualHoursCap != null ? Number(r.annualHoursCap) : undefined,
    organization: r.organization || '',
    mentorSchool: r.mentorSchool || '',
    // V2 / Alpha 1.6.3：导师风险评估字段
    complaintOther: r.complaintOther != null ? Number(r.complaintOther) : 0,
    complaintIllegal: r.complaintIllegal != null ? Number(r.complaintIllegal) : 0,
    complaintAbsence: r.complaintAbsence != null ? Number(r.complaintAbsence) : 0,
    complaintAttitude: r.complaintAttitude != null ? Number(r.complaintAttitude) : 0,
    riskScore: r.riskScore != null ? Number(r.riskScore) : 0,
    riskLevel: (r.riskLevel as any) || 'low',
    riskUpdatedAt: r.riskUpdatedAt != null ? Number(r.riskUpdatedAt) : 0,
  }
}

function safeJsonArray(s: string): string[] {
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

// ========== Login Attempts（登录失败锁定） ==========
// 防暴力破解：同一 IP 连续失败 5 次后锁定 15 分钟

const LOGIN_MAX_FAILS = 5
const LOGIN_LOCK_MS = 15 * 60 * 1000 // 15 分钟

export async function checkLoginLocked(db: D1Binding, ip: string): Promise<{ locked: boolean; retryAfterSec: number }> {
  const r = await db.prepare('SELECT lockedUntil FROM login_attempts WHERE ip = ?').bind(ip).first()
  if (!r) return { locked: false, retryAfterSec: 0 }
  const lockedUntil = Number((r as any).lockedUntil ?? 0)
  if (lockedUntil > Date.now()) {
    return { locked: true, retryAfterSec: Math.ceil((lockedUntil - Date.now()) / 1000) }
  }
  // 高 ROI #X：15 分钟锁定已过期 → 删除整条记录，让用户从 failCount=0 重新开始。
  // 否则 failCount 永远累加（5→6→7...），下次失败立即重新锁 15 分钟，造成"15 分钟永远复原不了"的死循环。
  // 注意：checkLoginLocked 之前是只读，现在有副作用（DELETE），但该函数只被 admin login 路由调用，安全。
  if (lockedUntil > 0) {
    await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run()
  }
  return { locked: false, retryAfterSec: 0 }
}

export async function recordLoginFailure(db: D1Binding, ip: string): Promise<void> {
  const now = Date.now()
  const r = await db.prepare('SELECT failCount FROM login_attempts WHERE ip = ?').bind(ip).first()
  if (r) {
    const failCount = Number((r as any).failCount ?? 0) + 1
    const lockedUntil = failCount >= LOGIN_MAX_FAILS ? now + LOGIN_LOCK_MS : 0
    await db.prepare('UPDATE login_attempts SET failCount = ?, lastFailAt = ?, lockedUntil = ? WHERE ip = ?')
      .bind(failCount, now, lockedUntil, ip).run()
  } else {
    await db.prepare('INSERT INTO login_attempts (ip, failCount, lastFailAt, lockedUntil) VALUES (?, 1, ?, 0)')
      .bind(ip, now).run()
  }
}

export async function clearLoginAttempts(db: D1Binding, ip: string): Promise<void> {
  await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run()
}

// ========== Admin TOTP（管理员动态令牌） ==========
// 单管理员：固定 username = 'admin'，存一个 Base32 secret
// 验证逻辑在 data/totp.ts；这里只做持久化

export interface AdminTotpRecord {
  username: string
  secret: string
  boundAt: number
  lastUsedAt: number
}

export async function getAdminTotp(db: D1Binding, username = 'admin'): Promise<AdminTotpRecord | null> {
  const r = await db.prepare('SELECT * FROM admin_totp WHERE username = ?').bind(username).first()
  return r ? rowToAdminTotp(r) : null
}

export async function saveAdminTotp(db: D1Binding, secret: string, username = 'admin'): Promise<void> {
  const now = Date.now()
  await db.prepare(
    'INSERT OR REPLACE INTO admin_totp (username, secret, boundAt, lastUsedAt) VALUES (?, ?, ?, 0)',
  ).bind(username, secret, now).run()
}

export async function updateAdminTotpLastUsed(db: D1Binding, username = 'admin'): Promise<void> {
  await db.prepare('UPDATE admin_totp SET lastUsedAt = ? WHERE username = ?')
    .bind(Date.now(), username).run()
}

export async function deleteAdminTotp(db: D1Binding, username = 'admin'): Promise<void> {
  await db.prepare('DELETE FROM admin_totp WHERE username = ?').bind(username).run()
}

function rowToAdminTotp(r: any): AdminTotpRecord {
  return {
    username: r.username,
    secret: r.secret,
    boundAt: Number(r.boundAt),
    lastUsedAt: Number(r.lastUsedAt ?? 0),
  }
}

// ========== Match Config（高 ROI #4）==========

export interface MatchConfig {
  strongMin: number   // 强推荐最低分（>= 则 strong）
  cautionMax: number  // 谨慎推荐最高分（< 则 caution；介于 cautionMax 与 strongMin 之间为 consider）
  topN: number        // 每个学生推荐导师数
  customWeights?: Record<string, number>  // V1.9.32：自定义 9 维 weight（AI 建议批准后写入）
}

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  strongMin: 80,
  cautionMax: 60,
  topN: 3,
}

export async function getMatchConfig(db: D1Binding): Promise<MatchConfig> {
  try {
    const r = await db.prepare('SELECT * FROM match_config WHERE id = ?').bind('default').first()
    if (!r) {
      // 首次访问：插入默认行
      await db.prepare(
        'INSERT OR REPLACE INTO match_config (id, strongMin, cautionMax, topN, customWeights) VALUES (?, ?, ?, ?, ?)',
      ).bind('default', DEFAULT_MATCH_CONFIG.strongMin, DEFAULT_MATCH_CONFIG.cautionMax, DEFAULT_MATCH_CONFIG.topN, null).run()
      return { ...DEFAULT_MATCH_CONFIG, customWeights: undefined }
    }
    let customWeights: Record<string, number> | undefined
    if ((r as any).customWeights) {
      try { customWeights = JSON.parse((r as any).customWeights) } catch { /* 忽略 */ }
    }
    return {
      strongMin: Number((r as any).strongMin),
      cautionMax: Number((r as any).cautionMax),
      topN: Number((r as any).topN),
      customWeights,
    }
  } catch {
    return { ...DEFAULT_MATCH_CONFIG, customWeights: undefined }
  }
}

export async function setMatchConfig(db: D1Binding, cfg: Partial<MatchConfig>): Promise<MatchConfig> {
  const cur = await getMatchConfig(db)
  const next: MatchConfig = {
    strongMin: cfg.strongMin ?? cur.strongMin,
    cautionMax: cfg.cautionMax ?? cur.cautionMax,
    topN: cfg.topN ?? cur.topN,
    customWeights: cfg.customWeights ?? cur.customWeights,
  }
  await db.prepare(
    'INSERT OR REPLACE INTO match_config (id, strongMin, cautionMax, topN, customWeights) VALUES (?, ?, ?, ?, ?)',
  ).bind('default', next.strongMin, next.cautionMax, next.topN, next.customWeights ? JSON.stringify(next.customWeights) : null).run()
  return next
}

// V1.9.32 / Alpha 1.3.2：把 weight 调整建议（suggestedDelta）合并到 match_config.customWeights
// 已有 customWeights：取并集，新维度的 delta 应用
// null/空：用 DEFAULT_WEIGHTS 作为基准
export async function applyWeightAdjustment(
  db: D1Binding,
  suggestedDelta: Record<string, number>,
): Promise<{ before: Record<string, number> | null; after: Record<string, number> }> {
  // 懒加载 DEFAULT_WEIGHTS：这里 import 会循环，改为动态读
  const { DEFAULT_WEIGHTS } = await import('../match/engine')
  const cfg = await getMatchConfig(db)
  const before = cfg.customWeights || null
  const base = before || { ...DEFAULT_WEIGHTS }
  const after: Record<string, number> = { ...base }
  for (const [k, v] of Object.entries(suggestedDelta || {})) {
    if (typeof v !== 'number' || isNaN(v)) continue
    after[k] = (after[k] ?? DEFAULT_WEIGHTS[k as keyof typeof DEFAULT_WEIGHTS] ?? 0) + v
  }
  await setMatchConfig(db, { customWeights: after })
  return { before, after }
}

// ========== v2 学生反馈系统 ==========

// 学生登录查询：username / studentId / phone 三选一
export async function findAccountForLogin(db: D1Binding, identifier: string): Promise<AccountRecord | null> {
  const r = await db.prepare(
    'SELECT * FROM accounts WHERE username = ? OR studentId = ? OR phone = ? LIMIT 1',
  ).bind(identifier, identifier, identifier).first()
  return r ? rowToAccount(r) : null
}

export interface StudentFeedbackRecord {
  id: string
  mentorId: string
  mentorName: string
  rating: number
  comment?: string
  isAnonymous: boolean
  studentIdAtSubmit?: string
  createdAt: number
}

export async function insertStudentFeedback(db: D1Binding, fb: Omit<StudentFeedbackRecord, 'id'>): Promise<string> {
  const id = `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  await db.prepare(
    'INSERT INTO student_feedback (id, mentorId, mentorName, rating, comment, isAnonymous, studentIdAtSubmit, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    id, fb.mentorId, fb.mentorName, fb.rating,
    fb.comment ?? null, fb.isAnonymous ? 1 : 0,
    fb.studentIdAtSubmit ?? null, fb.createdAt,
  ).run()
  return id
}

export async function listStudentFeedback(
  db: D1Binding,
  opts: { mentorId?: string; limit?: number } = {},
): Promise<StudentFeedbackRecord[]> {
  const limit = opts.limit ?? 100
  let sql = 'SELECT * FROM student_feedback'
  const args: any[] = []
  if (opts.mentorId) {
    sql += ' WHERE mentorId = ?'
    args.push(opts.mentorId)
  }
  sql += ' ORDER BY createdAt DESC LIMIT ?'
  args.push(limit)
  const r = await db.prepare(sql).bind(...args).all()
  return (r.results || []).map(rowToStudentFeedback)
}

export async function hasRecentFeedback(
  db: D1Binding,
  studentId: string,
  mentorId: string,
  withinMs: number,
): Promise<boolean> {
  const r = await db.prepare(
    'SELECT id FROM student_feedback WHERE studentIdAtSubmit = ? AND mentorId = ? AND createdAt >= ? LIMIT 1',
  ).bind(studentId, mentorId, Date.now() - withinMs).first()
  return !!r
}

function rowToStudentFeedback(r: any): StudentFeedbackRecord {
  return {
    id: r.id,
    mentorId: r.mentorId,
    mentorName: r.mentorName,
    rating: Number(r.rating),
    comment: r.comment ?? undefined,
    isAnonymous: Number(r.isAnonymous) === 1,
    studentIdAtSubmit: r.studentIdAtSubmit ?? undefined,
    createdAt: Number(r.createdAt),
  }
}

// ========== 学生积分（V1.9.8 激励机制） ==========

// 等级阈值：积分 -> 称号
export function levelOfPoints(points: number): string {
  if (points >= 300) return '灯塔榜样'
  if (points >= 150) return '资深营员'
  if (points >= 50) return '探索之星'
  return '萌新营员'
}

export interface StudentPointsRow {
  studentId: string
  points: number
  level: string
  updatedAt: number
}

export interface PointEventRow {
  id: string
  studentId: string
  event: string
  delta: number
  refId?: string
  createdAt: number
}

export async function getStudentPoints(db: D1Binding, studentId: string): Promise<StudentPointsRow> {
  const r = await db.prepare('SELECT * FROM student_points WHERE studentId = ?').bind(studentId).first()
  if (r) {
    return { studentId, points: Number(r.points), level: String(r.level), updatedAt: Number(r.updatedAt) }
  }
  return { studentId, points: 0, level: '萌新营员', updatedAt: 0 }
}

export async function addPointEvent(db: D1Binding, studentId: string, event: string, delta: number, refId?: string): Promise<{ points: number; level: string; delta: number }> {
  // 幂等性检查：避免重复触发（如 first_login 不重复加分）
  if (refId) {
    const dup = await db.prepare('SELECT id FROM point_events WHERE refId = ? AND event = ?').bind(refId, event).first()
    if (dup) {
      const cur = await getStudentPoints(db, studentId)
      return { ...cur, delta: 0 }
    }
  }
  const now = Date.now()
  const id = `pe-${now}-${Math.random().toString(36).slice(2, 8)}`
  await db.prepare(
    'INSERT INTO point_events (id, studentId, event, delta, refId, createdAt) VALUES (?,?,?,?,?,?)'
  ).bind(id, studentId, event, delta, refId || null, now).run()
  // 累加积分
  const cur = await getStudentPoints(db, studentId)
  const newPoints = cur.points + delta
  const newLevel = levelOfPoints(newPoints)
  await db.prepare(
    'INSERT OR REPLACE INTO student_points (studentId, points, level, updatedAt) VALUES (?,?,?,?)'
  ).bind(studentId, newPoints, newLevel, now).run()
  return { points: newPoints, level: newLevel, delta }
}

export async function listPointEvents(db: D1Binding, studentId: string, limit = 20): Promise<PointEventRow[]> {
  const { results } = await db.prepare(
    'SELECT * FROM point_events WHERE studentId = ? ORDER BY createdAt DESC LIMIT ?'
  ).bind(studentId, limit).all()
  return (results || []).map((r: any) => ({
    id: r.id,
    studentId: r.studentId,
    event: r.event,
    delta: Number(r.delta),
    refId: r.refId ?? undefined,
    createdAt: Number(r.createdAt),
  }))
}

// ========== AI 调整建议 ==========

export interface AISuggestionRecord {
  id: string
  mentorId: string
  mentorName: string
  kind: 'rating' | 'weight'         // V1.9.32：'rating' = 评分调整 / 'weight' = 权重调整
  currentRating: number
  suggestedRating: number           // kind='rating' 用；kind='weight' 存 0
  suggestedDelta?: Record<string, number>  // kind='weight' 用：9 维 weight 增量
  rationale: string
  confidence: 'high' | 'medium' | 'low'
  status: 'pending' | 'approved' | 'rejected'
  reviewerNote?: string
  reviewedBy?: string
  reviewedAt?: number
  createdAt: number
}

export async function insertAISuggestion(db: D1Binding, s: Omit<AISuggestionRecord, 'id'>): Promise<string> {
  const id = `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  await db.prepare(
    'INSERT INTO ai_adjustment_suggestions (id, mentorId, mentorName, kind, currentRating, suggestedRating, suggestedDelta, rationale, confidence, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    id, s.mentorId, s.mentorName, s.kind || 'rating',
    s.currentRating, s.suggestedRating,
    s.suggestedDelta ? JSON.stringify(s.suggestedDelta) : null,
    s.rationale, s.confidence, s.status, s.createdAt,
  ).run()
  return id
}

export async function listAISuggestions(
  db: D1Binding,
  status?: 'pending' | 'approved' | 'rejected',
  kind?: 'rating' | 'weight',
): Promise<AISuggestionRecord[]> {
  let sql = 'SELECT * FROM ai_adjustment_suggestions WHERE 1=1'
  const args: any[] = []
  if (status) { sql += ' AND status = ?'; args.push(status) }
  if (kind) { sql += ' AND kind = ?'; args.push(kind) }
  sql += ' ORDER BY createdAt DESC LIMIT 200'
  const r = await db.prepare(sql).bind(...args).all()
  return (r.results || []).map(rowToAISuggestion)
}

export async function updateAISuggestionReview(
  db: D1Binding,
  id: string,
  status: 'approved' | 'rejected',
  reviewer: string,
  note?: string,
): Promise<AISuggestionRecord | null> {
  await db.prepare(
    'UPDATE ai_adjustment_suggestions SET status = ?, reviewerNote = ?, reviewedBy = ?, reviewedAt = ? WHERE id = ?',
  ).bind(status, note ?? null, reviewer, Date.now(), id).run()
  const r = await db.prepare('SELECT * FROM ai_adjustment_suggestions WHERE id = ?').bind(id).first()
  return r ? rowToAISuggestion(r) : null
}

function rowToAISuggestion(r: any): AISuggestionRecord {
  let suggestedDelta: Record<string, number> | undefined
  if (r.suggestedDelta) {
    try { suggestedDelta = JSON.parse(r.suggestedDelta) } catch { /* 忽略 */ }
  }
  return {
    id: r.id,
    mentorId: r.mentorId,
    mentorName: r.mentorName,
    kind: r.kind || 'rating',
    currentRating: Number(r.currentRating),
    suggestedRating: Number(r.suggestedRating),
    suggestedDelta,
    rationale: r.rationale,
    confidence: r.confidence,
    status: r.status,
    reviewerNote: r.reviewerNote ?? undefined,
    reviewedBy: r.reviewedBy ?? undefined,
    reviewedAt: r.reviewedAt != null ? Number(r.reviewedAt) : undefined,
    createdAt: Number(r.createdAt),
  }
}

// ========== v3 性格标签库 ==========

export interface PersonalityTag {
  tag_id: string
  tag_name: string
  category: string
}

/** 预置性格标签种子（20 个，覆盖常见性格/能力维度） */
const SEED_PERSONALITY_TAGS: PersonalityTag[] = [
  { tag_id: 'introvert', tag_name: '内向', category: '性格' },
  { tag_id: 'extrovert', tag_name: '外向', category: '性格' },
  { tag_id: 'calm', tag_name: '沉稳', category: '性格' },
  { tag_id: 'lively', tag_name: '活泼', category: '性格' },
  { tag_id: 'creative', tag_name: '创新思维', category: '能力' },
  { tag_id: 'hands_on', tag_name: '动手能力强', category: '能力' },
  { tag_id: 'logical', tag_name: '逻辑思维', category: '能力' },
  { tag_id: 'artistic', tag_name: '艺术感知', category: '能力' },
  { tag_id: 'leadership', tag_name: '领导力', category: '能力' },
  { tag_id: 'teamwork', tag_name: '团队协作', category: '能力' },
  { tag_id: 'independent', tag_name: '独立思考', category: '能力' },
  { tag_id: 'communicative', tag_name: '善于沟通', category: '性格' },
  { tag_id: 'empathetic', tag_name: '有同理心', category: '性格' },
  { tag_id: 'detail_oriented', tag_name: '细心', category: '能力' },
  { tag_id: 'resilient', tag_name: '坚韧', category: '性格' },
  { tag_id: 'curious', tag_name: '好奇心强', category: '性格' },
  { tag_id: 'self_disciplined', tag_name: '自律', category: '性格' },
  { tag_id: 'optimistic', tag_name: '乐观', category: '性格' },
  { tag_id: 'analytical', tag_name: '分析能力强', category: '能力' },
  { tag_id: 'helpful', tag_name: '乐于助人', category: '性格' },
]

export async function seedPersonalityTags(db: D1Binding): Promise<void> {
  const r = await db.prepare('SELECT COUNT(*) as cnt FROM personality_tags').first()
  if (r && Number((r as any).cnt) > 0) return
  for (const t of SEED_PERSONALITY_TAGS) {
    await db.prepare(
      'INSERT OR IGNORE INTO personality_tags (tag_id, tag_name, category) VALUES (?, ?, ?)',
    ).bind(t.tag_id, t.tag_name, t.category).run()
  }
}

export async function listPersonalityTags(db: D1Binding): Promise<PersonalityTag[]> {
  const r = await db.prepare('SELECT * FROM personality_tags ORDER BY category, tag_name').all()
  return (r.results || []).map((row: any) => ({
    tag_id: row.tag_id,
    tag_name: row.tag_name,
    category: row.category,
  }))
}

/** AI 发现新标签时自动入库（幂等），tag_id 用拼音首字母 */
export async function insertPersonalityTag(
  db: D1Binding, tag_name: string, category = '性格',
): Promise<PersonalityTag | null> {
  if (!tag_name || tag_name.length < 2 || tag_name.length > 10) return null
  // 生成简单的 tag_id：拼音首字母 + 时间戳
  const tag_id = 'ai_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4)
  try {
    await db.prepare(
      'INSERT OR IGNORE INTO personality_tags (tag_id, tag_name, category) VALUES (?, ?, ?)',
    ).bind(tag_id, tag_name, category).run()
    return { tag_id, tag_name, category }
  } catch {
    return null
  }
}

// ========== v3 活动管理 ==========

export interface EventRecord {
  event_id: string
  title: string
  description: string
  event_date: string
  event_time: string
  location: string
  // V1.9.40：4 个状态 + 2 个新字段
  status: 'pending' | 'approved' | 'rejected' | 'completed'
  created_by: string
  created_at: number
  updated_at: number
  selectedMentorId?: string      // approved 时选定（或修改后）的 mentor
  approvedAt?: number
  approvedBy?: string
  rejectedReason?: string        // rejected 时填
  studentIds?: string[]          // 活动绑定的学生组（已固化，创建后不变）
}

export interface EventPair {
  pair_id: string
  event_id: string
  student_id: string
  student_name: string
  mentor_id: string
  mentor_name: string
  score: number
  reasons: string  // JSON
  mentor_status: string
  student_status: string
  created_at: number
}

function genId(prefix: string): string {
  return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

export async function listEvents(db: D1Binding, status?: string): Promise<EventRecord[]> {
  let sql = 'SELECT * FROM events'
  const args: any[] = []
  if (status) { sql += ' WHERE status = ?'; args.push(status) }
  sql += ' ORDER BY created_at DESC'
  const r = await db.prepare(sql).bind(...args).all()
  return (r.results || []).map((row: any) => parseEventRow(row))
}

export async function getEventById(db: D1Binding, id: string): Promise<EventRecord | null> {
  const r = await db.prepare('SELECT * FROM events WHERE event_id = ?').bind(id).first()
  if (!r) return null
  return parseEventRow(r)
}

// V1.9.40：行 → EventRecord 标准化（兼容老 status: draft/matching/active/completed → 新值）
export function parseEventRow(row: any): EventRecord {
  const oldToNew: Record<string, string> = {
    draft: 'pending', matching: 'pending', active: 'approved', completed: 'completed',
  }
  const rawStatus = String(row.status || 'pending')
  const status = (oldToNew[rawStatus] || rawStatus) as EventRecord['status']
  let studentIds: string[] | undefined
  if (row.studentIds) {
    try { studentIds = JSON.parse(row.studentIds) } catch { studentIds = undefined }
  }
  return {
    event_id: row.event_id, title: row.title, description: row.description ?? '',
    event_date: row.event_date ?? '', event_time: row.event_time ?? '', location: row.location ?? '',
    status, created_by: row.created_by ?? '',
    created_at: Number(row.created_at), updated_at: Number(row.updated_at ?? 0),
    selectedMentorId: row.selectedMentorId ?? undefined,
    approvedAt: row.approvedAt != null ? Number(row.approvedAt) : undefined,
    approvedBy: row.approvedBy ?? undefined,
    rejectedReason: row.rejectedReason ?? undefined,
    studentIds,
  }
}

export async function createEvent(db: D1Binding, e: Omit<EventRecord, 'event_id' | 'created_at' | 'updated_at'>): Promise<EventRecord> {
  const now = Date.now()
  const event_id = genId('evt')
  await db.prepare(
    'INSERT INTO events (event_id, title, description, event_date, event_time, location, status, created_by, created_at, selectedMentorId, approvedAt, approvedBy, rejectedReason, studentIds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    event_id, e.title, e.description, e.event_date, e.event_time, e.location, e.status, e.created_by, now,
    e.selectedMentorId ?? null, e.approvedAt ?? null, e.approvedBy ?? null, e.rejectedReason ?? null,
    e.studentIds ? JSON.stringify(e.studentIds) : null,
  ).run()
  return { event_id, ...e, created_at: now, updated_at: 0 }
}

// V1.9.40：4 个状态机 helper
export async function updateEventStatus(
  db: D1Binding, id: string, status: 'pending' | 'approved' | 'rejected' | 'completed',
  extras: Partial<EventRecord> = {},
): Promise<EventRecord | null> {
  const now = Date.now()
  await db.prepare(
    'UPDATE events SET status = ?, updated_at = ?, selectedMentorId = ?, approvedAt = ?, approvedBy = ?, rejectedReason = ? WHERE event_id = ?',
  ).bind(
    status, now,
    extras.selectedMentorId ?? null,
    extras.approvedAt ?? null,
    extras.approvedBy ?? null,
    extras.rejectedReason ?? null,
    id,
  ).run()
  return await getEventById(db, id)
}

export async function updateEvent(db: D1Binding, id: string, patch: Partial<EventRecord>): Promise<EventRecord | null> {
  const now = Date.now()
  const sets: string[] = []
  const vals: any[] = []
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined && k !== 'event_id' && k !== 'created_at') {
      // V1.9.40：studentIds 数组需要 JSON 序列化
      const value = (k === 'studentIds' && Array.isArray(v)) ? JSON.stringify(v) : v
      sets.push(`${k} = ?`); vals.push(value)
    }
  }
  if (!sets.length) return getEventById(db, id)
  sets.push('updated_at = ?'); vals.push(now)
  vals.push(id)
  await db.prepare(`UPDATE events SET ${sets.join(', ')} WHERE event_id = ?`).bind(...vals).run()
  return getEventById(db, id)
}

export async function listEventPairs(db: D1Binding, eventId: string): Promise<EventPair[]> {
  const r = await db.prepare('SELECT * FROM event_pairs WHERE event_id = ? ORDER BY score DESC').bind(eventId).all()
  return (r.results || []).map((row: any) => ({
    pair_id: row.pair_id, event_id: row.event_id, student_id: row.student_id,
    student_name: row.student_name, mentor_id: row.mentor_id, mentor_name: row.mentor_name,
    score: Number(row.score ?? 0), reasons: row.reasons ?? '[]',
    mentor_status: row.mentor_status, student_status: row.student_status,
    created_at: Number(row.created_at),
  }))
}

export async function insertEventPair(db: D1Binding, p: Omit<EventPair, 'pair_id' | 'created_at'>): Promise<EventPair> {
  const now = Date.now()
  const pair_id = genId('pair')
  await db.prepare(
    'INSERT INTO event_pairs (pair_id, event_id, student_id, student_name, mentor_id, mentor_name, score, reasons, mentor_status, student_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(pair_id, p.event_id, p.student_id, p.student_name, p.mentor_id, p.mentor_name, p.score, p.reasons, p.mentor_status, p.student_status, now).run()
  return { pair_id, ...p, created_at: now }
}

export async function updateEventPairStatus(
  db: D1Binding, pairId: string,
  field: 'mentor_status' | 'student_status', value: string,
): Promise<EventPair | null> {
  await db.prepare(`UPDATE event_pairs SET ${field} = ? WHERE pair_id = ?`).bind(value, pairId).run()
  const r = await db.prepare('SELECT * FROM event_pairs WHERE pair_id = ?').bind(pairId).first()
  if (!r) return null
  return {
    pair_id: r.pair_id, event_id: r.event_id, student_id: r.student_id,
    student_name: r.student_name, mentor_id: r.mentor_id, mentor_name: r.mentor_name,
    score: Number(r.score ?? 0), reasons: r.reasons ?? '[]',
    mentor_status: r.mentor_status, student_status: r.student_status,
    created_at: Number(r.created_at),
  }
}

// ========== V1.9.26 通知 Agent：lark_notifications 触发记录 ==========

export interface LarkNotification {
  id: string
  scenario: string
  refType: string
  refId: string
  recipientId: string | null
  recipientRole: string | null
  payload: string | null
  status: 'sent' | 'failed' | 'replied' | 'expired'
  sentAt: number
  repliedAt: number | null
  expiresAt: number | null
  errorMsg: string | null
}

export async function insertLarkNotification(
  db: D1Binding,
  n: Omit<LarkNotification, 'id' | 'repliedAt' | 'errorMsg'> & { errorMsg?: string | null }
): Promise<string> {
  const id = genId('lark')
  await db.prepare(
    `INSERT INTO lark_notifications (id, scenario, refType, refId, recipientId, recipientRole, payload, status, sentAt, expiresAt, errorMsg)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id, n.scenario, n.refType, n.refId, n.recipientId, n.recipientRole, n.payload,
    n.status, n.sentAt, n.expiresAt, n.errorMsg ?? null,
  ).run()
  return id
}

export async function listLarkNotificationsByRef(
  db: D1Binding,
  refType: string,
  refId: string,
): Promise<LarkNotification[]> {
  const { results } = await db.prepare(
    'SELECT * FROM lark_notifications WHERE refType = ? AND refId = ? ORDER BY sentAt DESC',
  ).bind(refType, refId).all()
  return (results || []).map((r: any) => ({
    id: r.id, scenario: r.scenario, refType: r.refType, refId: r.refId,
    recipientId: r.recipientId, recipientRole: r.recipientRole,
    payload: r.payload, status: r.status,
    sentAt: Number(r.sentAt), repliedAt: r.repliedAt ? Number(r.repliedAt) : null,
    expiresAt: r.expiresAt ? Number(r.expiresAt) : null,
    errorMsg: r.errorMsg,
  }))
}

// ========== P4：Agent 提醒引擎 —— reminder_state ==========

export type ReminderStage = 'first_comm' | 'no_reply' | 'quarterly'
export type ReminderChannel = 'feishu' | 'wechat'
export type ReminderStatus = 'active' | 'done' | 'handoff' | 'expired'

export interface ReminderState {
  id: string
  matchId: string
  studentId: string | null
  mentorId: string | null
  stage: ReminderStage
  scenario: string
  channel: ReminderChannel
  strikeCount: number
  maxStrikes: number
  status: ReminderStatus
  lastSentAt: number | null
  nextSendAt: number | null
  doneAt: number | null
  createdAt: number
  updatedAt: number
}

export async function upsertReminderState(
  db: D1Binding,
  r: Omit<ReminderState, 'id' | 'createdAt' | 'updatedAt' | 'lastSentAt' | 'doneAt'> & {
    id?: string
    lastSentAt?: number | null
    doneAt?: number | null
  },
): Promise<string> {
  const id = r.id || genId('rem')
  const now = Date.now()
  if (r.id) {
    const existing = await getReminderState(db, r.id)
    if (existing) {
      await db.prepare(`
        UPDATE reminder_state SET stage=?, scenario=?, channel=?, strikeCount=?, maxStrikes=?,
          status=?, lastSentAt=?, nextSendAt=?, doneAt=?, updatedAt=? WHERE id=?
      `).bind(
        r.stage, r.scenario, r.channel, r.strikeCount, r.maxStrikes,
        r.status, r.lastSentAt ?? null, r.nextSendAt ?? null, r.doneAt ?? null, now, id,
      ).run()
      return id
    }
  }
  await db.prepare(`
    INSERT INTO reminder_state (id, matchId, studentId, mentorId, stage, scenario, channel,
      strikeCount, maxStrikes, status, lastSentAt, nextSendAt, doneAt, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, r.matchId, r.studentId ?? null, r.mentorId ?? null, r.stage, r.scenario,
    r.channel, r.strikeCount, r.maxStrikes, r.status, r.lastSentAt ?? null,
    r.nextSendAt ?? null, r.doneAt ?? null, now, now,
  ).run()
  return id
}

export async function getReminderState(db: D1Binding, id: string): Promise<ReminderState | null> {
  const r = await db.prepare('SELECT * FROM reminder_state WHERE id = ?').bind(id).first()
  return r ? rowToReminder(r) : null
}

export async function getActiveReminder(
  db: D1Binding, matchId: string, stage: ReminderStage,
): Promise<ReminderState | null> {
  const r = await db.prepare(
    "SELECT * FROM reminder_state WHERE matchId = ? AND stage = ? AND status = 'active' ORDER BY updatedAt DESC LIMIT 1",
  ).bind(matchId, stage).first()
  return r ? rowToReminder(r) : null
}

export async function listReminderStates(
  db: D1Binding,
  opts: { status?: ReminderStatus; stage?: ReminderStage; limit?: number } = {},
): Promise<ReminderState[]> {
  let sql = 'SELECT * FROM reminder_state WHERE 1=1'
  const args: any[] = []
  if (opts.status) { sql += ' AND status = ?'; args.push(opts.status) }
  if (opts.stage) { sql += ' AND stage = ?'; args.push(opts.stage) }
  sql += ' ORDER BY updatedAt DESC'
  if (opts.limit) { sql += ' LIMIT ?'; args.push(opts.limit) }
  const { results } = await db.prepare(sql).bind(...args).all()
  return (results || []).map(rowToReminder)
}

export async function listDueReminders(db: D1Binding, now: number): Promise<ReminderState[]> {
  const { results } = await db.prepare(
    "SELECT * FROM reminder_state WHERE status = 'active' AND nextSendAt <= ? ORDER BY nextSendAt ASC",
  ).bind(now).all()
  return (results || []).map(rowToReminder)
}

export async function bumpReminderStrike(
  db: D1Binding,
  id: string,
  patch: Partial<Pick<ReminderState, 'strikeCount' | 'channel' | 'status' | 'lastSentAt' | 'nextSendAt'>>,
): Promise<void> {
  const sets: string[] = []
  const args: any[] = []
  if (patch.strikeCount !== undefined) { sets.push('strikeCount = ?'); args.push(patch.strikeCount) }
  if (patch.channel !== undefined) { sets.push('channel = ?'); args.push(patch.channel) }
  if (patch.status !== undefined) { sets.push('status = ?'); args.push(patch.status) }
  if (patch.lastSentAt !== undefined) { sets.push('lastSentAt = ?'); args.push(patch.lastSentAt) }
  if (patch.nextSendAt !== undefined) { sets.push('nextSendAt = ?'); args.push(patch.nextSendAt) }
  sets.push('updatedAt = ?'); args.push(Date.now())
  await db.prepare(`UPDATE reminder_state SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run()
}

export async function markReminderDone(db: D1Binding, id: string): Promise<void> {
  await db.prepare(
    "UPDATE reminder_state SET status = 'done', doneAt = ?, updatedAt = ? WHERE id = ?",
  ).bind(Date.now(), Date.now(), id).run()
}

function rowToReminder(r: any): ReminderState {
  return {
    id: r.id,
    matchId: r.matchId,
    studentId: r.studentId,
    mentorId: r.mentorId,
    stage: r.stage,
    scenario: r.scenario,
    channel: r.channel,
    strikeCount: Number(r.strikeCount),
    maxStrikes: Number(r.maxStrikes),
    status: r.status,
    lastSentAt: r.lastSentAt ? Number(r.lastSentAt) : null,
    nextSendAt: r.nextSendAt ? Number(r.nextSendAt) : null,
    doneAt: r.doneAt ? Number(r.doneAt) : null,
    createdAt: Number(r.createdAt),
    updatedAt: Number(r.updatedAt),
  }
}

// ========== P4 增强（Alpha 1.9.1）：导师飞书未响应逐次留痕 ==========

export interface MentorNonresponseLog {
  id: string
  mentorId: string | null
  matchId: string | null
  studentId: string | null
  stage: ReminderStage
  strikeIndex: number
  reminderId: string | null
  detectedAt: number
  createdAt: number
}

export async function insertMentorNonresponse(
  db: D1Binding,
  r: Omit<MentorNonresponseLog, 'id' | 'createdAt'>,
): Promise<string> {
  const id = genId('nr')
  const now = Date.now()
  await db.prepare(`
    INSERT INTO mentor_nonresponse_log
      (id, mentorId, matchId, studentId, stage, strikeIndex, reminderId, detectedAt, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, r.mentorId ?? null, r.matchId ?? null, r.studentId ?? null,
    r.stage, r.strikeIndex, r.reminderId ?? null, r.detectedAt, now,
  ).run()
  return id
}

/** 统计某导师累计未响应次数（跨所有匹配/阶段） */
export async function countMentorNonresponses(db: D1Binding, mentorId: string): Promise<number> {
  const r = await db.prepare(
    'SELECT COUNT(*) AS c FROM mentor_nonresponse_log WHERE mentorId = ?',
  ).bind(mentorId).first()
  return Number((r as any)?.c || 0)
}

export async function listMentorNonresponses(
  db: D1Binding,
  opts: { mentorId?: string; matchId?: string; limit?: number } = {},
): Promise<MentorNonresponseLog[]> {
  let sql = 'SELECT * FROM mentor_nonresponse_log WHERE 1=1'
  const args: any[] = []
  if (opts.mentorId) { sql += ' AND mentorId = ?'; args.push(opts.mentorId) }
  if (opts.matchId) { sql += ' AND matchId = ?'; args.push(opts.matchId) }
  sql += ' ORDER BY detectedAt DESC'
  if (opts.limit) { sql += ' LIMIT ?'; args.push(opts.limit) }
  const { results } = await db.prepare(sql).bind(...args).all()
  return (results || []).map((x: any) => ({
    id: x.id, mentorId: x.mentorId, matchId: x.matchId, studentId: x.studentId,
    stage: x.stage, strikeIndex: Number(x.strikeIndex), reminderId: x.reminderId,
    detectedAt: Number(x.detectedAt), createdAt: Number(x.createdAt),
  }))
}

/** 聚合所有导师的未响应次数，便于后台一览：返回 [{ mentorId, count }] */
export async function summarizeMentorNonresponses(db: D1Binding): Promise<{ mentorId: string; count: number }[]> {
  const { results } = await db.prepare(
    'SELECT mentorId, COUNT(*) AS count FROM mentor_nonresponse_log GROUP BY mentorId ORDER BY count DESC',
  ).all()
  return (results || []).map((x: any) => ({ mentorId: x.mentorId, count: Number(x.count) }))
}

// ========== V1.9.28 站内通知中心（学生/导师/管理员通用）==========

export interface Notification {
  id: string
  userId: string
  userRole: 'student' | 'mentor' | 'admin'
  type: string
  title: string
  body: string
  relatedUrl: string | null
  refType: string | null
  refId: string | null
  isRead: boolean
  createdAt: number
  readAt: number | null
}

export async function insertNotification(
  db: D1Binding,
  n: Omit<Notification, 'id' | 'isRead' | 'readAt'>,
): Promise<string> {
  const id = genId('notif')
  await db.prepare(
    `INSERT INTO notifications (id, userId, userRole, type, title, body, relatedUrl, refType, refId, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id, n.userId, n.userRole, n.type, n.title, n.body,
    n.relatedUrl || null, n.refType || null, n.refId || null, n.createdAt,
  ).run()
  return id
}

export async function listNotifications(
  db: D1Binding,
  userId: string,
  options: { onlyUnread?: boolean; limit?: number } = {},
): Promise<Notification[]> {
  const limit = options.limit ?? 50
  const sql = options.onlyUnread
    ? 'SELECT * FROM notifications WHERE userId = ? AND isRead = 0 ORDER BY createdAt DESC LIMIT ?'
    : 'SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT ?'
  const { results } = await db.prepare(sql).bind(userId, limit).all()
  return (results || []).map((r: any) => ({
    id: r.id, userId: r.userId, userRole: r.userRole,
    type: r.type, title: r.title, body: r.body,
    relatedUrl: r.relatedUrl, refType: r.refType, refId: r.refId,
    isRead: Number(r.isRead) === 1,
    createdAt: Number(r.createdAt),
    readAt: r.readAt ? Number(r.readAt) : null,
  }))
}

export async function markNotificationRead(
  db: D1Binding,
  id: string,
  userId: string,
): Promise<boolean> {
  const r = await db.prepare(
    'UPDATE notifications SET isRead = 1, readAt = ? WHERE id = ? AND userId = ?',
  ).bind(Date.now(), id, userId).run()
  return (r as any)?.meta?.changes > 0
}

// ========== V1.9.45 投诉表 helpers ==========

export interface ComplaintRecord {
  id: string
  complainantId: string
  complainantRole: 'student' | 'mentor'
  targetId: string
  targetRole: 'student' | 'mentor'
  reason: string
  reasonType: 'other' | 'illegal' | 'absence' | 'attitude'  // V2/Alpha1.6.3：举报原因分类
  severity: 'pending' | 'low' | 'medium' | 'high' | 'critical'
  aiSuggestion?: string
  status: 'pending' | 'banned' | 'dismissed'
  resolvedBy?: string
  resolvedAt?: number
  resolutionNote?: string
  createdAt: number
}

export const COMPLAINT_REASON_TYPES = ['other', 'illegal', 'absence', 'attitude'] as const
export type ComplaintReasonType = typeof COMPLAINT_REASON_TYPES[number]

export async function insertComplaint(db: D1Binding, c: Omit<ComplaintRecord, 'id'>): Promise<string> {
  const id = `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const reasonType = COMPLAINT_REASON_TYPES.includes(c.reasonType as any) ? c.reasonType : 'other'
  await db.prepare(
    'INSERT INTO complaints (id, complainantId, complainantRole, targetId, targetRole, reason, reasonType, severity, aiSuggestion, status, resolvedBy, resolvedAt, resolutionNote, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    id, c.complainantId, c.complainantRole, c.targetId, c.targetRole, c.reason,
    reasonType,
    c.severity, c.aiSuggestion ?? null, c.status, c.resolvedBy ?? null, c.resolvedAt ?? null, c.resolutionNote ?? null,
    c.createdAt,
  ).run()
  // V2/Alpha1.6.3：举报导师 → 自动重算该导师风险（核心"自动检测"逻辑）
  if (c.targetRole === 'mentor') {
    try { await recomputeMentorRisk(db, c.targetId) } catch { /* 风险重算失败不影响主流程 */ }
  }
  return id
}

// V2/Alpha1.6.3：导师风险评估
// 评分：riskScore = 10×违法 + 5×缺课 + 3×态度 + 1×其他
// 等级：任一条"违法犯罪" → 直接严重(critical)；否则 低0 / 中1-9 / 高10-19 / 严重≥20
const RISK_WEIGHTS: Record<ComplaintReasonType, number> = {
  illegal: 10,
  absence: 5,
  attitude: 3,
  other: 1,
}

export interface MentorRiskRow {
  id: string
  name: string
  avatar: string
  city: string
  complaintOther: number
  complaintIllegal: number
  complaintAbsence: number
  complaintAttitude: number
  riskScore: number
  riskLevel: 'low' | 'medium' | 'high' | 'critical'
  riskUpdatedAt: number
}

function computeRiskLevel(score: number, illegalCount: number): 'low' | 'medium' | 'high' | 'critical' {
  // 任一条违法犯罪直接判严重
  if (illegalCount > 0) return 'critical'
  if (score <= 0) return 'low'
  if (score <= 9) return 'medium'
  if (score <= 19) return 'high'
  return 'critical'
}

export async function recomputeMentorRisk(db: D1Binding, mentorId: string): Promise<void> {
  const { results } = await db.prepare(
    `SELECT reasonType, COUNT(*) AS n FROM complaints
     WHERE targetId = ? AND targetRole = 'mentor' AND status != 'dismissed'
     GROUP BY reasonType`,
  ).bind(mentorId).all()
  const counts: Record<string, number> = { other: 0, illegal: 0, absence: 0, attitude: 0 }
  for (const r of (results || []) as any[]) {
    const t = r.reasonType as string
    if (t && counts[t] !== undefined) counts[t] = Number(r.n)
  }
  const score = RISK_WEIGHTS.illegal * counts.illegal
    + RISK_WEIGHTS.absence * counts.absence
    + RISK_WEIGHTS.attitude * counts.attitude
    + RISK_WEIGHTS.other * counts.other
  const level = computeRiskLevel(score, counts.illegal)
  await db.prepare(
    `UPDATE accounts SET complaintOther=?, complaintIllegal=?, complaintAbsence=?, complaintAttitude=?, riskScore=?, riskLevel=?, riskUpdatedAt=? WHERE id=?`,
  ).bind(
    counts.other, counts.illegal, counts.absence, counts.attitude,
    score, level, Date.now(), mentorId,
  ).run()
}

// 全量重算所有导师风险（后台"重新计算"按钮 / 数据回填用）
export async function recomputeAllMentorRisk(db: D1Binding): Promise<number> {
  const { results } = await db.prepare("SELECT id FROM accounts WHERE type = 'mentor'").all()
  const mentors = (results || []) as any[]
  for (const m of mentors) {
    try { await recomputeMentorRisk(db, m.id) } catch { /* 跳过单个失败 */ }
  }
  return mentors.length
}

export async function getMentorRiskList(db: D1Binding): Promise<MentorRiskRow[]> {
  const { results } = await db.prepare(
    `SELECT id, name, avatar, city, complaintOther, complaintIllegal, complaintAbsence, complaintAttitude, riskScore, riskLevel, riskUpdatedAt
     FROM accounts WHERE type = 'mentor' ORDER BY riskScore DESC, name ASC`,
  ).all()
  return (results || []).map((r: any) => ({
    id: r.id,
    name: r.name,
    avatar: r.avatar,
    city: r.city || '',
    complaintOther: Number(r.complaintOther ?? 0),
    complaintIllegal: Number(r.complaintIllegal ?? 0),
    complaintAbsence: Number(r.complaintAbsence ?? 0),
    complaintAttitude: Number(r.complaintAttitude ?? 0),
    riskScore: Number(r.riskScore ?? 0),
    riskLevel: (r.riskLevel as any) || 'low',
    riskUpdatedAt: Number(r.riskUpdatedAt ?? 0),
  }))
}

export async function listComplaints(
  db: D1Binding,
  filters: { status?: string; severity?: string; targetId?: string } = {},
  limit = 200,
): Promise<ComplaintRecord[]> {
  let sql = 'SELECT * FROM complaints WHERE 1=1'
  const args: any[] = []
  if (filters.status) { sql += ' AND status = ?'; args.push(filters.status) }
  if (filters.severity) { sql += ' AND severity = ?'; args.push(filters.severity) }
  if (filters.targetId) { sql += ' AND targetId = ?'; args.push(filters.targetId) }
  sql += ' ORDER BY createdAt DESC LIMIT ?'
  args.push(limit)
  const r = await db.prepare(sql).bind(...args).all()
  return (r.results || []) as any
}

export async function countComplaintsByTarget(db: D1Binding, targetId: string, severities: string[]): Promise<number> {
  const placeholders = severities.map(() => '?').join(',')
  const r = await db.prepare(
    `SELECT COUNT(*) AS n FROM complaints WHERE targetId = ? AND severity IN (${placeholders}) AND status != 'dismissed'`,
  ).bind(targetId, ...severities).first()
  return Number((r as any)?.n ?? 0)
}

export async function updateComplaint(
  db: D1Binding,
  id: string,
  patch: { severity?: string; aiSuggestion?: string; status?: string; resolvedBy?: string; resolvedAt?: number; resolutionNote?: string },
): Promise<ComplaintRecord | null> {
  const sets: string[] = []
  const vals: any[] = []
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) { sets.push(`${k} = ?`); vals.push(v) }
  }
  if (!sets.length) return null
  vals.push(id)
  await db.prepare(`UPDATE complaints SET ${sets.join(', ')} WHERE id = ?`).bind(...vals).run()
  const r = await db.prepare('SELECT * FROM complaints WHERE id = ?').bind(id).first()
  // V2/Alpha1.6.3：状态变更（封号/驳回）后重算被投诉导师的风险
  if (r && (r as any).targetRole === 'mentor') {
    try { await recomputeMentorRisk(db, (r as any).targetId) } catch { /* ignore */ }
  }
  return r ? (r as any) : null
}

// ========== V1.9.36 数据留痕 log 表 helpers ==========

export interface StudentsLogRecord {
  id?: number
  studentId: string
  grade?: string
  region?: string
  gender?: string
  interests?: string
  needType?: string
  personality?: string
  preferredSameGender?: string
  preferredSameRegion?: string
  urgency?: number
  status?: string
  eventType: 'created' | 'updated' | 'feedback'
  rating?: number
  feedbackComment?: string
  createdAt: number
}

export async function insertStudentsLog(db: D1Binding, s: StudentsLogRecord): Promise<number> {
  const r = await db.prepare(`
    INSERT INTO students_log (studentId, grade, region, gender, interests, needType, personality, preferredSameGender, preferredSameRegion, urgency, status, eventType, rating, feedbackComment, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    s.studentId, s.grade ?? null, s.region ?? null, s.gender ?? null,
    s.interests ?? null, s.needType ?? null, s.personality ?? null,
    s.preferredSameGender ?? null, s.preferredSameRegion ?? null,
    s.urgency ?? null, s.status ?? null, s.eventType,
    s.rating ?? null, s.feedbackComment ?? null, s.createdAt,
  ).run()
  return Number((r as any)?.meta?.last_row_id ?? 0)
}

export async function listStudentsLog(db: D1Binding, limit = 10000): Promise<StudentsLogRecord[]> {
  const { results } = await db.prepare(
    'SELECT * FROM students_log ORDER BY createdAt DESC LIMIT ?',
  ).bind(limit).all()
  return (results || []) as any
}

export interface MentorsLogRecord {
  id?: number
  mentorId: string
  gender?: string
  city?: string
  industry?: string
  specialty?: string
  preferredRegion?: string
  preferredStudentGender?: string
  monthlyAvailableHours?: number
  maxCapacity?: number
  teachingTopics?: string
  serviceTypes?: string
  tags?: string
  currentStudentCount?: number
  usedHours?: number
  totalServiceHours?: number
  totalStudentsServed?: number
  rating?: number
  contributionScore?: number
  starLevel?: string
  qualification?: string
  school?: string
  workYears?: number
  serviceStatus?: string
  mentorLevel?: string
  organization?: string
  annualHoursCap?: number
  eventType: 'created' | 'updated' | 'matched' | 'rating_changed'
  eventDetail?: string
  createdAt: number
}

export async function insertMentorsLog(db: D1Binding, m: MentorsLogRecord): Promise<number> {
  const r = await db.prepare(`
    INSERT INTO mentors_log (mentorId, gender, city, industry, specialty, preferredRegion, preferredStudentGender, monthlyAvailableHours, maxCapacity, teachingTopics, serviceTypes, tags, currentStudentCount, usedHours, totalServiceHours, totalStudentsServed, rating, contributionScore, starLevel, qualification, school, workYears, serviceStatus, mentorLevel, organization, annualHoursCap, eventType, eventDetail, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    m.mentorId, m.gender ?? null, m.city ?? null, m.industry ?? null,
    m.specialty ?? null, m.preferredRegion ?? null, m.preferredStudentGender ?? null,
    m.monthlyAvailableHours ?? null, m.maxCapacity ?? null,
    m.teachingTopics ?? null, m.serviceTypes ?? null, m.tags ?? null,
    m.currentStudentCount ?? null, m.usedHours ?? null,
    m.totalServiceHours ?? null, m.totalStudentsServed ?? null,
    m.rating ?? null, m.contributionScore ?? null, m.starLevel ?? null,
    m.qualification ?? null, m.school ?? null, m.workYears ?? null,
    m.serviceStatus ?? null, m.mentorLevel ?? null, m.organization ?? null,
    m.annualHoursCap ?? null, m.eventType, m.eventDetail ?? null, m.createdAt,
  ).run()
  return Number((r as any)?.meta?.last_row_id ?? 0)
}

export async function listMentorsLog(db: D1Binding, limit = 10000): Promise<MentorsLogRecord[]> {
  const { results } = await db.prepare(
    'SELECT * FROM mentors_log ORDER BY createdAt DESC LIMIT ?',
  ).bind(limit).all()
  return (results || []) as any
}

export interface MatchesLogRecord {
  id?: number
  matchId: string
  studentId: string
  mentorId: string
  totalScore?: number
  dimScores?: string
  rank?: number
  reason?: string
  status?: string
  matchDate?: string
  dimIndustry?: number
  dimNeed?: number
  dimService?: number
  dimRegion?: number
  dimPersonality?: number
  dimPortrait?: number
  eventType: 'created' | 'approved' | 'rejected'
  createdAt: number
}

export async function insertMatchesLog(db: D1Binding, m: MatchesLogRecord): Promise<number> {
  const r = await db.prepare(`
    INSERT INTO matches_log (matchId, studentId, mentorId, totalScore, dimScores, rank, reason, status, matchDate, dimIndustry, dimNeed, dimService, dimRegion, dimPersonality, dimPortrait, eventType, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    m.matchId, m.studentId, m.mentorId,
    m.totalScore ?? null, m.dimScores ?? null, m.rank ?? null,
    m.reason ?? null, m.status ?? null, m.matchDate ?? null,
    m.dimIndustry ?? null, m.dimNeed ?? null, m.dimService ?? null,
    m.dimRegion ?? null, m.dimPersonality ?? null, m.dimPortrait ?? null,
    m.eventType, m.createdAt,
  ).run()
  return Number((r as any)?.meta?.last_row_id ?? 0)
}

export async function listMatchesLog(db: D1Binding, limit = 10000): Promise<MatchesLogRecord[]> {
  const { results } = await db.prepare(
    'SELECT * FROM matches_log ORDER BY createdAt DESC LIMIT ?',
  ).bind(limit).all()
  return (results || []) as any
}

// ========== V2 / Alpha 1.7.0 辅导收获存储台 ==========

export interface TutoringRecord {
  id: string
  matchId: string | null
  studentId: string
  studentName: string
  mentorId: string
  mentorName: string
  recordDate: string
  durationMin: number
  topic: string
  content: string
  harvest: string
  mentorComment: string | null
  mentorCommentedAt: number | null
  createdAt: number
  updatedAt: number
}

export async function insertTutoringRecord(
  db: D1Binding,
  r: Omit<TutoringRecord, 'id' | 'createdAt' | 'updatedAt' | 'mentorComment' | 'mentorCommentedAt'>,
): Promise<TutoringRecord> {
  const id = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const now = Date.now()
  const rec: TutoringRecord = {
    ...r,
    id,
    mentorComment: null,
    mentorCommentedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  await db.prepare(
    `INSERT INTO tutoring_records
      (id, matchId, studentId, studentName, mentorId, mentorName, recordDate, durationMin, topic, content, harvest, mentorComment, mentorCommentedAt, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    rec.id, rec.matchId, rec.studentId, rec.studentName, rec.mentorId, rec.mentorName,
    rec.recordDate, rec.durationMin, rec.topic, rec.content, rec.harvest,
    rec.mentorComment, rec.mentorCommentedAt, rec.createdAt, rec.updatedAt,
  ).run()
  return rec
}

export async function getTutoringRecord(db: D1Binding, id: string): Promise<TutoringRecord | null> {
  const r = await db.prepare('SELECT * FROM tutoring_records WHERE id = ?').bind(id).first()
  return r ? (r as any) : null
}

export async function listTutoringRecordsByStudent(db: D1Binding, studentId: string, limit = 500): Promise<TutoringRecord[]> {
  const { results } = await db.prepare(
    'SELECT * FROM tutoring_records WHERE studentId = ? ORDER BY recordDate DESC, createdAt DESC LIMIT ?',
  ).bind(studentId, limit).all()
  return (results || []) as TutoringRecord[]
}

export async function listTutoringRecordsByMentor(db: D1Binding, mentorId: string, limit = 1000): Promise<TutoringRecord[]> {
  const { results } = await db.prepare(
    'SELECT * FROM tutoring_records WHERE mentorId = ? ORDER BY recordDate DESC, createdAt DESC LIMIT ?',
  ).bind(mentorId, limit).all()
  return (results || []) as TutoringRecord[]
}

export async function listAllTutoringRecords(db: D1Binding, limit = 2000): Promise<TutoringRecord[]> {
  const { results } = await db.prepare(
    'SELECT * FROM tutoring_records ORDER BY recordDate DESC, createdAt DESC LIMIT ?',
  ).bind(limit).all()
  return (results || []) as TutoringRecord[]
}

// 导师累计辅导时长（分钟）= 其名下全部记录时长之和（服务时长自动累计，无需写回 accounts）
export async function sumMentorTutoringMinutes(db: D1Binding, mentorId: string): Promise<number> {
  const r: any = await db.prepare(
    'SELECT COALESCE(SUM(durationMin), 0) AS total FROM tutoring_records WHERE mentorId = ?',
  ).bind(mentorId).first()
  return Number(r?.total ?? 0)
}

export async function commentTutoringRecord(db: D1Binding, id: string, comment: string): Promise<TutoringRecord | null> {
  const now = Date.now()
  await db.prepare(
    'UPDATE tutoring_records SET mentorComment = ?, mentorCommentedAt = ?, updatedAt = ? WHERE id = ?',
  ).bind(comment, now, now, id).run()
  return getTutoringRecord(db, id)
}


// ========== Alpha 1.9.10 / CSV 批量导入：解析批次持久化 ==========
export interface CsvImportBatch {
  id: string
  type: 'student' | 'mentor'
  rows: string          // JSON 字符串：[{ rowIndex, fields, errors, valid }]
  status: 'pending' | 'committed'
  createdAt: number
}

export async function saveCsvImport(db: D1Binding, batch: CsvImportBatch): Promise<void> {
  await db.prepare(
    'INSERT OR REPLACE INTO csv_imports (id, type, rows, status, createdAt) VALUES (?, ?, ?, ?, ?)',
  ).bind(batch.id, batch.type, batch.rows, batch.status, batch.createdAt).run()
}

export async function getCsvImport(db: D1Binding, id: string): Promise<CsvImportBatch | null> {
  const r = await db.prepare('SELECT * FROM csv_imports WHERE id = ?').bind(id).first() as any
  return r ? { id: r.id, type: r.type, rows: r.rows, status: r.status, createdAt: Number(r.createdAt) } : null
}

export async function markCsvImportCommitted(db: D1Binding, id: string): Promise<void> {
  await db.prepare('UPDATE csv_imports SET status = ? WHERE id = ?').bind('committed', id).run()
}
