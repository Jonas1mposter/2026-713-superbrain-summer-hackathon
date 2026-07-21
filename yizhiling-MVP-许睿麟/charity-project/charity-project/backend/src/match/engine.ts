// AI 加权匹配引擎 v3
// v3 变更：
//   - 合并 career+industry+major → industry（同义词分组归一化）
//   - 新增 need（需求→主题映射）、service（服务类型匹配）维度
//   - 移植 AI_CAMP 同义词表 + LLM 理由生成
//   - FeatureVector: industry/need/service/personality/rating/capacity/region/time/qualification

import type { Account } from '../data/mockData'
import { buildIndustryIndex, NEED_TO_TOPICS, NEED_TO_SERVICES, NEED_TYPE_MAP, NEGATIVE_PERSONALITY_TAGS, MBTI_COMPAT } from '../config/synonyms'

// 历史配对样本
export type HistoryOutcome = 'approved' | 'rejected' | 'rated'
export interface HistoryRecord {
  id: string
  studentId: string
  studentName: string
  mentorId: string
  mentorName: string
  studentIntent: string
  mentorProfile: string
  outcome: HistoryOutcome
  rating?: number
  synthetic?: boolean
  createdAt: number
}

// 9 维特征（v3：career/industry/major 合并为 industry，新增 need/service）
export interface FeatureVector {
  industry: number       // 行业/专业/职业 三合一（同义词归一化）
  need: number           // 需求-主题契合（need→topics 映射）
  service: number        // 服务类型匹配（need→services 映射）
  personality: number    // 性格/心理契合
  rating: number         // 导师历史评分
  capacity: number       // 可带教余量
  region: number         // 地域匹配
  time: number           // 时间匹配
  qualification: number  // 资质匹配
}

export type Weights = Record<keyof FeatureVector, number>

// V1.9.29 / PRD v2 §6：personality 0.05 → 0.12（业务能力为主，性格为辅的明确基线）
// 总和保持 1：业务维度 0.70（行业+需求+服务） + 性格 0.12 + 辅助 0.18
export const DEFAULT_WEIGHTS: Weights = {
  industry: 0.32,
  need: 0.23,
  service: 0.15,
  personality: 0.12,   // V1.9.29：性格占比 0.05 → 0.12
  rating: 0.05,
  capacity: 0.05,
  region: 0.04,
  time: 0.02,
  qualification: 0.02,
}

// 维度中文标签（用于前端展示和 LLM prompt）
export const DIM_LABELS: Record<keyof FeatureVector, string> = {
  industry: '行业契合',
  need: '需求匹配',
  service: '服务匹配',
  personality: '性格契合',
  rating: '导师评分',
  capacity: '带教余量',
  region: '地域匹配',
  time: '时间匹配',
  qualification: '资质匹配',
}

export const DIM_ORDER: (keyof FeatureVector)[] = [
  'industry', 'need', 'service', 'personality', 'rating', 'capacity', 'region', 'time', 'qualification',
]

// 全局同义词索引（首次 extractFeatures 时构建）
let _industryIndex: Map<string, string> | null = null
function getIndustryIndex(): Map<string, string> {
  if (!_industryIndex) _industryIndex = buildIndustryIndex()
  return _industryIndex
}

/** 关键词 → 行业组名（找不到则返回自身） */
function industryGroup(token: string): string {
  return getIndustryIndex().get(token) || token
}

/** 性别枚举 → 中文标签（用于匹配否决理由） */
function genderLabel(g?: string): string {
  if (g === 'male') return '男'
  if (g === 'female') return '女'
  if (g === 'other') return '其他'
  return g || '未填写'
}

// ========== 特征提取 ==========

/** 学生 needType → 朋友格式 needs 数组（用于 need/service 维度） */
function studentNeeds(s: Account): string[] {
  if (!s.needType) return []
  return NEED_TYPE_MAP[s.needType] || []
}

/** 导师全部文本（行业+专精+标签+授课主题+服务类型） */
function mentorTextTokens(m: Account): string[] {
  // Alpha 1.9.10 修复：原先仅用 domains/tags（种子导师专有字段），
  // 导致通过白名单表单创建的导师（只有 industry/specialty/teachingTopics/serviceTypes）
  // 行业维度恒为 0、需求维度也捞不到关键词。现补入真实导师字段并统一归一。
  const parts = [
    ...(m.domains || []),
    ...(m.tags || []),
    ...(m.serviceTypes || []),
    m.industry || '',
    m.specialty || '',
    ...(Array.isArray(m.teachingTopics) ? m.teachingTopics : [m.teachingTopics || '']),
  ]
  return parts.flatMap((p) => String(p).split(/[/、，,\s]+/)).filter(Boolean)
}

export function extractFeatures(s: Account, m: Account): FeatureVector {
  // 1) industry: 学生感兴趣方向 / 需求与导师行业/专精的组别重叠率
  const sInterests = (s.interests || []).map((t) => industryGroup(t))
  const sNeedGroups = studentNeeds(s).map((t) => industryGroup(t))
  const sIndustrySet = new Set([...sInterests, ...sNeedGroups].filter(Boolean))
  
  const mTokens = mentorTextTokens(m)
  const mIndustrySet = new Set(mTokens.map((t) => industryGroup(t)))
  
  let industry = 0
  if (sIndustrySet.size > 0) {
    let hit = 0
    for (const sg of sIndustrySet) {
      if (mIndustrySet.has(sg)) hit++
    }
    industry = hit / sIndustrySet.size
  }

  // 2) need: 导师授课主题覆盖学生需求的比例
  const needs = studentNeeds(s)
  let need = 0
  if (needs.length > 0) {
    const topicText = mTokens.join(' ')
    // Alpha 1.9.18：如果 teachingTopics 是数组，先做精确匹配
    const mTopics = Array.isArray(m.teachingTopics) ? m.teachingTopics : []
    if (mTopics.length > 0 && s.needType && mTopics.includes(s.needType)) {
      need = 1  // 学生需求类型直接命中导师授课主题 → 满分
    } else {
      // 关键词匹配（向后兼容旧数据）
      let covered = 0
      for (const n of needs) {
        const keywords = NEED_TO_TOPICS[n] || [n]
        if (keywords.some((k) => topicText.includes(k))) covered++
      }
      need = covered / needs.length
    }
  }

  // 3) service: 学生需求所需服务类型被导师覆盖的比例
  let service = 0
  if (needs.length > 0) {
    const neededSvcs = new Set<string>()
    for (const n of needs) {
      for (const sv of (NEED_TO_SERVICES[n] || [])) neededSvcs.add(sv)
    }
    if (neededSvcs.size > 0) {
      const mSvcs = new Set(m.serviceTypes || [])
      let covered = 0
      for (const sv of neededSvcs) {
        if (mSvcs.has(sv)) covered++
      }
      service = covered / neededSvcs.size
    }
  }

  // 4) personality：Alpha 1.9.18 改为基于 MBTI 兼容矩阵匹配
  let personality = 0.5
  const sMbti = s.mbti
  const mMbti = m.mbti
  if (sMbti && mMbti && sMbti.length >= 3 && mMbti.length >= 3) {
    const row = MBTI_COMPAT[sMbti as keyof typeof MBTI_COMPAT]
    if (row && typeof row[mMbti as keyof typeof row] === 'number') {
      personality = row[mMbti as keyof typeof row] as number
    }
  }
  // 5-9) 硬量化维度
  const rating = Math.max(0, Math.min(1, ((m.rating ?? 3) - 3) / 2))
  const capacity = Math.min(1, (m.capacity ?? 0) / Math.max(1, m.maxCapacity ?? m.capacity ?? 3))
  const region = !m.region || m.region === '线上' || !s.region || m.region === s.region ? 1 : 0
  let time = 0.5
  if (s.preferredSlots?.length && !s.preferredSlots.includes('无') && m.availableSlots?.length) {
    time = s.preferredSlots.some((t) => m.availableSlots!.includes(t)) ? 1 : 0
  }
  let qualification = 0.5
  if (s.requiredQualifications?.length && !s.requiredQualifications.includes('无')) {
    const missing = s.requiredQualifications.filter((q) => !(m.qualifications || []).includes(q)).length
    qualification = missing === 0 ? 1 : 0
  }

  return { industry, need, service, personality, rating, capacity, region, time, qualification }
}

// ========== 加权打分 ==========

export function scoreWithWeights(f: FeatureVector, w: Weights): number {
  let num = 0
  let den = 0
  for (const k of Object.keys(f) as (keyof FeatureVector)[]) {
    num += f[k] * (w[k] ?? 0)
    den += w[k] ?? 0
  }
  const ratio = den > 0 ? num / den : 0
  return Math.round(Math.max(0, Math.min(99, ratio * 99)))
}

// ========== 推荐理由 ==========

export function buildReasons(
  f: FeatureVector,
  m: Account,
  w?: Weights,
  softRisks?: string[],
): string[] {
  const reasons: string[] = []
  const pct = (k: keyof Weights) => {
    if (!w) return ''
    const v = w[k]
    if (typeof v !== 'number' || v <= 0) return ''
    return `[${DIM_LABELS[k] || k} ${Math.round(v * 100)}%] `
  }
  if (f.industry >= 0.5) reasons.push(`${pct('industry')}行业方向契合（${m.domains?.join('、') || m.industry || ''}）`)
  if (f.need >= 0.5) reasons.push(`${pct('need')}擅长主题可覆盖学生需求`)
  if (f.service >= 0.5) reasons.push(`${pct('service')}服务类型匹配（${(m.serviceTypes || []).join('、') || '—'}）`)
  if (f.personality >= 0.7) {
    const tags = (m.personalityTags || []).length ? `（标签：${m.personalityTags!.join('、')}）` : ''
    reasons.push(`${pct('personality')}性格维度契合${tags}`)
  }
  if (f.rating >= 0.7) reasons.push(`${pct('rating')}历史评分高（${m.rating}）`)
  if (f.capacity >= 0.5) reasons.push(`${pct('capacity')}当前可带教余量 ${m.capacity}`)
  if (f.region >= 1 && m.region) reasons.push(`${pct('region')}地域匹配（${m.region}）`)
  if (f.time >= 1) reasons.push(`${pct('time')}时间匹配`)
  if (f.qualification >= 1 && m.qualifications?.length) reasons.push(`${pct('qualification')}具备所需资质（${m.qualifications.join('、')}）`)
  if (reasons.length === 0) reasons.push('基础条件匹配，建议进一步沟通确认')

  if (softRisks && softRisks.length) {
    for (const r of softRisks) reasons.push(`⚠ ${r}`)
  }

  // V1.9.29 / PRD v2 §7：硬风险标签（高优先级提醒，区别于软风险）
  const hardRisks: string[] = []
  if (f.region < 0.5) hardRisks.push('地区匹配度低，沟通成本可能较高')
  if (f.qualification < 0.3) hardRisks.push('资质匹配弱，导师可能缺少关键技能')
  if (f.time < 0.3) hardRisks.push('时间可用性低，约见排期较难')
  if (f.industry < 0.2) hardRisks.push('行业相关性弱')
  if (hardRisks.length > 0) {
    for (const r of hardRisks) reasons.unshift(`🚨 ${r}`)
  }

  return reasons
}

// V1.9.29 / PRD v2 §6：MMR 多样性重排（避免推荐领域高度雷同）
// 算法：lambda * score - (1-lambda) * max_similarity_to_already_selected
// 简化版：按 mentor id 去重（同一 mentor 最多给 N 个学生推荐）
export function mmrRerank<T extends { mentor: any; score: number }>(
  candidates: T[],
  options: { topK: number; perMentorCap?: number } = { topK: 10, perMentorCap: 2 },
): T[] {
  const cap = options.perMentorCap ?? 2
  const counts = new Map<string, number>()
  const result: T[] = []
  // 按 score 降序，但每个 mentor 最多 cap 次
  const sorted = [...candidates].sort((a, b) => b.score - a.score)
  for (const c of sorted) {
    if (result.length >= options.topK) break
    const mentorId = c.mentor.id || c.mentor.mentorId
    const cur = counts.get(mentorId) ?? 0
    if (cur >= cap) continue
    result.push(c)
    counts.set(mentorId, cur + 1)
  }
  return result
}

// ========== LLM 理由生成（移植自 AI_CAMP） ==========

const AI_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8'

function buildLLMReasonPrompt(s: Account, m: Account, subs: Record<string, number>): string {
  const sInfo = [
    s.grade ? `${s.grade}` : '',
    s.region || '',
    s.gender || '',
    `意向「${(s.interests || []).join('、') || '不限'}」`,
    `需求「${s.needType || '无'}」`,
    `性格${s.personality || '未知'}`,
  ].filter(Boolean).join('，')

  const mInfo = [
    `行业${m.domains?.join('、') || '—'}`,
    `擅长「${(m.tags || []).join('、')}」`,
    `可提供服务「${(m.serviceTypes || []).join('、')}」`,
    `城市${m.city || m.region || '—'}`,
  ].join('，')

  const dims = Object.entries(subs)
    .map(([k, v]) => `${DIM_LABELS[k as keyof FeatureVector] || k}=${v.toFixed(2)}`)
    .join(' ')

  return [
    '你是公益基金会的导师匹配助手。请用一段有温度、具体的中文（不超过80字）',
    '向运营解释：为什么推荐这位导师给这个学生。只说优点和注意事项，不要套话。',
    '',
    `学生：${sInfo}；`,
    `导师：${mInfo}；`,
    `各维度得分：${dims}。`,
  ].join('\n')
}

/** LLM 生成有温度的理由；AI 不可用时回退模板理由 */
export async function llmReason(
  s: Account,
  m: Account,
  subs: Record<string, number>,
  AI?: any,
): Promise<string> {
  if (!AI || typeof AI.run !== 'function') {
    return ''  // 调用方自己回退
  }
  try {
    const res: any = await AI.run(AI_MODEL, {
      prompt: buildLLMReasonPrompt(s, m, subs),
      max_tokens: 200,
      temperature: 0.7,
    })
    const text: string = res?.response || ''
    return text.trim()
  } catch {
    return ''
  }
}

// ========== AI 权重推导 ==========

function buildPrompt(history: HistoryRecord[]): string {
  const lines = history
    .map((h, i) => {
      const detail = h.outcome === 'rated' ? `结果=结项评分${h.rating}` : `结果=${h.outcome}`
      return `${i + 1}. 学生[${h.studentIntent}] → 导师[${h.mentorProfile}] | ${detail}`
    })
    .join('\n')
  const dimNames = DIM_ORDER.map((k) => `${k}(${DIM_LABELS[k]})`).join(' ')
  const exampleWeights = DIM_ORDER.map((k) => `"${k}":${DEFAULT_WEIGHTS[k]}`).join(',')
  return [
    '你是公益导师匹配系统的权重决策引擎。下面是历史配对样本及其结果（approved=最终成行，rejected=被否决，rated=结项评分）。',
    '请据此判断：哪些维度更能预测「好匹配」，并给出各维度的权重（0~1 之间，相对大小重要，无需和为 1）。',
    `维度：${dimNames}。`,
    '【重要】请只用中文回答。必须且只能输出一个合法 JSON 对象，不要任何解释、注释、Markdown 包裹、代码块。',
    `格式：{"weights":{${exampleWeights}},"rationale":"一句话中文理由"}`,
    '',
    '历史样本：',
    lines || '（暂无样本，请给默认均衡权重）',
  ].join('\n')
}

function parseWeights(text: string, fallback: Weights): { weights: Weights; rationale: string } {
  try {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end < 0) throw new Error('no json')
    const obj = JSON.parse(text.slice(start, end + 1))
    const w = { ...fallback }
    let any = false
    for (const k of Object.keys(fallback) as (keyof Weights)[]) {
      if (typeof obj?.weights?.[k] === 'number' && obj.weights[k] >= 0) {
        w[k] = obj.weights[k]
        any = true
      }
    }
    return { weights: any ? w : fallback, rationale: typeof obj?.rationale === 'string' ? obj.rationale : '沿用默认权重' }
  } catch {
    return { weights: fallback, rationale: 'AI 解析失败，沿用默认权重' }
  }
}

// ========== V1.9.29 / PRD v2 §6：5 类硬条件一票否决 ==========
// 规则：任一硬条件不满足 → score = -Infinity → 不出现在推荐结果
export interface HardFilterResult { ok: boolean; reason?: string }
export function hardFilterMatch(student: AccountLike, mentor: AccountLike): HardFilterResult {
  // 1) 暂停：导师 paused=1 → 拒
  if ((mentor as any).paused === 1) return { ok: false, reason: '导师已暂停带教' }
  // 2) 满员：currentStudentCount >= maxCapacity → 拒
  const cap = Number((mentor as any).maxCapacity ?? 0)
  const cur = Number((mentor as any).currentStudentCount ?? 0)
  if (cap > 0 && cur >= cap) return { ok: false, reason: '导师带教名额已满' }
  // 3) 地域：学生要求同地区 + 导师地区不同 → 拒
  if ((student as any).preferredSameRegion === 1 && (student as any).region && (mentor as any).region) {
    if ((student as any).region !== (mentor as any).region) {
      return { ok: false, reason: '学生要求同地区，导师地区不符' }
    }
  }
  // 4) 资质：学生要求必备资质，导师不具备任一 → 拒（含「无」视为无要求，豁免）
  const need = (student as any).requiredQualifications as string[] | undefined
  const has = (mentor as any).qualifications as string[] | undefined
  if (need && need.length > 0 && !need.includes('无')) {
    const missing = need.filter((q) => !(has || []).includes(q))
    if (missing.length > 0) return { ok: false, reason: `导师缺少必备资质：${missing.join('、')}` }
  }
  // 5) 时间：学生有 preferredSlots，导师完全不可 → 拒（含「无」视为无要求，豁免）
  const sSlots = (student as any).preferredSlots as string[] | undefined
  const mSlots = (mentor as any).availableSlots as string[] | undefined
  if (sSlots && sSlots.length > 0 && !sSlots.includes('无') && mSlots && mSlots.length > 0) {
    const overlap = sSlots.some((t) => mSlots!.includes(t))
    if (!overlap) return { ok: false, reason: '学生与导师可用时间无交集' }
  }
  // 6) 期望性别：学生指定导师性别 或 导师指定学员性别，任一方明确指定且对方不符 → 拒
  // Alpha 1.9.10 修复：该字段原先完全未参与匹配（摆设）。
  const pmGender = (student as any).preferredMentorGender
  const mGender = (mentor as any).gender
  const emGender = (mentor as any).expectedStudentGender
  const sGender = (student as any).gender
  if (pmGender && pmGender !== 'any' && mGender && mGender !== pmGender) {
    return { ok: false, reason: `学生期望${genderLabel(pmGender)}导师，该导师为${genderLabel(mGender)}` }
  }
  if (emGender && emGender !== 'any' && sGender && sGender !== emGender) {
    return { ok: false, reason: `导师期望${genderLabel(emGender)}学员，该学生为${genderLabel(sGender)}` }
  }
  return { ok: true }
}

// ========== V1.9.29 / PRD v2 §9：敏感字段过滤层（AI 入口处强制）==========
// 剥离：家庭原因 / 心理 / 联系方式 / 身份证 / 住址
// 策略：白名单思路 + 正则识别敏感模式 → 替换为 [已脱敏:类型]
const SENSITIVE_PATTERNS: Array<{ type: string; regex: RegExp }> = [
  { type: '身份证', regex: /\b\d{17}[\dXx]\b/g },
  { type: '手机号', regex: /\b1[3-9]\d{9}\b/g },
  { type: 'QQ/微信', regex: /\b(?:QQ|微信|wechat|wx)[：:=]?\s*[\w_-]{6,}\b/gi },
  { type: '住址', regex: /\b[\u4e00-\u9fa5]{2,}(省|市|区|县|镇|村)[\u4e00-\u9fa5A-Za-z0-9]{0,15}\b/g },
  { type: '邮箱', regex: /\b[\w._%+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g },
]
const SENSITIVE_KEYWORDS = [
  '家庭原因', '家庭情况', '父母离异', '单亲', '孤儿', '事实孤儿',
  '心理问题', '抑郁症', '焦虑症', '自闭', '创伤', 'pstd',
  '身份证号', '身份证', '住址', '家庭住址', '家庭地址', '详细地址',
]
export function filterSensitiveForAI<T extends Record<string, any>>(obj: T): T {
  const clone = JSON.parse(JSON.stringify(obj))
  function walk(node: any) {
    if (typeof node === 'string') {
      let s = node
      for (const { type, regex } of SENSITIVE_PATTERNS) {
        s = s.replace(regex, `[已脱敏:${type}]`)
      }
      for (const kw of SENSITIVE_KEYWORDS) {
        if (s.includes(kw)) s = s.replace(new RegExp(kw, 'g'), `[已脱敏:敏感词]`)
      }
      return s
    }
    if (Array.isArray(node)) return node.map(walk)
    if (node && typeof node === 'object') {
      for (const k of Object.keys(node)) node[k] = walk(node[k])
      return node
    }
    return node
  }
  return walk(clone)
}

export async function deriveWeightsViaAI(
  history: HistoryRecord[],
  AI?: any,
): Promise<{ weights: Weights; rationale: string }> {
  if (!AI || typeof AI.run !== 'function') {
    return { weights: DEFAULT_WEIGHTS, rationale: '未接入 AI（无 env.AI），沿用默认权重' }
  }
  try {
    // V1.9.29 / PRD v2 §9：AI 入口处强制敏感字段过滤
    const safeHistory = filterSensitiveForAI(history)
    const res: any = await AI.run(AI_MODEL, { prompt: buildPrompt(safeHistory) })
    const text: string = res?.response || ''
    return parseWeights(text, DEFAULT_WEIGHTS)
  } catch (e) {
    return { weights: DEFAULT_WEIGHTS, rationale: 'AI 调用异常，沿用默认权重' }
  }
}

// ========== v2 AI 调整建议 ==========

export interface AdjustmentSuggestion {
  mentorId: string
  mentorName: string
  currentRating: number
  suggestedRating: number
  rationale: string
  confidence: 'high' | 'medium' | 'low'
}

export interface FeedbackInput {
  mentorId: string
  mentorName: string
  rating: number
  comment?: string
  createdAt: number
}

function buildAdjustmentPrompt(feedback: FeedbackInput[], mentors: Array<{ id: string; name: string; rating?: number }>): string {
  const byMentor = new Map<string, { name: string; ratings: number[]; comments: string[] }>()
  for (const f of feedback) {
    if (!byMentor.has(f.mentorId)) {
      byMentor.set(f.mentorId, { name: f.mentorName, ratings: [], comments: [] })
    }
    const g = byMentor.get(f.mentorId)!
    g.ratings.push(f.rating)
    if (f.comment) g.comments.push(f.comment)
  }
  const lines = Array.from(byMentor.entries()).map(([id, g]) => {
    const avg = g.ratings.reduce((a, b) => a + b, 0) / g.ratings.length
    const cmt = g.comments.length ? ` 评论=${g.comments.join(' | ')}` : ''
    return `${g.name}(${id}): 近 ${g.ratings.length} 条反馈 平均=${avg.toFixed(1)}${cmt}`
  })
  const mentorList = mentors.map((m) => `${m.name}(${m.id}, 当前 rating=${m.rating ?? '?'})`).join('; ')
  return [
    '你是公益导师评分调整顾问。基于学生反馈给出每位导师的 rating 调整建议。',
    '约束：只输出 JSON 数组，每项包含 mentorId/mentorName/currentRating/suggestedRating/rationale/confidence；建议幅度不超过 ±0.5；confidence ∈ {high, medium, low}（high=3+条反馈证据充分，medium=1-2条，low=证据不足可不给建议）。',
    '【重要】只用中文。只输出 JSON 数组，不要其他文字。',
    '',
    '学生反馈（按导师聚合）：',
    lines.join('\n') || '（暂无反馈）',
    '',
    '导师列表：',
    mentorList,
  ].join('\n')
}

function parseSuggestions(text: string, fallbackMentors: Array<{ id: string; name: string; rating?: number }>): AdjustmentSuggestion[] {
  try {
    const start = text.indexOf('[')
    const end = text.lastIndexOf(']')
    if (start < 0 || end < 0) return []
    const arr = JSON.parse(text.slice(start, end + 1))
    if (!Array.isArray(arr)) return []
    const out: AdjustmentSuggestion[] = []
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue
      const id = String(item.mentorId ?? '').trim()
      if (!id) continue
      const ment = fallbackMentors.find((x) => x.id === id)
      const cur = ment?.rating ?? Number(item.currentRating ?? 0)
      const sug = Number(item.suggestedRating ?? cur)
      if (Number.isNaN(sug)) continue
      const clamped = Math.max(0, Math.min(5, Math.round((sug + Number.EPSILON) * 10) / 10))
      const final = Math.max(cur - 0.5, Math.min(cur + 0.5, clamped))
      out.push({
        mentorId: id,
        mentorName: String(item.mentorName ?? ment?.name ?? id),
        currentRating: cur,
        suggestedRating: final,
        rationale: String(item.rationale ?? '（无理由）').slice(0, 500),
        confidence: (['high', 'medium', 'low'].includes(item.confidence) ? item.confidence : 'medium') as any,
      })
    }
    return out
  } catch {
    return []
  }
}

export async function deriveAdjustmentSuggestions(
  feedback: FeedbackInput[],
  mentors: Array<{ id: string; name: string; rating?: number }>,
  AI?: any,
): Promise<{ suggestions: AdjustmentSuggestion[]; rationale: string }> {
  if (!AI || typeof AI.run !== 'function') {
    return { suggestions: [], rationale: '未接入 AI（无 env.AI）' }
  }
  if (feedback.length === 0) {
    return { suggestions: [], rationale: '暂无学生反馈，无法生成建议' }
  }
  try {
    const res: any = await AI.run(AI_MODEL, { prompt: buildAdjustmentPrompt(feedback, mentors) })
    const text: string = res?.response || ''
    const suggestions = parseSuggestions(text, mentors)
    return {
      suggestions,
      rationale: suggestions.length > 0        ? `基于最近 ${feedback.length} 条学生反馈，AI 给出 ${suggestions.length} 条调整建议`
        : 'AI 未给出建议（可能证据不足）',
    }
  } catch (e) {
    return { suggestions: [], rationale: 'AI 调用异常' }
  }
}

// V1.9.30 / Alpha 1.3.0：评分 → 权重调整（每周一 AI 跑）
// 逻辑：把每条 feedback 按 mentor 分组，算最近 4 周 vs 之前 4 周的评分趋势
// 评分上升的 mentor 维度的 weight +X（X 与趋势幅度成正比），下降则 -X
// 输出建议数组，写 ai_adjustment_suggestions 表，admin 审批
export interface WeightAdjustment {
  mentorId: string
  mentorName: string
  ratingTrend: number         // -1 ~ +1（正=上升，负=下降）
  suggestedDelta: Record<keyof Weights, number>  // 9 维 weight 调整量（±0.05）
  rationale: string
  confidence: 'high' | 'medium' | 'low'
}

export async function deriveWeightAdjustments(
  feedback: any[],
  mentors: Array<{ id: string; name: string; rating?: number }>,
  AI?: any,
): Promise<{ suggestions: WeightAdjustment[]; rationale: string }> {
  if (!AI || typeof AI.run !== 'function') {
    // 无 AI：本地简易算法 — 评分 >= 4.5 升 weight 0.05，<= 3 降 0.05
    const out: WeightAdjustment[] = []
    const FOUR_WEEKS = 28 * 24 * 3600 * 1000
    const now = Date.now()
    for (const m of mentors) {
      const mfb = feedback.filter((f: any) => f.mentorId === m.id)
      if (mfb.length < 2) continue
      const recent = mfb.filter((f: any) => f.createdAt >= now - FOUR_WEEKS)
      const recentAvg = recent.length ? recent.reduce((s: number, f: any) => s + f.rating, 0) / recent.length : m.rating ?? 0
      const trend = recentAvg - (m.rating ?? recentAvg)  // 正=上升
      const delta: any = { industry: 0, need: 0, service: 0, personality: 0, rating: 0, capacity: 0, region: 0, time: 0, qualification: 0 }
      if (recentAvg >= 4.5) {
        delta.rating = 0.05
        delta.service = 0.03
        delta.personality = 0.02
      } else if (recentAvg <= 3) {
        delta.rating = -0.05
        delta.service = -0.03
        delta.personality = -0.02
      }
      out.push({
        mentorId: m.id, mentorName: m.name,
        ratingTrend: trend, suggestedDelta: delta,
        rationale: `评分 ${m.rating ?? '?'} → ${recentAvg.toFixed(2)}（${trend > 0 ? '↑' : trend < 0 ? '↓' : '→'}）`,
        confidence: mfb.length >= 5 ? 'high' : mfb.length >= 3 ? 'medium' : 'low',
      })
    }
    return { suggestions: out, rationale: '本地算法（无 AI）' }
  }
  // AI 模式：让 AI 给出权重调整建议
  try {
    const prompt = `你是公益导师匹配系统的权重调整引擎。下面是每个导师的近期评分数据，请分析评分趋势，并给出 9 维权重的调整量（每维 ±0.05）。
输出 JSON：{"adjustments":[{"mentorId":"m1","mentorName":"...","ratingTrend":0.3,"suggestedDelta":{"industry":0,"need":0,"service":0.05,"personality":0,"rating":0.05,"capacity":0,"region":0,"time":0,"qualification":0},"rationale":"...","confidence":"high|medium|low"}]}
维度：industry/need/service/personality/rating/capacity/region/time/qualification
评分越高 → 该导师维度的权重 +X；评分越低 → -X。
请只用中文回答，输出合法 JSON。
数据：${JSON.stringify(mentors.map((m) => ({ id: m.id, name: m.name, rating: m.rating, recentFeedbacks: feedback.filter((f: any) => f.mentorId === m.id).map((f: any) => ({ rating: f.rating, createdAt: f.createdAt })) })))}`
    const res: any = await AI.run(AI_MODEL, { prompt })
    const text: string = res?.response || ''
    // 解析 AI 输出
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end < 0) return { suggestions: [], rationale: 'AI 输出无法解析' }
    const obj = JSON.parse(text.slice(start, end + 1))
    return { suggestions: obj.adjustments || [], rationale: 'AI 分析评分趋势' }
  } catch {
    return { suggestions: [], rationale: 'AI 调用失败' }
  }
}
