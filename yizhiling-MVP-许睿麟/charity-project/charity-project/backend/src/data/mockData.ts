// 志愿者导师 AI 管理体系 —— 匹配环节 Demo（v2）
// 原型阶段：内存 Mock 数据 + 明文密码 + 自包含签名 token
// 已知限制：密码明文 / 无真实数据库 / 匹配状态为多隔离内存态
// AI 匹配：Cloudflare Workers AI 基于历史样本动态推导权重（无 AI 时回退默认权重）
// 说明：token 已改为自包含（携带身份+过期+签名），跨 Cloudflare 隔离可用，重启不失效
import {
  extractFeatures,
  scoreWithWeights,
  buildReasons,
  deriveWeightsViaAI,
  DEFAULT_WEIGHTS,
  type Weights,
  type FeatureVector,
  type HistoryRecord,
} from '../match/engine'

// ========== 数据模型 ==========

export interface Account {
  id: string
  phone: string
  password: string // 原型明文
  name: string
  // v2 起 type 包含 'admin'，admin 走白名单管理
  type: 'mentor' | 'student'
  avatar: string
  // 学生
  interests?: string[]
  goal?: string
  preferredSlots?: string[]       // 期望服务时间段（用于时间冲突硬条件）
  requiredQualifications?: string[] // 必需的导师资质（用于资质硬条件）
  // 导师
  domains?: string[]
  tags?: string[]
  rating?: number
  capacity?: number               // 当前可带教剩余名额
  maxCapacity?: number            // 最大带教人数（展示用）
  paused?: boolean                // 是否暂停接单（一票否决：暂停服务）
  serviceTypes?: string[]         // 可提供服务类型（线上沟通/线下活动/公益营授课/电话回访）
  industry?: string               // 导师所属行业（飞书单选值）
  // 公共：所在地（学生=自己所在地；导师=服务地域，"线上" 表示不限地域）
  region?: string
  // 公共：时间档（学生=preferredSlots；导师=availableSlots）
  // 资质（仅导师用：qualifications）
  availableSlots?: string[]
  qualifications?: string[]
  // v2 学生独立账号新增字段
  username?: string         // 登录名（孤儿可选）
  studentId?: string        // 孤儿唯一 ID
  mustChangePassword?: boolean  // 首次登录是否需强制改密
  // 飞书三表对齐新增
  gender?: string                 // male/female/other
  city?: string                   // 导师常住城市
  grade?: string                  // 学生年级
  personality?: string            // 学生/导师性格特征描述（AI 标准化后的文本）
  personalityTags?: string[]      // Alpha 1.9.10：AI 标准化的性格标签数组（用于性格匹配）
  mbti?: string                   // Alpha 1.9.18：MBTI 人格类型（16 种之一）
  needType?: string               // 需求类型（枚举：学业辅导/职业规划/心理支持/升学指导/技能培训/其他）
  preferredMentorGender?: string  // 学生期望导师性别（male/female/any）
  preferredSameRegion?: boolean   // 学生要求同地区
  urgency?: number                // 学生紧迫度 1-5（5=最紧急）
  expectedStudentGender?: string  // 导师期望学员性别（male/female/any）
  monthlyAvailableSlots?: string[] // 导师每月可用档位（周末/工作日/晚间）
  currentStudentCount?: number    // 导师已配学生数
  createdAt: number
  // 2026 暑期营员信息表新增字段（与飞书表对齐）
  school?: string               // 学校
  wechat?: string               // 微信号
  tshirtSize?: string           // 客服尺码（S/M/L/XL）
  note?: string                 // 备注
  // V1.9.36：CSV 留痕新字段
  specialty?: string            // 导师专精领域
  preferredRegion?: string      // 导师期望辅导区域
  teachingTopics?: string       // 导师擅长授课主题
  qualification?: string        // 导师资质类型
  mentorSchool?: string         // 导师毕业院校
  workYears?: number            // 导师工作年限
  organization?: string         // 导师所在机构
  annualHoursCap?: number       // 导师年度时长上限
  studentInterests?: string     // 学生感兴趣方向（CSV 用，区别于导师 interests 数组）
  // V2 / Alpha 1.6.3：导师风险评估（仅后台可见，不向学生展示）
  complaintOther?: number       // "其他"类举报累计次数
  complaintIllegal?: number     // "违法犯罪"类举报累计次数
  complaintAbsence?: number     // "无故旷课"类举报累计次数
  complaintAttitude?: number    // "态度不好"类举报累计次数
  riskScore?: number            // 风险分（10×违法 + 5×缺课 + 3×态度 + 1×其他）
  riskLevel?: 'low' | 'medium' | 'high' | 'critical'  // 低/中/高/严重
  riskUpdatedAt?: number        // 风险最后重算时间
}

export interface AdminAccount {
  username: string
  password: string
}

export interface Match {
  id: string
  studentId: string
  studentName: string
  mentorId: string
  mentorName: string
  score: number
  reasons: string[]
  status: 'pending' | 'approved' | 'rejected' | 'completed'
  createdAt: number
  reviewedAt?: number
  reviewedBy?: string
  rank?: number               // 同学生内的排名（1-based）
  dimensions?: FeatureVector  // 9 维特征分（0..1）
}

// ========== 种子数据 ==========
// ⚠️ 开源版：所有种子账号（students/mentors）已移除。
// 部署后 D1 首次启动时为空表，管理员通过后台白名单手动添加账号。
// 保留 adminAccount（应急兜底登录）。

// 内存缓存：当前 isolate 内从 D1 加载的白名单（解决跨 isolate 数据不一致）
// 规则：
// 1) initIfEmpty 时从 D1 加载全部 accounts 到 cachedAccounts
// 2) add/update/delete 同时写 D1 并更新 cachedAccounts
// 3) 跨 isolate 的写操作会在各自 isolate 的首次请求时重新加载
let cachedAccounts: Account[] | null = null

export async function loadAccountsFromDB(db: any): Promise<Account[]> {
  const { listAccountsByType } = await import('./db')
  cachedAccounts = await listAccountsByType(db)
  return cachedAccounts
}

function ensureAccountsLoaded(): Account[] {
  if (!cachedAccounts) throw new Error('accounts_not_loaded')
  return cachedAccounts
}

export async function initIfEmpty(db: any): Promise<void> {
  await ensureSchema(db)
  const { seedPersonalityTags } = await import('./db')
  await seedPersonalityTags(db)  // v3 性格标签库种子
  // ⚠️ 开源版：自动灌入种子数据（SEED_ACCOUNTS / SYNTHETIC_HISTORY / matches）已移除。
  // 管理员通过后台白名单手动添加学生/导师账号，系统在匹配时自动生成匹配记录。
  // 无论是否灌入种子，都把 D1 最新 accounts 加载到内存缓存
  await loadAccountsFromDB(db)
}

// ========== 查询函数（D1 持久化）==========

export async function findAccountByPhone(db: any, phone: string): Promise<Account | undefined> {
  const all = await loadAccountsFromDB(db)
  return all.find((a) => a.phone === phone)
}

export async function listAccounts(db: any, type?: 'mentor' | 'student'): Promise<Account[]> {
  const all = await loadAccountsFromDB(db)
  if (!type) return all
  return all.filter((a) => a.type === type)
}

export async function getAccount(db: any, id: string): Promise<Account | undefined> {
  // V1.9.38 bug fix：直接用内存缓存，不要每次都 reload DB（N+1 致命问题）
  return ensureAccountsLoaded().find((a) => a.id === id)
}

export async function addAccount(db: any, a: Account): Promise<Account> {
  await insertAccount(db, a)
  const all = ensureAccountsLoaded()
  all.push(a)
  return a
}

export async function updateAccount(db: any, id: string, patch: Partial<Account>): Promise<Account | null> {
  const { updateAccount: dbUpdate } = await import('./db')
  const ok = await dbUpdate(db, id, patch)
  if (!ok) return null
  const all = ensureAccountsLoaded()
  const idx = all.findIndex((a) => a.id === id)
  if (idx !== -1) all[idx] = { ...all[idx], ...patch }
  return all[idx] ?? null
}

export async function deleteAccount(db: any, id: string): Promise<boolean> {
  const { deleteAccount: dbDelete } = await import('./db')
  const ok = await dbDelete(db, id)
  if (!ok) return false
  const all = ensureAccountsLoaded()
  const idx = all.findIndex((a) => a.id === id)
  if (idx !== -1) all.splice(idx, 1)
  return true
}

export const adminAccount: AdminAccount = {
  username: 'admin',
  password: 'admin123', // 应急兜底：强密码不可用（shown=true 等）时用
}

// ========== 历史配对样本（AI 加权闭环的数据源） ==========
// ⚠️ 开源版：合成样本（SYNTHETIC_HISTORY）已移除。
// 真实闭环数据通过 addHistoryRecord 写入 D1，逐步积累训练样本。
// 存储：D1 持久化（跨 Cloudflare 隔离一致，模块重启不丢）。

import {
  ensureSchema,
  getAllHistory,
  getAllMatches,
  getMatchById,
  insertHistory,
  insertMatch,
  insertMatchesBatch,
  clearMatches as dbClearMatches,
  clearHistory as dbClearHistory,
  deleteHistoryById,
  countHistory,
  countMatches,
  countAccounts,
  insertAccount,
} from './db'
// 重新导出 HistoryRecord，让 db.ts 等模块能直接从 mockData 拿类型
export type { HistoryRecord } from '../match/engine'

let historySeq = 0
function makeHistory(r: Omit<HistoryRecord, 'id' | 'createdAt'>): HistoryRecord {
  historySeq += 1
  return { ...r, id: `h-${historySeq}`, createdAt: Date.now() - historySeq * 1000 }
}

// D1-backed 异步 API（路由层使用）
export async function listHistory(db: any): Promise<HistoryRecord[]> {
  return getAllHistory(db)
}

// ========== 敏感字段脱敏（高 ROI #2）==========
// 案主 PRD 明确禁止进入 AI 的字段：家庭原因 / 心理状态 / 联系方式 / 身份证 / 详细住址
// 策略：白名单思路——先用正则识别敏感模式，命中就替换为[已脱敏:类型]
// 此函数在 addHistoryRecord 中调用，保证写入 D1 的数据本身已脱敏
// （无论谁读都安全，比"在 buildPrompt 时才脱敏"更彻底）
const PHONE_RE = /\b1[3-9]\d{9}\b/g
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g
const WECHAT_RE = /(微信|wx|wechat)\s*[:：]?\s*[a-zA-Z0-9_-]{6,}/gi
const ID_CARD_RE = /\b\d{17}[\dXx]\b/g
// 详细住址模式：XX省XX市XX区XX路/街XX号
const ADDRESS_RE = /[\u4e00-\u9fa5]{2,8}省[\u4e00-\u9fa5]{2,8}市[\u4e00-\u9fa5]{2,8}区[\u4e00-\u9fa5]{2,30}/g

export function sanitizeText(text: string): string {
  if (!text) return text
  let s = text
  s = s.replace(ID_CARD_RE, '[已脱敏:身份证]')
  s = s.replace(ADDRESS_RE, '[已脱敏:住址]')
  s = s.replace(PHONE_RE, '[已脱敏:手机号]')
  s = s.replace(EMAIL_RE, '[已脱敏:邮箱]')
  s = s.replace(WECHAT_RE, '[已脱敏:微信号]')
  return s
}

export async function addHistoryRecord(db: any, r: Omit<HistoryRecord, 'id' | 'createdAt'>): Promise<HistoryRecord> {
  // 高 ROI #2：写入前脱敏（白名单机制）
  const rec = makeHistory({
    ...r,
    studentIntent: sanitizeText(r.studentIntent),
    mentorProfile: sanitizeText(r.mentorProfile),
  })
  await insertHistory(db, rec)
  invalidateWeightsCache()
  return rec
}

export async function deleteHistoryRecord(db: any, id: string): Promise<boolean> {
  const ok = await deleteHistoryById(db, id)
  if (ok) invalidateWeightsCache()
  return ok
}

export async function clearHistoryRecords(db: any): Promise<void> {
  await dbClearHistory(db)
  invalidateWeightsCache()
}

export async function resetHistoryRecords(db: any): Promise<HistoryRecord[]> {
  await dbClearHistory(db)
  invalidateWeightsCache()
  return []
}

// Matches（D1-backed）
export async function listMatches(db: any, status?: string): Promise<Match[]> {
  const { getMatchesByStatus } = await import('./db')
  return getMatchesByStatus(db, status)
}

export async function getMatch(db: any, id: string): Promise<Match | null> {
  return getMatchById(db, id)
}

export async function updateMatchReview(db: any, id: string, status: 'approved' | 'rejected', reviewer: string): Promise<Match | null> {
  const { updateMatchStatus } = await import('./db')
  return updateMatchStatus(db, id, status, reviewer)
}

// AI 推导权重的缓存
let cachedWeights: Weights = DEFAULT_WEIGHTS
let cachedRationale = '默认权重（尚未经 AI 推导）'
let weightsCacheKey = ''

function historySignature(history: HistoryRecord[]): string {
  // 高 ROI #1：缓存 key 用「条数 + 最近 N 条 id 的 hash」
  // 解决两个原问题：
  //   - 「条数不变但内容变」（如替换某条样本）→ 原 key 漏算
  //   - 「条数变但很快恢复」（如删了又加回来）→ 原 key 误算
  const N = 5
  const tail = history.slice(-N)
  const ids = tail.map((h) => h.id).join(',')
  // FNV-1a 32-bit hash（轻量、零依赖）
  let h = 0x811c9dc5
  for (let i = 0; i < ids.length; i++) {
    h ^= ids.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return `${history.length}:${(h >>> 0).toString(36)}`
}

// ========== Token 管理（自包含签名，原型） ==========
// 改为「自包含 token」：把身份与过期时间编码进 token 本体并加签名，
// verify 时直接解码校验，不依赖任何内存/外部存储。
// 这样在 Cloudflare 多隔离( isolate )部署下，登录与后续请求即使落到不同隔离也能通过校验，
// 解决「登录成功但取匹配时 401 登录已过期」的问题。
// v2 起学生不再直接登录，故仅保留 admin token；学生白名单由管理员管理。
// 注意：这是原型签名（防篡改，非安全用途），上线前需替换为真实密钥/KV。
// ⚠️ 开源版：JWT 密钥已脱敏为占位符。部署时通过环境变量 TOKEN_SECRET 注入。

let _tokenSecret = 'YOUR_JWT_SECRET_HERE'

export function initTokenSecret(secret?: string): void {
  if (secret) _tokenSecret = secret
}

export function getTokenSecret(): string {
  return _tokenSecret
}

const TOKEN_TTL = 24 * 3600 * 1000

function b64urlEncode(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64urlDecode(b64: string): string {
  b64 = b64.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

// FNV-1a 简单哈希，仅用于原型防篡改
function sign(data: string): string {
  let h = 0x811c9dc5
  const s = data + getTokenSecret()
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

function issueToken(payload: { sub: string; role: 'admin' }): string {
  const body = JSON.stringify({ ...payload, exp: Date.now() + TOKEN_TTL })
  const b64 = b64urlEncode(body)
  return b64 + '.' + sign(b64)
}

function verifyToken(token: string): { sub: string; role: string } | null {
  const idx = token.lastIndexOf('.')
  if (idx < 0) return null
  const b64 = token.slice(0, idx)
  const sig = token.slice(idx + 1)
  if (sign(b64) !== sig) return null
  try {
    const payload = JSON.parse(b64urlDecode(b64))
    if (!payload.exp || payload.exp < Date.now()) return null
    return { sub: payload.sub, role: payload.role }
  } catch {
    return null
  }
}

export function createAdminToken(username: string): string {
  return issueToken({ sub: username, role: 'admin' })
}

export function verifyAdminToken(token: string): string | null {
  const p = verifyToken(token)
  return p && p.role === 'admin' ? p.sub : null
}

// ========== AI 匹配引擎（特征 + 加权打分） ==========

export interface MentorMatch {
  mentor: Account
  score: number
  reasons: string[]
  features?: FeatureVector // 9 维特征，便于前端/调试展示
  veto?: string[] // 命中硬条件（一票否决）时给出原因列表
  // 前端打磨：候选人分级 + 软风险提示
  // strong: 建议优先联系；consider: 可考虑；caution: 供参考，谨慎选择
  tier?: 'strong' | 'consider' | 'caution'
  softRisks?: string[] // 软风险标签（人话），如 "导师余量仅 1 名"
}

export interface MentorVeto {
  mentor: Account
  reasons: string[] // 被一票否决的原因
}

// 历史变化后让权重缓存失效，下次匹配重新推导
export function invalidateWeightsCache(): void {
  weightsCacheKey = ''
}

export function setDerivedWeights(w: Weights, rationale: string, key: string): void {
  cachedWeights = w
  cachedRationale = rationale
  weightsCacheKey = key
}

export function getCachedWeights(): { weights: Weights; rationale: string } {
  return { weights: cachedWeights, rationale: cachedRationale }
}

// 按需推导权重：历史条数未变则复用缓存，否则调用 AI 重新推导并写回缓存
export async function deriveWeightsIfNeeded(history: HistoryRecord[], AI?: any): Promise<{ weights: Weights; rationale: string }> {
  const sig = historySignature(history)
  if (weightsCacheKey !== '' && weightsCacheKey === sig) {
    return { weights: cachedWeights, rationale: cachedRationale }
  }
  const r = await deriveWeightsViaAI(history, AI)
  setDerivedWeights(r.weights, r.rationale, sig)
  return r
}

// 一票否决：任一硬条件不满足即否决，返回否决原因列表（空数组 = 通过）
// 覆盖案主需求的硬条件：暂停服务 / 名额已满 / 地域限制 / 资质不满足 / 时间冲突 / 要求同地区 / 期望性别
function hardVeto(m: Account, s: Account): string[] {
  const reasons: string[] = []
  if (m.paused) reasons.push('导师已暂停接单，暂不可匹配')
  if ((m.capacity ?? 0) <= 0) reasons.push('导师当前带教名额已满')
  // Alpha 1.9.10：兼容「线上（不限区域）」等表述，避免接线后误杀线上导师
  const isOnlineRegion = (r?: string) => !!r && (r === '线上' || r.includes('线上'))
  if (m.region && !isOnlineRegion(m.region) && s.region && !isOnlineRegion(s.region) && m.region !== s.region) {
    reasons.push(`导师仅服务「${m.region}」地区，与你的所在地「${s.region}」不符`)
  }
  if (s.requiredQualifications?.length && !s.requiredQualifications.includes('无')) {
    const missing = s.requiredQualifications.filter((q) => !(m.qualifications || []).includes(q))
    if (missing.length) reasons.push(`缺少你要求的必需资质：${missing.join('、')}`)
  }
  if (s.preferredSlots?.length && !s.preferredSlots.includes('无') && m.availableSlots?.length) {
    const overlap = s.preferredSlots.some((t) => m.availableSlots!.includes(t))
    if (!overlap) {
      reasons.push(`可服务时间（${m.availableSlots.join('、')}）与你的期望时间（${s.preferredSlots.join('、')}）无交集`)
    }
  }
  // 飞书三表对齐：学生要求同地区 → 导师不在同地区（非线上）即否决
  if (s.preferredSameRegion && m.region && !isOnlineRegion(m.region) && !isOnlineRegion(s.region) && m.region !== s.region) {
    reasons.push(`你要求同地区导师，但该导师仅服务「${m.region}」，与你的所在地「${s.region}」不符`)
  }
  // Alpha 1.9.10 修复：期望性别字段原先完全未参与匹配（摆设）
  if (s.preferredMentorGender && s.preferredMentorGender !== 'any' && m.gender && m.gender !== s.preferredMentorGender) {
    reasons.push(`你期望${genderLabel(s.preferredMentorGender)}导师，但该导师为${genderLabel(m.gender)}`)
  }
  if (m.expectedStudentGender && m.expectedStudentGender !== 'any' && s.gender && s.gender !== m.expectedStudentGender) {
    reasons.push(`该导师期望${genderLabel(m.expectedStudentGender)}学员，但你为${genderLabel(s.gender)}`)
  }
  return reasons
}

/** 性别枚举 → 中文标签（用于匹配否决理由） */
function genderLabel(g?: string): string {
  if (g === 'male') return '男'
  if (g === 'female') return '女'
  if (g === 'other') return '其他'
  return g || '未填写'
}

// 用给定权重为单个学生计算所有导师的匹配（含硬条件否决）
// 高 ROI #4：thresholds 从外部传入（默认从 D1 match_config 读，可被管理员调整）
function matchStudentsWithWeights(
  studentId: string,
  weights: Weights,
  thresholds: { strongMin: number; cautionMax: number } = { strongMin: 80, cautionMax: 60 },
): MentorMatch[] {
  const all = ensureAccountsLoaded()
  const s = all.find((a) => a.id === studentId && a.type === 'student')
  if (!s) return []
  const mentors = all.filter((a) => a.type === 'mentor')
  return mentors
    .map((m) => {
      const vetoes = hardVeto(m, s)
      const f = extractFeatures(s, m)
      const score = scoreWithWeights(f, weights)
      // 高 ROI #3：先算 softRisks 再算 reasons，reasons 才能在末尾追加风险标签
      const softRisks = buildSoftRisks(m, f)
      const reasons = buildReasons(f, m, weights, softRisks)
      // 分级：高 ROI #4 —— 阈值由调用方传入（默认从 D1 match_config 读）
      // strong: 高分且无软风险；caution: 低分或多个软风险；其余 consider
      const tier: 'strong' | 'consider' | 'caution' =
        score >= thresholds.strongMin && softRisks.length === 0
          ? 'strong'
          : score < thresholds.cautionMax || softRisks.length >= 3
            ? 'caution'
            : 'consider'
      return { mentor: m, score, reasons, features: f, veto: vetoes.length ? vetoes : undefined, tier, softRisks }
    })
    .sort((a, b) => b.score - a.score)
}

// 把导师特征翻译成案主能看懂的"软风险"提示
// 仅针对"通过硬条件"的导师，用于前端分级展示，不影响打分
function buildSoftRisks(m: Account, f: FeatureVector): string[] {
  const risks: string[] = []
  // 评分偏低
  if (typeof m.rating === 'number' && m.rating < 4.5) {
    risks.push(`该导师历史评分偏低（${m.rating}）`)
  }
  // 余量紧张（≤1 视为紧张，0 已被硬条件否决掉）
  if (typeof m.capacity === 'number' && m.capacity === 1) {
    risks.push('当前可带教余量仅剩 1 个名额')
  }
  // 资质空缺：导师未挂任何资质标签（非硬条件，案主可能希望参考）
  if (!m.qualifications || m.qualifications.length === 0) {
    risks.push('未上传资质证书（建议沟通时确认）')
  }
  // 地域跨区匹配（非"线上"且非学员所在区）：服务地域不冲突，但距离成本高
  if (
    m.region &&
    m.region !== '线上' &&
    f.region >= 1
  ) {
    risks.push(`服务地域为「${m.region}」，可能涉及跨区服务`)
  }
  return risks
}

// 为学生生成匹配列表（v2：返回原始匹配 + 分类，由调用方使用）
// 通过硬条件的导师归为 matches，被一票否决的归为 vetoes
// weights 由调用方（路由）经 AI 推导后传入；缺省用缓存/默认权重
export interface StudentMatchResult {
  student: Account
  matches: MentorMatch[]
  vetoes: MentorVeto[]
  weights: Weights
  rationale: string
}
export function buildStudentMatches(
  studentId: string,
  weights?: Weights,
  rationale?: string,
  thresholds?: { strongMin: number; cautionMax: number },
): StudentMatchResult {
  const acctList = ensureAccountsLoaded()
  const s = acctList.find((a) => a.id === studentId && a.type === 'student')
  if (!s) throw new Error('student_not_found')
  const w = weights || cachedWeights
  const t = thresholds || { strongMin: 80, cautionMax: 60 }
  const all = matchStudentsWithWeights(studentId, w, t)
  const vetoes = all.filter((m) => m.veto?.length).map((m) => ({ mentor: m.mentor, reasons: m.veto! }))
  const matchesList = all.filter((m) => !m.veto?.length)
  return { student: s, matches: matchesList, vetoes, weights: w, rationale: rationale || cachedRationale }
}

// 重新生成所有匹配（管理员触发）—— 清空 D1 审核队列后重灌，weights 由调用方传入
// 高 ROI #4：从 D1 match_config 读 thresholds + topN（管理员可调）
// V1.9.38 / Alpha 1.4.0：batch insert 替代串行 await，把 60+ 次 D1 写从 ~30s 降到 ~2s
export async function regenerateAllMatches(db: any, weights?: Weights): Promise<Match[]> {
  const { getMatchConfig } = await import('./db')
  const cfg = await getMatchConfig(db)
  const thresholds = { strongMin: cfg.strongMin, cautionMax: cfg.cautionMax }

  await dbClearMatches(db)
  await loadAccountsFromDB(db)
  const students = ensureAccountsLoaded().filter((a) => a.type === 'student')
  let mid = 0
  const nowTs = Date.now()
  const w = weights || cachedWeights
  // 1) 全部算完 → 2) 一次 batch insert（不再串行 await）
  const allMatches: Match[] = []
  for (const s of students) {
    const { matches: scored } = buildStudentMatches(s.id, w, undefined, thresholds)
    for (let i = 0; i < Math.min(cfg.topN, scored.length); i++) {
      const m = scored[i]
      allMatches.push({
        id: `match-${++mid}`,
        studentId: s.id,
        studentName: s.name,
        mentorId: m.mentor.id,
        mentorName: m.mentor.name,
        score: m.score,
        reasons: m.reasons,
        status: 'pending',
        createdAt: nowTs,
        rank: i + 1,
        dimensions: m.features,
      })
    }
  }
  if (allMatches.length) {
    await insertMatchesBatch(db, allMatches)
  }
  return getAllMatches(db)
}

